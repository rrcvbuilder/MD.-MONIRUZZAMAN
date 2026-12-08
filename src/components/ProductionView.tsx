import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CloudUpload,
  Download,
  FilePlus2,
  FileSpreadsheet,
  Image as ImageIcon,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Save,
  Share2,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { defProdCols } from '../constants';
import { AppSettings, ProductionColumn, ProductionReport } from '../types';
import { fd, today } from '../utils/aql';
import { compressProdImage, rotateDataUrl } from '../utils/db';
import {
  balTxt,
  cvBytes,
  dl,
  fmtN,
  htmlToCanvas,
  makePDF,
  NUM_PROD_COLS,
  pct,
  prodDocHtml,
  ptot,
  shareFile,
} from '../utils/pdf';
import { AnnotateModal, CameraModal } from './CanvasModals';

interface ProductionViewProps {
  prodList: ProductionReport[];
  settings: AppSettings;
  userName?: string;
  openProd?: ProductionReport | null;
  onClearOpenProd?: () => void;
  t: (k: string) => string;
  onSaveProdList: (nextList: ProductionReport[], savedItem?: ProductionReport) => Promise<void>;
  onDeleteProdItem: (idx: number, item: ProductionReport) => Promise<void>;
  onUploadShared?: (prd: ProductionReport) => Promise<void>;
  notify: (msg: string) => void;
}

export const ProductionView: React.FC<ProductionViewProps> = ({
  prodList,
  settings,
  userName = 'Inspector',
  openProd,
  onClearOpenProd,
  t,
  onSaveProdList,
  onDeleteProdItem,
  onUploadShared,
  notify,
}) => {
  const [sub, setSub] = useState<'rep' | 'old'>('rep');
  const [prd, setPrd] = useState<ProductionReport>(() => ({
    id: 'prod_' + today(),
    date: today(),
    title: '',
    cols: defProdCols(),
    rows: [{}],
  }));

  useEffect(() => {
    if (!openProd) return;
    setPrd({
      ...openProd,
      cols: openProd.cols?.length ? openProd.cols : defProdCols(),
      rows: openProd.rows?.length ? openProd.rows : [{}],
    });
    setSub('rep');
    onClearOpenProd?.();
  }, [openProd, onClearOpenProd]);
  const [colMenuKey, setColMenuKey] = useState<string | null>(null);
  const [newColOpen, setNewColOpen] = useState(false);
  const [newColLabel, setNewColLabel] = useState('');
  const [newColType, setNewColType] = useState<'text' | 'photo'>('text');
  const [photoCell, setPhotoCell] = useState<{ row: number; col: string } | null>(null);
  const [zoomMode, setZoomMode] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [drawPhoto, setDrawPhoto] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const [uploadingShared, setUploadingShared] = useState(false);
  const [importPending, setImportPending] = useState<ProductionReport[] | null>(null);
  const [busyExport, setBusyExport] = useState(false);

  const headerHoldRef = useRef<number | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const photoUploadRef = useRef<HTMLInputElement>(null);

  const cols = prd.cols?.length ? prd.cols : defProdCols();
  const hasK = (k: string) => cols.some((c) => c.key === k);
  const hasBal = hasK('qty') && hasK('output');
  const coName =
    settings.hdName === 'text' && settings.company
      ? settings.company
      : 'MM KNITWEAR LTD.';

  const totals = useMemo(() => ptot(prd.rows), [prd.rows]);
  const qTot = totals.qty;
  const firstTextColIdx = cols.findIndex((c) => !NUM_PROD_COLS.includes(c.key));

  const progressBars = useMemo(
    () =>
      [
        ['cutting', 'Cutting', 'from-sky-500 to-cyan-400'],
        ['print', 'Print/Emb.', 'from-violet-500 to-purple-400'],
        ['input', 'Input', 'from-amber-500 to-orange-400'],
        ['output', 'Output', 'from-emerald-500 to-teal-400'],
        ['qc', 'QC Pass', 'from-indigo-500 to-blue-400'],
        ['finishing', 'Finishing', 'from-pink-500 to-rose-400'],
        ['carton', 'Carton', 'from-teal-500 to-emerald-400'],
      ].filter(([k]) => hasK(k)),
    [cols]
  );

  const updateCell = (rowIdx: number, key: string, val: string) => {
    setPrd((prev) => ({
      ...prev,
      rows: prev.rows.map((r, i) => (i === rowIdx ? { ...r, [key]: val } : r)),
    }));
  };

  const handleSaveReport = async () => {
    const cleanRows = prd.rows.filter((r) =>
      Object.values(r).some((v) => String(v || '').trim() !== '')
    );
    const toSave: ProductionReport = {
      id:
        prd.id ||
        `${prd.date || today()}_${(prd.title || 'rep').replace(/[^a-zA-Z0-9]/g, '').slice(0, 20)}`,
      date: prd.date || today(),
      title: prd.title.trim(),
      cols: cols.map((c) => ({ ...c })),
      rows: cleanRows.length ? cleanRows : [{}],
      updatedAt: Date.now(),
    };

    const existingIdx = prodList.findIndex(
      (x) => (x.id && x.id === toSave.id) || (x.date === toSave.date && (x.title || '') === toSave.title)
    );
    const nextList = [...prodList];
    if (existingIdx >= 0) nextList[existingIdx] = toSave;
    else nextList.unshift(toSave);

    setPrd(toSave);
    await onSaveProdList(nextList, toSave);
    notify('Production report saved');
  };

  const handleAddColumn = () => {
    const lbl = newColLabel.trim().toUpperCase();
    if (!lbl) return;
    const key = 'col_' + Date.now();
    setPrd((prev) => ({
      ...prev,
      cols: [...(prev.cols || cols), { key, label: lbl, type: newColType }],
    }));
    setNewColOpen(false);
    setNewColLabel('');
    setNewColType('text');
    notify(`Column "${lbl}" added`);
  };

  const handleDeleteColumn = (key: string) => {
    if (cols.length <= 1) {
      notify('Cannot delete the last column');
      return;
    }
    setPrd((prev) => ({
      ...prev,
      cols: (prev.cols || cols).filter((c) => c.key !== key),
    }));
    setColMenuKey(null);
    notify('Column deleted');
  };

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !photoCell) return;
    if (!file.type.startsWith('image/')) return notify('Please select an image');
    if (file.size > 12 * 1024 * 1024) return notify('Image must be under 12 MB');
    try {
      const dataUrl = await compressProdImage(file);
      updateCell(photoCell.row, photoCell.col, dataUrl);
    } catch {
      notify('Failed to load photo');
    }
  };

  const handlePrint = () => {
    let pdoc = document.getElementById('pdoc');
    if (!pdoc) {
      pdoc = document.createElement('div');
      pdoc.id = 'pdoc';
      document.body.appendChild(pdoc);
    }
    pdoc.innerHTML = prodDocHtml(prd, settings, prd.rows, 0, null, '#fff5f9', true);
    document.body.classList.add('pp-print');
    window.addEventListener('afterprint', () => document.body.classList.remove('pp-print'), { once: true });
    window.print();
  };

  const handleSharePdf = async () => {
    setBusyExport(true);
    try {
      const P = { w: 842, h: 595 };
      const W = 1280;
      const chunk = 16;
      const pages = [];
      for (let i = 0; i < prd.rows.length; i += chunk) {
        const last = i + chunk >= prd.rows.length;
        const html = prodDocHtml(
          prd,
          settings,
          prd.rows.slice(i, i + chunk),
          i,
          W,
          '#fff5f9',
          last
        );
        const cv = await htmlToCanvas(html, W, 2);
        pages.push({ data: cvBytes(cv, 0.9), w: cv.width, h: cv.height, P });
      }
      const blob = makePDF(pages, P);
      await shareFile(
        new File([blob], `Production_${prd.date || today()}.pdf`, { type: 'application/pdf' }),
        'Production Report'
      );
    } catch {
      notify('PDF generation failed — try PDF / Print');
    } finally {
      setBusyExport(false);
    }
  };

  const handleShareJpg = async () => {
    setBusyExport(true);
    try {
      const html = prodDocHtml(prd, settings, prd.rows, 0, 1280, '#fff5f9', true);
      const cv = await htmlToCanvas(html, 1280, 2);
      const blob = await new Promise<Blob>((res) =>
        cv.toBlob((b) => res(b!), 'image/jpeg', 0.92)
      );
      await shareFile(
        new File([blob], `Production_${prd.date || today()}.jpg`, { type: 'image/jpeg' }),
        'Production Report'
      );
    } catch {
      notify('JPG export failed');
    } finally {
      setBusyExport(false);
    }
  };

  const handleExportCsv = () => {
    const exportCols = cols.filter((c) => c.type !== 'photo');
    const q = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const headers = ['SL', ...exportCols.map((c) => c.label), ...(hasBal ? ['BAL.'] : [])];
    const body = prd.rows.map((r, i) =>
      [i + 1, ...exportCols.map((c) => r[c.key] || ''), ...(hasBal ? [balTxt(r)] : [])]
        .map(q)
        .join(',')
    );
    dl(
      new Blob(['\ufeff' + [headers.map(q).join(','), ...body].join('\r\n')], {
        type: 'text/csv',
      }),
      `Production_${prd.date || today()}.csv`
    );
    notify('Excel CSV downloaded');
  };

  const handleExportBackup = () => {
    dl(
      new Blob([JSON.stringify({ app: 'mmk-prod', v: 2, prod: prodList })], {
        type: 'application/json',
      }),
      `MM-Production-Backup-${today()}.json`
    );
    notify('Production backup exported');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      const arr = Array.isArray(j)
        ? j
        : Array.isArray(j.reports)
          ? j.reports
          : Array.isArray(j.prod)
            ? j.prod
            : null;
      if (!arr) throw new Error('Invalid');
      const ok = arr.filter((r: any) => r && typeof r === 'object' && r.date && Array.isArray(r.rows));
      if (!ok.length) throw new Error('Empty');
      setImportPending(ok);
    } catch {
      notify('Invalid production backup file');
    }
  };

  const activePhotoUrl = photoCell ? prd.rows[photoCell.row]?.[photoCell.col] || '' : '';

  return (
    <div className="space-y-4">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
      />
      <input
        ref={photoUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePhotoFile}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('Production')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">{coName}</p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80">
        <button
          type="button"
          onClick={() => setSub('rep')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            sub === 'rep'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Production Report
        </button>
        <button
          type="button"
          onClick={() => setSub('old')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            sub === 'old'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Old Report {prodList.length ? `(${prodList.length})` : ''}
        </button>
      </div>

      {sub === 'old' ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 tactile-card overflow-hidden">
          {prodList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">No saved reports found.</div>
          ) : (
            prodList.map((r, idx) => (
              <div key={idx} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {r.title || 'Production Report'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {fd(r.date)} · {(r.rows || []).length} rows
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPrd({
                        ...r,
                        cols: r.cols?.length ? r.cols : defProdCols(),
                        rows: r.rows?.length ? r.rows : [{}],
                      });
                      setSub('rep');
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProdItem(idx, r)}
                    className="min-h-[36px] px-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 text-xs font-bold"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Date & Title */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Report Date</label>
                <input
                  type="date"
                  value={prd.date}
                  onChange={(e) => setPrd((p) => ({ ...p, date: e.target.value }))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Report Title (Optional)
                </label>
                <input
                  value={prd.title}
                  onChange={(e) => setPrd((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Enter report title"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setPrd({
                    id: 'prod_' + Date.now(),
                    date: today(),
                    title: '',
                    cols: cols.map((c) => ({ ...c })),
                    rows: [{}],
                  })
                }
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FilePlus2 className="w-3.5 h-3.5" /> New Report
              </button>
              <button
                type="button"
                onClick={() => setNewColOpen(true)}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Add Column
              </button>
            </div>
          </section>

          {/* Progress against order */}
          {progressBars.length > 0 && (
            <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Progress Against Order
                </h2>
                <span className="text-xs font-mono-num text-slate-500">
                  Order {fmtN(qTot)} · Bal {fmtN(qTot - totals.output)}
                </span>
              </div>
              {progressBars.map(([k, label, grad]) => {
                const p = qTot > 0 ? Math.min(100, (totals[k] * 100) / qTot) : 0;
                return (
                  <div key={k} className="flex items-center gap-3 text-xs">
                    <span className="w-24 font-semibold text-slate-600 dark:text-slate-300 truncate">
                      {label}
                    </span>
                    <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${p.toFixed(1)}%` }}
                        className={`h-full rounded-full bg-gradient-to-r ${grad}`}
                      />
                    </div>
                    <span className="w-24 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {fmtN(totals[k])} ({pct(totals[k], qTot)})
                    </span>
                  </div>
                );
              })}
            </section>
          )}

          {/* Spreadsheet Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-x-auto tactile-card">
            <p className="px-3 pt-2.5 text-[11px] text-slate-400">
              Tip: Long-press or right-click any column header to add or delete a column.
            </p>
            <table
              className="w-full border-collapse text-xs mt-1"
              style={{ minWidth: `${640 + cols.length * 105}px` }}
            >
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200">
                  <th className="p-2 border border-slate-200 dark:border-slate-700 w-10">SL</th>
                  {cols.map((c) => (
                    <th
                      key={c.key}
                      onPointerDown={() => {
                        headerHoldRef.current = window.setTimeout(
                          () => setColMenuKey(c.key),
                          600
                        );
                      }}
                      onPointerUp={() => {
                        if (headerHoldRef.current) clearTimeout(headerHoldRef.current);
                      }}
                      onPointerLeave={() => {
                        if (headerHoldRef.current) clearTimeout(headerHoldRef.current);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setColMenuKey(c.key);
                      }}
                      className="p-2 border border-slate-200 dark:border-slate-700 font-bold whitespace-nowrap cursor-pointer select-none"
                    >
                      {c.label}
                    </th>
                  ))}
                  {hasBal && (
                    <th className="p-2 border border-slate-200 dark:border-slate-700">BAL.</th>
                  )}
                  <th className="p-2 border border-slate-200 dark:border-slate-700">ACTION</th>
                </tr>
              </thead>
              <tbody>
                {prd.rows.map((r, rIdx) => (
                  <tr key={rIdx}>
                    <td className="p-1.5 border border-slate-200 dark:border-slate-800 text-center font-bold text-slate-500">
                      {rIdx + 1}
                    </td>
                    {cols.map((c) => (
                      <td
                        key={c.key}
                        className="p-1 border border-slate-200 dark:border-slate-800 text-center"
                      >
                        {c.type === 'photo' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoCell({ row: rIdx, col: c.key });
                              setZoomMode(false);
                              setZoomScale(1);
                            }}
                            className="w-full min-h-[38px] flex items-center justify-center rounded-lg bg-slate-50 dark:bg-slate-800"
                          >
                            {r[c.key] ? (
                              <img
                                src={r[c.key]}
                                alt="Row"
                                className="h-9 w-12 object-cover rounded"
                              />
                            ) : (
                              <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                + Photo
                              </span>
                            )}
                          </button>
                        ) : (
                          <input
                            value={r[c.key] || ''}
                            onChange={(e) => updateCell(rIdx, c.key, e.target.value)}
                            placeholder="—"
                            className="w-full min-h-[36px] px-1.5 text-center rounded bg-transparent text-slate-900 dark:text-white focus:bg-slate-50 dark:focus:bg-slate-800"
                          />
                        )}
                      </td>
                    ))}
                    {hasBal && (
                      <td className="p-1.5 border border-slate-200 dark:border-slate-800 text-center font-mono-num font-bold text-slate-700 dark:text-slate-300">
                        {balTxt(r)}
                      </td>
                    )}
                    <td className="p-1.5 border border-slate-200 dark:border-slate-800 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setPrd((prev) => ({
                            ...prev,
                            rows:
                              prev.rows.length > 1
                                ? prev.rows.filter((_, i) => i !== rIdx)
                                : [{}],
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 font-bold text-[11px]"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-slate-800/60 font-bold text-slate-900 dark:text-white">
                <tr>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-center">
                    {firstTextColIdx < 0 ? 'TOTAL' : ''}
                  </td>
                  {cols.map((c, i) => (
                    <td
                      key={c.key}
                      className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono-num"
                    >
                      {i === firstTextColIdx
                        ? 'TOTAL'
                        : NUM_PROD_COLS.includes(c.key)
                          ? fmtN(totals[c.key])
                          : ''}
                    </td>
                  ))}
                  {hasBal && (
                    <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono-num">
                      {fmtN(totals.qty - totals.output)}
                    </td>
                  )}
                  <td className="p-2 border border-slate-200 dark:border-slate-700" />
                </tr>
                <tr>
                  <td className="p-2 border border-slate-200 dark:border-slate-700" />
                  {cols.map((c, i) => (
                    <td
                      key={c.key}
                      className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono-num text-indigo-600 dark:text-indigo-400"
                    >
                      {i === firstTextColIdx
                        ? '% OF ORDER'
                        : NUM_PROD_COLS.includes(c.key) && c.key !== 'qty'
                          ? pct(totals[c.key], qTot)
                          : ''}
                    </td>
                  ))}
                  {hasBal && (
                    <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono-num text-indigo-600 dark:text-indigo-400">
                      {pct(totals.qty - totals.output, qTot)}
                    </td>
                  )}
                  <td className="p-2 border border-slate-200 dark:border-slate-700" />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPrd((p) => ({ ...p, rows: [...p.rows, {}] }))}
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Row
            </button>
            <button
              type="button"
              onClick={handleSaveReport}
              className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Save className="w-4 h-4" /> Save Report
            </button>
          </div>

          {onUploadShared && (
            <button
              type="button"
              disabled={uploadingShared}
              onClick={async () => {
                setUploadingShared(true);
                try {
                  await onUploadShared(prd);
                } finally {
                  setUploadingShared(false);
                }
              }}
              className="w-full min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <CloudUpload className="w-4 h-4" />
              {uploadingShared ? 'Uploading...' : 'Upload Production Report to All Report'}
            </button>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> PDF / Print
            </button>
            <button
              type="button"
              disabled={busyExport}
              onClick={handleSharePdf}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" /> Share PDF
            </button>
            <button
              type="button"
              disabled={busyExport}
              onClick={handleShareJpg}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-3.5 h-3.5" /> Share JPG
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Backup
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" /> Import
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel CSV
            </button>
          </div>
        </div>
      )}

      {/* Column Context Menu */}
      {colMenuKey && (
        <div
          onClick={() => setColMenuKey(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-xs w-full p-4 space-y-2 tactile-card"
          >
            <h3 className="font-bold text-sm text-slate-900 dark:text-white pb-1 border-b border-slate-100 dark:border-slate-800">
              {cols.find((c) => c.key === colMenuKey)?.label}
            </h3>
            <button
              type="button"
              onClick={() => {
                setColMenuKey(null);
                setNewColOpen(true);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl text-left text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              + Add new column
            </button>
            <button
              type="button"
              onClick={() => handleDeleteColumn(colMenuKey)}
              className="w-full min-h-[42px] px-3 rounded-xl text-left text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              Delete column
            </button>
            <button
              type="button"
              onClick={() => setColMenuKey(null)}
              className="w-full min-h-[40px] px-3 rounded-xl text-center text-xs font-bold text-slate-500"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* New Column Modal */}
      {newColOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 space-y-3 tactile-card">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">New Column</h3>
            <input
              value={newColLabel}
              onChange={(e) => setNewColLabel(e.target.value)}
              placeholder="Column name (e.g. WASH, COLOR)"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNewColType('text')}
                className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                  newColType === 'text'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Text / Number
              </button>
              <button
                type="button"
                onClick={() => setNewColType('photo')}
                className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                  newColType === 'photo'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Photo
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setNewColOpen(false)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddColumn}
                className="min-h-[40px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
              >
                Add Column
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Cell Modal */}
      {photoCell && !drawPhoto && !camOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-5 space-y-3 tactile-card">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Photo — Row {photoCell.row + 1}
              </h3>
              <button
                type="button"
                onClick={() => setPhotoCell(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activePhotoUrl ? (
              zoomMode ? (
                <div className="space-y-2">
                  <div className="overflow-auto max-h-[56vh] rounded-xl bg-slate-100 dark:bg-slate-800">
                    <img
                      src={activePhotoUrl}
                      alt="Zoom"
                      style={{ width: `${zoomScale * 100}%` }}
                      className="block max-w-none"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setZoomScale((s) => Math.max(0.5, +(s - 0.35).toFixed(2)))}
                      className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomScale((s) => Math.min(3, +(s + 0.35).toFixed(2)))}
                      className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomMode(false)}
                      className="min-h-[38px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
                    >
                      Back
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <img
                    src={activePhotoUrl}
                    alt="Row"
                    className="max-w-full max-h-56 mx-auto rounded-xl object-contain"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await rotateDataUrl(activePhotoUrl, -90);
                        updateCell(photoCell.row, photoCell.col, r);
                      }}
                      className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> L
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await rotateDataUrl(activePhotoUrl, 90);
                        updateCell(photoCell.row, photoCell.col, r);
                      }}
                      className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      <RotateCw className="w-3.5 h-3.5" /> R
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomMode(true)}
                      className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                    >
                      Zoom
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawPhoto(true)}
                      className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      <PenTool className="w-3.5 h-3.5" /> Crop/Draw
                    </button>
                  </div>
                </>
              )
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">No photo uploaded.</div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => photoUploadRef.current?.click()}
                className="min-h-[40px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" /> Gallery
              </button>
              <button
                type="button"
                onClick={() => setCamOpen(true)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" /> In-App Camera
              </button>
            </div>
            {activePhotoUrl && (
              <button
                type="button"
                onClick={() => {
                  updateCell(photoCell.row, photoCell.col, '');
                  setPhotoCell(null);
                }}
                className="w-full min-h-[38px] rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Photo
              </button>
            )}
          </div>
        </div>
      )}

      {photoCell && camOpen && (
        <CameraModal
          shouldStamp={settings.stamp}
          userName={userName}
          aspect="1:1"
          title="Production Photo Camera"
          onClose={() => setCamOpen(false)}
          onCapture={(dataUrl) => {
            updateCell(photoCell.row, photoCell.col, dataUrl);
            setCamOpen(false);
          }}
        />
      )}

      {photoCell && drawPhoto && activePhotoUrl && (
        <AnnotateModal
          src={activePhotoUrl}
          onClose={() => setDrawPhoto(false)}
          onSave={(newSrc) => {
            updateCell(photoCell.row, photoCell.col, newSrc);
            setDrawPhoto(false);
          }}
        />
      )}

      {/* Import Merge/Replace Modal */}
      {importPending && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 space-y-3 tactile-card">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Import Production Backup
            </h3>
            <p className="text-xs text-slate-500">
              {importPending.length} report(s) found. Choose Merge or Replace.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  const next = [...prodList];
                  importPending.forEach((imp) => {
                    const idx = next.findIndex(
                      (x) => x.date === imp.date && (x.title || '') === (imp.title || '')
                    );
                    if (idx >= 0) next[idx] = imp;
                    else next.push(imp);
                  });
                  await onSaveProdList(next);
                  setImportPending(null);
                  notify('Production backup merged');
                }}
                className="min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
              >
                Merge
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onSaveProdList([...importPending]);
                  setImportPending(null);
                  notify('Production backup replaced');
                }}
                className="min-h-[42px] rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Replace
              </button>
            </div>
            <button
              type="button"
              onClick={() => setImportPending(null)}
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
