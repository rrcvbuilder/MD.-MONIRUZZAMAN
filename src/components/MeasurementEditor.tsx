import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Camera,
  Check,
  ClipboardPaste,
  ImageUp,
  Loader2,
  Lock,
  Minus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { CameraModal } from './CanvasModals';
import { MPRE, MSIGS } from '../constants';
import {
  InspectionReport,
  MeasurementPoint,
  MeasurementSheet,
  SavedStyleMeasurement,
} from '../types';
import {
  cellEval,
  colLetter,
  DEFAULT_READ_COLS,
  getReadingVals,
  makeEmptySizeReading,
  mfmt,
  msCount,
  parseSpecLine,
  ptNew,
  stripSerialPrefix,
  tolOf,
} from '../utils/aql';
import { shrinkImage } from '../utils/db';

interface MeasurementEditorProps {
  report: InspectionReport;
  savedStyles: SavedStyleMeasurement[];
  disabled: boolean;
  onUpdateMs: (updater: (ms: MeasurementSheet) => MeasurementSheet) => void;
  onSaveStyleNow: () => void;
  onApplySavedStyle: (style: SavedStyleMeasurement) => void;
  onOutToDefects: (outCount: number) => void;
  onOpenSignature: (key: string, label: string) => void;
  notify: (msg: string) => void;
}

export const MeasurementEditor: React.FC<MeasurementEditorProps> = ({
  report,
  savedStyles,
  disabled,
  onUpdateMs,
  onSaveStyleNow,
  onApplySavedStyle,
  onOutToDefects,
  onOpenSignature,
  notify,
}) => {
  const m = report.ms;
  const rc = m.readCols || DEFAULT_READ_COLS;
  const [subTab, setSubTab] = useState<'rd' | 'pt'>('rd');
  const [curSizeIdx, setCurSizeIdx] = useState(0);
  const [styleQuery, setStyleQuery] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [ocrCamOpen, setOcrCamOpen] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);

  const ocrFileRef = useRef<HTMLInputElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const runChartOcr = async (imageBase64: string) => {
    setOcrLoading(true);
    try {
      const res = await fetch('/api/ocr-measurement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64 }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Could not scan measurement chart');
      }
      const parsedSizes: string[] =
        Array.isArray(json.sizes) && json.sizes.length
          ? json.sizes.map((s: unknown) => String(s || '').trim()).filter(Boolean)
          : m.sizes;
      const finalSizes = parsedSizes.length ? parsedSizes.slice(0, 20) : ['S', 'M', 'L', 'XL', 'XXL'];
      const rawPts = Array.isArray(json.points) ? json.points : [];
      if (!rawPts.length) {
        notify('No measurement points recognized in photo. Try a clearer straight-on photo.');
        return;
      }
      const nextPts: MeasurementPoint[] = rawPts.slice(0, 80).map((pt: any) => ({
        n: stripSerialPrefix(String(pt.name || '')),
        tm: String(pt.tolMinus ?? ''),
        tp: String(pt.tolPlus ?? ''),
        s: finalSizes.map((_, i) => ({
          spec: String(pt.specs?.[i] ?? ''),
          vals: Array(rc).fill(''),
        })),
      }));
      onUpdateMs((prev) => ({
        ...prev,
        unit: json.unit === 'inch' ? 'inch' : json.unit === 'cm' ? 'cm' : prev.unit,
        sizes: finalSizes,
        pts: nextPts,
      }));
      setCurSizeIdx(0);
      setSubTab('rd');
      notify(`AI loaded ${nextPts.length} points & ${finalSizes.length} sizes!`);
    } catch (err: any) {
      notify(err?.message || 'AI measurement chart scan failed');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleOcrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const b64 = await shrinkImage(f, 'large', false, '');
      await runChartOcr(b64);
    } catch {
      notify('Could not read selected image');
    }
  };

  const safeSizeIdx = Math.min(curSizeIdx, Math.max(0, m.sizes.length - 1));
  const stats = useMemo(() => msCount(m), [m]);

  const matchingStyles = useMemo(() => {
    const q = styleQuery.trim().toLowerCase();
    const curStyle = report.style.trim().toLowerCase();
    const sorted = [...savedStyles].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) {
      if (curStyle) {
        return sorted.filter(
          (s) =>
            s.styleNo.toLowerCase().includes(curStyle) ||
            curStyle.includes(s.styleNo.toLowerCase())
        );
      }
      return sorted.slice(0, 5);
    }
    return sorted.filter(
      (s) =>
        s.styleNo.toLowerCase().includes(q) || s.buyer.toLowerCase().includes(q)
    );
  }, [savedStyles, styleQuery, report.style]);

  const toggleSpecLock = () => {
    if (disabled) return;
    onUpdateMs((prev) => {
      const next = !prev.specLocked;
      if (navigator.vibrate) navigator.vibrate(45);
      notify(
        next
          ? 'Actual Meas column LOCKED — Tab now skips directly across readings'
          : 'Actual Meas column UNLOCKED — You can edit specs'
      );
      return { ...prev, specLocked: next };
    });
  };

  const startLongPress = () => {
    if (disabled) return;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      toggleSpecLock();
      longPressTimerRef.current = null;
    }, 520);
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleReadingKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number
  ) => {
    if (e.key !== 'Tab' && e.key !== 'Enter') return;
    const totalRows = m.pts.length;
    if (!totalRows) return;

    const backward = e.key === 'Tab' && e.shiftKey;
    let nextRow = rowIdx;
    let nextCol = colIdx + (backward ? -1 : 1);

    if (nextCol >= rc) {
      nextCol = 0;
      nextRow = rowIdx + 1;
    } else if (nextCol < 0) {
      nextCol = rc - 1;
      nextRow = rowIdx - 1;
    }

    // When spec is locked OR using Enter/Tab between reading cells, jump directly to next reading cell
    if (m.specLocked || e.key === 'Enter' || nextRow !== rowIdx) {
      if (nextRow >= 0 && nextRow < totalRows) {
        e.preventDefault();
        const target = tableRef.current?.querySelector<HTMLInputElement>(
          `input[data-rd-row="${nextRow}"][data-rd-col="${nextCol}"]`
        );
        target?.focus();
        target?.select();
      }
    }
  };

  const addSize = () => {
    if (disabled || m.sizes.length >= 20) return;
    onUpdateMs((prev) => ({
      ...prev,
      sizes: [...prev.sizes, ''],
      pts: prev.pts.map((p) => ({
        ...p,
        s: [...p.s, makeEmptySizeReading(prev.readCols || DEFAULT_READ_COLS)],
      })),
    }));
    setCurSizeIdx(m.sizes.length);
  };

  const removeLastSize = () => {
    if (disabled || m.sizes.length <= 1) return;
    onUpdateMs((prev) => ({
      ...prev,
      sizes: prev.sizes.slice(0, -1),
      pts: prev.pts.map((p) => ({
        ...p,
        s: p.s.slice(0, -1),
      })),
    }));
    setCurSizeIdx((idx) => Math.min(idx, m.sizes.length - 2));
  };

  const changeReadCols = (delta: number) => {
    if (disabled) return;
    onUpdateMs((prev) => {
      const nextRc = Math.max(1, Math.min(12, (prev.readCols || DEFAULT_READ_COLS) + delta));
      return {
        ...prev,
        readCols: nextRc,
        pts: prev.pts.map((p) => ({
          ...p,
          s: p.s.map((z) => ({
            spec: z.spec,
            vals: getReadingVals(z, nextRc),
          })),
        })),
      };
    });
  };

  const updateSpec = (ptIdx: number, val: string) => {
    if (disabled || m.specLocked) return;
    onUpdateMs((prev) => {
      const pts = prev.pts.map((p, i) => {
        if (i !== ptIdx) return p;
        const s = p.s.map((z, si) => (si === safeSizeIdx ? { ...z, spec: val } : z));
        return { ...p, s };
      });
      return { ...prev, pts };
    });
  };

  const updateReading = (ptIdx: number, colIdx: number, val: string) => {
    if (disabled) return;
    onUpdateMs((prev) => {
      const curRc = prev.readCols || DEFAULT_READ_COLS;
      const pts = prev.pts.map((p, i) => {
        if (i !== ptIdx) return p;
        const s = p.s.map((z, si) => {
          if (si !== safeSizeIdx) return z;
          const vals = getReadingVals(z, curRc);
          vals[colIdx] = val;
          return { spec: z.spec, vals };
        });
        return { ...p, s };
      });
      return { ...prev, pts };
    });
  };

  const addPoint = (name = '') => {
    if (disabled) return;
    onUpdateMs((prev) => ({
      ...prev,
      pts: [...prev.pts, ptNew(name, '', '', prev.sizes.length, prev.readCols || DEFAULT_READ_COLS)],
    }));
  };

  const applyPasteSpecs = () => {
    const lines = pasteText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const added: MeasurementPoint[] = [];
    lines.forEach((l) => {
      const parsed = parseSpecLine(l);
      if (!parsed) return;
      const q = ptNew(parsed.n, parsed.tm, parsed.tp, m.sizes.length, rc);
      q.s[safeSizeIdx].spec = parsed.spec;
      added.push(q);
    });
    if (!added.length) {
      notify('Could not parse lines. Example: "Chest 52 1"');
      return;
    }
    onUpdateMs((prev) => ({ ...prev, pts: [...prev.pts, ...added] }));
    setPasteOpen(false);
    setPasteText('');
    notify(`Added ${added.length} point${added.length > 1 ? 's' : ''}`);
  };

  return (
    <div className="space-y-4">
      {/* Saved Style Measurement Library Search */}
      <section className="bg-gradient-to-br from-indigo-50/90 via-white to-sky-50/70 dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 p-4 tactile-card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <BookmarkCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Saved Style Measurement Library
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Search a saved style to auto-load its Actual Meas specs, tolerances & sizes.
            </p>
          </div>
          {!disabled && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={ocrLoading}
                onClick={() => setOcrCamOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                {ocrLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                {ocrLoading ? 'Scanning...' : 'Scan Chart Photo'}
              </button>
              <button
                type="button"
                disabled={ocrLoading}
                onClick={() => ocrFileRef.current?.click()}
                className="min-h-[36px] px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" /> Chart Image AI
              </button>
              <button
                type="button"
                onClick={onSaveStyleNow}
                className="min-h-[36px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
              >
                <Check className="w-3.5 h-3.5" /> Save Style
              </button>
              <input
                ref={ocrFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleOcrUpload}
              />
            </div>
          )}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={styleQuery}
            onChange={(e) => setStyleQuery(e.target.value)}
            placeholder="Search saved Style No or Buyer..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
          />
        </div>

        {matchingStyles.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {matchingStyles.map((st) => (
              <button
                key={st.id}
                type="button"
                disabled={disabled}
                onClick={() => onApplySavedStyle(st)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700/60 hover:border-indigo-500 text-left transition flex items-center gap-2 shadow-2xs disabled:opacity-50"
              >
                <div>
                  <span className="block text-xs font-bold text-slate-900 dark:text-white">
                    {st.styleNo}
                  </span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    {st.buyer ? `${st.buyer} · ` : ''}
                    {st.pts.length} pts · {st.sizes.length} sizes ({st.unit})
                  </span>
                </div>
                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70">
                  Apply
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-slate-400 mt-2">
            {savedStyles.length === 0
              ? 'No saved styles yet. Enter a Style No & Actual Meas to auto-save.'
              : 'No matching saved style found.'}
          </p>
        )}
      </section>

      {/* Sheet Settings: Line, Unit, Dynamic Sizes (starts at 5), Reading Columns Count */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Measurement Sheet</h2>
          <span
            className={`text-xs font-bold tabular-nums ${
              stats.out > 0
                ? 'text-rose-600 dark:text-rose-400'
                : stats.n > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400'
            }`}
          >
            {stats.n ? (stats.out ? `${stats.out} out of tolerance` : 'All OK') : 'Ready'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Line No</label>
            <input
              disabled={disabled}
              value={m.line}
              onChange={(e) => onUpdateMs((prev) => ({ ...prev, line: e.target.value }))}
              placeholder="e.g. Line 04"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Unit</label>
            <select
              disabled={disabled}
              value={m.unit}
              onChange={(e) =>
                onUpdateMs((prev) => ({ ...prev, unit: e.target.value as 'cm' | 'inch' }))
              }
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            >
              <option value="cm">cm</option>
              <option value="inch">inch</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Reading Columns / Size
            </label>
            <div className="flex items-center gap-2 min-h-[42px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
              <button
                type="button"
                disabled={disabled || rc <= 1}
                onClick={() => changeReadCols(-1)}
                className="w-8 h-8 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 flex items-center justify-center text-slate-700 dark:text-white disabled:opacity-40"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="flex-1 text-center text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {rc} ({Array.from({ length: Math.min(rc, 4) }, (_, i) => colLetter(i)).join(',')}
                {rc > 4 ? '...' : ''})
              </span>
              <button
                type="button"
                disabled={disabled || rc >= 12}
                onClick={() => changeReadCols(1)}
                className="w-8 h-8 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 flex items-center justify-center text-slate-700 dark:text-white disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Dynamic Size List */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-xs font-semibold text-slate-500">
              Sizes ({m.sizes.length} active — starts with 5, add/remove freely)
            </label>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={disabled || m.sizes.length <= 1}
                onClick={removeLastSize}
                className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1"
              >
                <Minus className="w-3 h-3" /> Size
              </button>
              <button
                type="button"
                disabled={disabled || m.sizes.length >= 20}
                onClick={addSize}
                className="min-h-[32px] px-2.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Add Size
              </button>
            </div>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
            {m.sizes.map((s, idx) => (
              <input
                key={idx}
                disabled={disabled}
                value={s}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateMs((prev) => ({
                    ...prev,
                    sizes: prev.sizes.map((x, si) => (si === idx ? val : x)),
                  }));
                }}
                placeholder={`Sz ${idx + 1}`}
                className="min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center text-sm font-bold text-slate-900 dark:text-white"
              />
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Print measurement sheet even when empty
          </span>
          <input
            type="checkbox"
            disabled={disabled}
            checked={m.force}
            onChange={(e) => onUpdateMs((prev) => ({ ...prev, force: e.target.checked }))}
            className="w-5 h-5 accent-indigo-600 rounded"
          />
        </label>
      </section>

      {/* Readings vs Points & Tolerance Switcher */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80">
        <button
          type="button"
          onClick={() => setSubTab('rd')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            subTab === 'rd'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Readings ({m.pts.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pt')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            subTab === 'pt'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Points & Tolerance
        </button>
      </div>

      {subTab === 'rd' ? (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Readings</h2>
              <button
                type="button"
                disabled={disabled}
                onClick={toggleSpecLock}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border transition ${
                  m.specLocked
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {m.specLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                {m.specLocked ? 'Actual Meas Locked' : 'Hold Actual Meas to Lock'}
              </button>
            </div>
          </div>

          {/* Size Selector Tabs */}
          <div className="flex gap-1.5 overflow-x-auto pb-2 mb-3">
            {m.sizes.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setCurSizeIdx(idx)}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold shrink-0 border transition ${
                  safeSizeIdx === idx
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {s || `Size ${idx + 1}`}
              </button>
            ))}
          </div>

          {m.pts.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500">
              No measurement points yet. Switch to{' '}
              <button
                type="button"
                onClick={() => setSubTab('pt')}
                className="text-indigo-600 dark:text-indigo-400 font-bold underline"
              >
                Points & Tolerance
              </button>{' '}
              or pick a saved style above.
            </div>
          ) : (
            <div className="overflow-x-auto -mx-2 px-2">
              <table ref={tableRef} className="w-full border-collapse min-w-[460px]">
                <thead>
                  <tr>
                    <th className="text-center text-[11px] font-bold text-slate-500 py-2 px-1 border-b border-slate-200 dark:border-slate-700 w-[34px]">
                      SL
                    </th>
                    <th className="text-left text-[11px] font-bold text-slate-500 py-2 px-2 border-b border-slate-200 dark:border-slate-700 w-[32%]">
                      Measurement Point
                    </th>
                    <th
                      onPointerDown={startLongPress}
                      onPointerUp={clearLongPress}
                      onPointerLeave={clearLongPress}
                      onPointerCancel={clearLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        toggleSpecLock();
                      }}
                      title="Hold (long-press) to lock/unlock Actual Meas"
                      className={`actual-meas-th text-center text-[11px] font-extrabold py-2 px-1.5 select-none cursor-pointer w-[84px] ${
                        m.specLocked
                          ? 'bg-amber-100/80 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {m.specLocked && <Lock className="w-3 h-3 shrink-0" />}
                        <span>Actual Meas</span>
                      </div>
                    </th>
                    {Array.from({ length: rc }, (_, ci) => (
                      <th
                        key={ci}
                        className="text-center text-[11px] font-bold text-slate-600 dark:text-slate-300 py-2 px-1 border-b border-slate-200 dark:border-slate-700 min-w-[54px]"
                      >
                        {colLetter(ci)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {m.pts.map((p, rowIdx) => {
                    const z = p.s[safeSizeIdx] || makeEmptySizeReading(rc);
                    const vals = getReadingVals(z, rc);
                    const ev = cellEval(p, z, rc);
                    const T = tolOf(p);
                    const specNum = parseFloat(z.spec);
                    const rangeLabel = !isNaN(specNum)
                      ? `${mfmt(specNum - T[0])}–${mfmt(specNum + T[1])}`
                      : '';
                    const isLastRow = rowIdx === m.pts.length - 1;
                    const cleanName = stripSerialPrefix(p.n);

                    return (
                      <tr key={rowIdx}>
                        <td className="py-1.5 px-1 text-center text-[11px] font-mono-num font-bold text-slate-500">
                          {rowIdx + 1}
                        </td>
                        <td className="py-1.5 px-2 align-middle">
                          <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                            {cleanName || `Point ${rowIdx + 1}`}
                          </div>
                          {rangeLabel && (
                            <div className="text-[10px] font-mono-num text-slate-400">
                              {rangeLabel}
                            </div>
                          )}
                        </td>

                        {/* Bold Bordered Actual Meas Column with Long-Press Lock */}
                        <td
                          onPointerDown={startLongPress}
                          onPointerUp={clearLongPress}
                          onPointerLeave={clearLongPress}
                          onPointerCancel={clearLongPress}
                          className={`actual-meas-td ${isLastRow ? 'actual-meas-last' : ''} p-1 ${
                            m.specLocked
                              ? 'bg-amber-50/70 dark:bg-amber-950/30'
                              : 'bg-slate-50/80 dark:bg-slate-800/50'
                          }`}
                        >
                          <input
                            inputMode="decimal"
                            readOnly={disabled || m.specLocked}
                            tabIndex={m.specLocked ? -1 : 0}
                            value={z.spec}
                            onFocus={(e) => {
                              if (m.specLocked) {
                                e.currentTarget.blur();
                              }
                            }}
                            onChange={(e) => updateSpec(rowIdx, e.target.value)}
                            placeholder="Spec"
                            className={`w-full min-h-[38px] px-1 rounded-lg text-center text-xs font-extrabold font-mono-num border ${
                              m.specLocked
                                ? 'bg-transparent border-transparent text-amber-900 dark:text-amber-200 cursor-not-allowed select-none'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white'
                            }`}
                          />
                        </td>

                        {/* Dynamic Reading Columns (A, B, C, ...) */}
                        {vals.map((val, colIdx) => {
                          const status = ev[colIdx];
                          return (
                            <td key={colIdx} className="p-1">
                              <input
                                data-rd-row={rowIdx}
                                data-rd-col={colIdx}
                                inputMode="decimal"
                                disabled={disabled}
                                value={val}
                                onKeyDown={(e) => handleReadingKeyDown(e, rowIdx, colIdx)}
                                onChange={(e) => updateReading(rowIdx, colIdx, e.target.value)}
                                className={`w-full min-h-[38px] px-1 rounded-lg text-center text-xs font-bold font-mono-num border transition ${
                                  status === 'out'
                                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-700 dark:text-rose-300'
                                    : status === 'ok'
                                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 text-emerald-800 dark:text-emerald-300'
                                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                                }`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Measurement Points & Tolerances
            </h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Quick Add</label>
            <div className="flex flex-wrap gap-1.5">
              {MPRE.map((name) => (
                <button
                  key={name}
                  type="button"
                  disabled={disabled}
                  onClick={() => addPoint(name)}
                  className="min-h-[34px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  + {name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => addPoint('')}
              className="min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Point
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setPasteOpen(true)}
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-xs text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
            >
              <ClipboardPaste className="w-4 h-4" /> Paste Spec
            </button>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!stats.out) {
                notify('No out-of-tolerance readings found.');
                return;
              }
              onOutToDefects(stats.out);
            }}
            className="w-full min-h-[40px] rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-bold text-xs"
          >
            Send Out-of-Tolerance ({stats.out}) to Defects
          </button>

          <div className="space-y-2.5 pt-1">
            {m.pts.map((p, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2"
              >
                <input
                  disabled={disabled}
                  value={p.n}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateMs((prev) => ({
                      ...prev,
                      pts: prev.pts.map((x, i) => (i === idx ? { ...x, n: val } : x)),
                    }));
                  }}
                  placeholder={`Point ${idx + 1} name`}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white"
                />
                <div className="grid grid-cols-[1fr_1fr_42px] gap-2">
                  <input
                    disabled={disabled}
                    inputMode="decimal"
                    value={p.tm}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateMs((prev) => ({
                        ...prev,
                        pts: prev.pts.map((x, i) => (i === idx ? { ...x, tm: val } : x)),
                      }));
                    }}
                    placeholder="Tol -"
                    className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
                  />
                  <input
                    disabled={disabled}
                    inputMode="decimal"
                    value={p.tp}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateMs((prev) => ({
                        ...prev,
                        pts: prev.pts.map((x, i) => (i === idx ? { ...x, tp: val } : x)),
                      }));
                    }}
                    placeholder="Tol +"
                    className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onUpdateMs((prev) => ({
                        ...prev,
                        pts: prev.pts.filter((_, i) => i !== idx),
                      }))
                    }
                    className="min-h-[38px] rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Note and 6 Measurement Sheet Signatures */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Note & Signatures</h2>
        <textarea
          disabled={disabled}
          rows={3}
          value={m.note}
          onChange={(e) => onUpdateMs((prev) => ({ ...prev, note: e.target.value }))}
          placeholder="Measurement notes or observations..."
          className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
        />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {MSIGS.map(([k, label]) => {
            const sigSrc = report.sig?.[k];
            return (
              <button
                key={k}
                type="button"
                disabled={disabled}
                onClick={() => onOpenSignature(k, label)}
                className="min-h-[76px] p-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 flex flex-col items-center justify-between hover:border-indigo-400 transition"
              >
                {sigSrc ? (
                  <img src={sigSrc} alt={label} className="h-10 object-contain dark:invert" />
                ) : (
                  <span className="text-[11px] text-slate-400 my-auto">Tap to sign</span>
                )}
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Paste Spec Modal */}
      {pasteOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-5 space-y-3 tactile-card">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Paste Spec Sheet</h3>
            <p className="text-xs text-slate-500">
              One point per line: <b>Name Spec Tol</b> (or <b>Name Spec Tol- Tol+</b>)
            </p>
            <textarea
              rows={7}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'Chest 52 1\nBody length 70 1.5\nSleeve 22 0.5 1'}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyPasteSpecs}
                className="min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold"
              >
                Add Points
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Full Frame Camera for AI Chart Scan */}
      {ocrCamOpen && (
        <CameraModal
          shouldStamp={false}
          userName=""
          aspect="free"
          title="Scan Measurement Chart (AI)"
          onClose={() => setOcrCamOpen(false)}
          onCapture={(dataUrl) => {
            setOcrCamOpen(false);
            runChartOcr(dataUrl);
          }}
        />
      )}
    </div>
  );
};
