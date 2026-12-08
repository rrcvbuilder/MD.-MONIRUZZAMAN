import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  CloudUpload,
  Eye,
  ImagePlus,
  Lock,
  PenTool,
  Plus,
  Save,
  ScanLine,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { AQLS, STY } from '../constants';
import {
  AppSettings,
  InspectionReport,
  MeasurementSheet,
  ResultStatus,
  SavedStyleMeasurement,
  StylingState,
} from '../types';
import { calc, effLib, msCount, parsePts, tplOf } from '../utils/aql';
import { shrinkImage } from '../utils/db';
import {
  AnnotateModal,
  BarcodeScannerModal,
  CameraModal,
  LightboxModal,
  SignatureModal,
} from './CanvasModals';
import { MeasurementEditor } from './MeasurementEditor';

interface InspectionEditorProps {
  report: InspectionReport;
  settings: AppSettings;
  savedStyles: SavedStyleMeasurement[];
  userRole: 'Admin' | 'Inspector';
  userName: string;
  isDirty: boolean;
  t: (k: string) => string;
  onChange: (updated: InspectionReport) => void;
  onSave: () => Promise<void>;
  onPreview: () => Promise<void>;
  onFinalize: () => Promise<void>;
  onUnlock: () => Promise<void>;
  onSaveStyleNow: () => void;
  onApplySavedStyle: (style: SavedStyleMeasurement) => void;
  onUploadShared?: (r: InspectionReport) => Promise<void>;
  notify: (msg: string) => void;
}

export const InspectionEditor: React.FC<InspectionEditorProps> = ({
  report,
  settings,
  savedStyles,
  userRole,
  userName,
  isDirty,
  t,
  onChange,
  onSave,
  onPreview,
  onFinalize,
  onUnlock,
  onSaveStyleNow,
  onApplySavedStyle,
  onUploadShared,
  notify,
}) => {
  const [subTab, setSubTab] = useState<'insp' | 'ms' | 'ct' | 'bc'>('insp');
  const [dept, setDept] = useState<'all' | 'info' | 'aql' | 'gsm' | 'defects' | 'finish'>('all');
  const [uploadingShared, setUploadingShared] = useState(false);
  const [sigTarget, setSigTarget] = useState<{ key: string; label: string } | null>(null);
  const [camTargetIdx, setCamTargetIdx] = useState<number | null>(null);
  const [scanMode, setScanMode] = useState<{ multi: boolean; cartonIdx?: number } | null>(null);
  const [annotateIdx, setAnnotateIdx] = useState<number | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [manualBarcode, setManualBarcode] = useState('');
  const [activeSuggestField, setActiveSuggestField] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetIdxRef = useRef<number | null>(null);

  const locked = Boolean(report.final);
  const c = useMemo(() => calc(report, settings.holdLimit), [report, settings.holdLimit]);
  const msStats = useMemo(() => msCount(report.ms), [report.ms]);
  const effectiveLib = useMemo(() => effLib(report.buyer, settings), [report.buyer, settings]);

  const setField = <K extends keyof InspectionReport>(k: K, val: InspectionReport[K]) => {
    if (locked) return;
    const next: InspectionReport = { ...report, [k]: val, upd: Date.now() };
    if (settings.autoRes && next.resAuto) {
      const nc = calc(next, settings.holdLimit);
      next.result = nc.sug;
    }
    onChange(next);
  };

  const applyBuyerTemplateIfAny = (buyerName: string) => {
    const tp = tplOf(buyerName, settings);
    if (!tp || report.tplName === tp.buyer) return;
    const next: InspectionReport = {
      ...report,
      buyer: buyerName,
      tplName: tp.buyer,
      level: tp.level || report.level,
      aqlMa: tp.ma || report.aqlMa,
      aqlMi: tp.mi || report.aqlMi,
      upd: Date.now(),
    };
    const parsedPts = parsePts(
      tp.pts,
      next.ms.sizes.length,
      next.ms.readCols
    );
    if (parsedPts.length && !next.ms.pts.length) {
      const szArr = [...next.ms.sizes];
      if (tp.sizes) {
        String(tp.sizes)
          .split(',')
          .map((s) => s.trim())
          .forEach((s, i) => {
            if (i < szArr.length) szArr[i] = s;
          });
      }
      next.ms = { ...next.ms, sizes: szArr, pts: parsedPts };
    }
    onChange(next);
    notify(`Template applied: ${tp.buyer}`);
  };

  const updateDefect = (idx: number, key: 'd' | 'c' | 'ma' | 'mi', val: string) => {
    if (locked) return;
    const defects = report.defects.map((d, i) => (i === idx ? { ...d, [key]: val } : d));
    const next: InspectionReport = { ...report, defects, upd: Date.now() };
    if (settings.autoRes && next.resAuto) {
      next.result = calc(next, settings.holdLimit).sug;
    }
    onChange(next);
  };

  const quickPickDefect = (name: string, sev: 'Critical' | 'Major' | 'Minor') => {
    if (locked) return;
    const k = sev === 'Critical' ? 'c' : sev === 'Major' ? 'ma' : 'mi';
    const defects = [...report.defects];
    const ex = defects.find((d) => d.d.trim().toLowerCase() === name.toLowerCase());
    if (ex) {
      ex[k] = String((+ex[k] || 0) + 1);
    } else {
      const emptyIdx = defects.findIndex((d) => !d.d && !d.c && !d.ma && !d.mi);
      const row = { d: name, c: '', ma: '', mi: '' };
      row[k] = '1';
      if (emptyIdx >= 0) defects[emptyIdx] = row;
      else defects.push(row);
    }
    const next: InspectionReport = { ...report, defects, upd: Date.now() };
    if (settings.autoRes && next.resAuto) {
      next.result = calc(next, settings.holdLimit).sug;
    }
    onChange(next);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || locked) return;
    const targetIdx = uploadTargetIdxRef.current;
    uploadTargetIdxRef.current = null;
    const nextPhotos = [...report.photos];
    for (let i = 0; i < files.length; i++) {
      try {
        const src = await shrinkImage(files[i], settings.pq, settings.stamp, userName);
        if (targetIdx !== null && i === 0 && nextPhotos[targetIdx]) {
          nextPhotos[targetIdx] = { ...nextPhotos[targetIdx], src };
        } else {
          nextPhotos.push({ src, cap: '', def: '', sev: '' });
        }
      } catch {
        notify('Could not read selected image');
      }
    }
    onChange({ ...report, photos: nextPhotos, upd: Date.now() });
  };

  const nowTimeStr = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const renderSuggestInput = (
    field: 'buyer' | 'order' | 'style' | 'item' | 'contact' | 'merch',
    label: string,
    placeholder?: string
  ) => {
    const val = String(report[field] || '');
    const list = (settings.lists?.[field] || []).filter((x) =>
      val ? x.toLowerCase().includes(val.toLowerCase()) && x !== val : true
    );
    return (
      <div className="relative">
        <label className="block text-xs font-semibold text-slate-500 mb-1">{label}</label>
        <input
          disabled={locked}
          value={val}
          placeholder={placeholder}
          onFocus={() => setActiveSuggestField(field)}
          onBlur={() => setTimeout(() => setActiveSuggestField(null), 160)}
          onChange={(e) => setField(field, e.target.value)}
          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
        />
        {!locked && activeSuggestField === field && list.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-40 overflow-y-auto">
            {list.slice(0, 8).map((item) => (
              <button
                key={item}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (field === 'buyer') applyBuyerTemplateIfAny(item);
                  else setField(field, item);
                  setActiveSuggestField(null);
                }}
                className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 overflow-x-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handlePhotoUpload}
      />

      {/* Sticky Inspection Action & AQL Bar */}
      <div className="sticky top-[58px] z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono-num font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                {report.no || 'Draft Report'}
              </span>
              {locked && (
                <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                  FINAL LOCKED
                </span>
              )}
              {isDirty && !locked && (
                <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  • Unsaved
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Lot {report.lot || '—'} / Sample {c.sample || '—'} · C:{c.c} Ma:{c.ma}/{c.allowMa || '—'} Mi:{c.mi}/{c.allowMi || '—'}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                report.result === 'Pass'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : report.result === 'Fail'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : report.result === 'Hold'
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {report.result || t('Pending')}
            </span>
            <button
              type="button"
              onClick={onPreview}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" /> PDF
            </button>
            {!locked && (
              <button
                type="button"
                onClick={onSave}
                className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> {t('Save')}
              </button>
            )}
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-4 gap-1 mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
          {[
            ['insp', 'Inspection', null],
            ['ms', 'Measure', msStats.out ? `(${msStats.out})` : null],
            ['ct', 'Cartons', report.cartons.length ? `(${report.cartons.length})` : null],
            ['bc', 'Barcodes', report.barcodes.length ? `(${report.barcodes.length})` : null],
          ].map(([k, label, badge]: any) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={`min-h-[36px] rounded-xl text-xs font-bold transition ${
                subTab === k
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label} {badge && <span className="opacity-80">{badge}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-tab Content */}
      {subTab === 'insp' && (
        <div className="space-y-4">
          {/* Department-Wise Filter Bar */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {[
              ['all', 'Show All'],
              ['info', '1. Info & Order'],
              ['aql', '2. AQL & Carton'],
              ['gsm', '3. GSM & Styling'],
              ['defects', '4. Defects & Photos'],
              ['finish', '5. Result & Upload'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDept(k as any)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-bold shrink-0 border transition ${
                  dept === k
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {(dept === 'all' || dept === 'info') && (
          <>
          {/* Type of Inspection */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Type of Inspection</h2>
            <div className="flex flex-wrap gap-2">
              {['Inline', 'Pre Final', 'Final'].map((tp) => (
                <button
                  key={tp}
                  type="button"
                  disabled={locked}
                  onClick={() => setField('type', report.type === tp ? '' : tp)}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border transition ${
                    report.type === tp
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {tp}
                </button>
              ))}
            </div>
            <input
              disabled={locked}
              value={report.typeOther}
              onChange={(e) => setField('typeOther', e.target.value)}
              placeholder="Or type other inspection type..."
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </section>

          {/* Inspection Info */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Inspection Info</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Inspection Date</label>
                <input
                  type="date"
                  disabled={locked}
                  value={report.date}
                  onChange={(e) => setField('date', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Inspected By</label>
                <input
                  disabled={locked}
                  value={report.by}
                  onChange={(e) => setField('by', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              {renderSuggestInput('contact', 'Contact Person')}
              {renderSuggestInput('merch', 'Merchandiser')}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Start Time</label>
                <div className="flex gap-2">
                  <input
                    disabled={locked}
                    value={report.start}
                    onChange={(e) => setField('start', e.target.value)}
                    placeholder="HH:MM"
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => setField('start', nowTimeStr())}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Clock className="w-3.5 h-3.5" /> Now
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Finish Time</label>
                <div className="flex gap-2">
                  <input
                    disabled={locked}
                    value={report.finish}
                    onChange={(e) => setField('finish', e.target.value)}
                    placeholder="HH:MM"
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => setField('finish', nowTimeStr())}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Clock className="w-3.5 h-3.5" /> Now
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1">Report No</label>
                <input
                  disabled={locked}
                  value={report.no}
                  onChange={(e) => setField('no', e.target.value)}
                  placeholder="Auto generated on Save or enter custom"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
            </div>
          </section>

          {/* Order Details */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Order Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {renderSuggestInput('buyer', 'Buyer')}
              {renderSuggestInput('order', 'Order No')}
              {renderSuggestInput('style', 'Style No')}
              {renderSuggestInput('item', 'Item')}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Order Quantity</label>
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={report.oqty}
                  onChange={(e) => setField('oqty', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Offer Qty</label>
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={report.offer}
                  onChange={(e) => setField('offer', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Extra Qty</label>
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={report.extra}
                  onChange={(e) => setField('extra', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Short Qty</label>
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={report.short}
                  onChange={(e) => setField('short', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
            </div>
          </section>
          </>
          )}

          {(dept === 'all' || dept === 'aql') && (
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Sampling & AQL</h2>
            <div className="flex gap-2">
              {['I', 'II', 'III'].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  disabled={locked}
                  onClick={() => setField('level', lv)}
                  className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold border ${
                    report.level === lv
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Level {lv}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">AQL Major</label>
                <select
                  disabled={locked}
                  value={report.aqlMa}
                  onChange={(e) => setField('aqlMa', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {AQLS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">AQL Minor</label>
                <select
                  disabled={locked}
                  value={report.aqlMi}
                  onChange={(e) => setField('aqlMi', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {AQLS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Lot Size</label>
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={report.lot}
                  onChange={(e) => setField('lot', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Sample Size (auto: {c.sample || '—'})
                </label>
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={report.sample}
                  placeholder={String(c.sample || '')}
                  onChange={(e) => setField('sample', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Allowed Major (auto: {c.allowMa === '' ? '—' : c.allowMa})
                </label>
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={report.allowMa}
                  placeholder={String(c.allowMa ?? '')}
                  onChange={(e) => setField('allowMa', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Allowed Minor (auto: {c.allowMi === '' ? '—' : c.allowMi})
                </label>
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={report.allowMi}
                  placeholder={String(c.allowMi ?? '')}
                  onChange={(e) => setField('allowMi', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-500 mb-1">Carton No</label>
                <input
                  disabled={locked}
                  value={report.carton}
                  onChange={(e) => setField('carton', e.target.value)}
                  placeholder="e.g. 1-45, 50, 62"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
          </section>
          )}

          {(dept === 'all' || dept === 'gsm') && (
          <>
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">GSM & PP Sample</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">GSM Required</label>
                <input
                  disabled={locked}
                  value={report.gsmReq}
                  onChange={(e) => setField('gsmReq', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">GSM Found</label>
                <input
                  disabled={locked}
                  value={report.gsmFound}
                  onChange={(e) => setField('gsmFound', e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                Confirmed P.P Sample Available?
              </label>
              <div className="flex gap-2">
                {['Yes', 'No'].map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={locked}
                    onClick={() => setField('pp', report.pp === v ? '' : v)}
                    className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold border ${
                      report.pp === v
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 15 Styling Checks */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
              Styling Checklist (15 Items)
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {STY.map((name) => {
                const st: StylingState = report.sty?.[name] || '';
                const toggle = (target: StylingState) => {
                  if (locked) return;
                  const nextVal: StylingState = st === target ? '' : target;
                  onChange({
                    ...report,
                    sty: { ...report.sty, [name]: nextVal },
                    upd: Date.now(),
                  });
                };
                return (
                  <div key={name} className="py-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {name}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => toggle('ok')}
                        className={`w-10 h-9 rounded-lg font-bold text-sm border transition ${
                          st === 'ok'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => toggle('no')}
                        className={`w-10 h-9 rounded-lg font-bold text-sm border transition ${
                          st === 'no'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        ✗
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          </>
          )}

          {(dept === 'all' || dept === 'defects') && (
          <>
          {/* Defects */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3 overflow-hidden">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Defects</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">Quick Pick</label>
              <div className="flex flex-wrap gap-1.5">
                {effectiveLib.map((d, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={locked}
                    onClick={() => quickPickDefect(d.n, d.sev)}
                    className="min-h-[34px] max-w-full px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 truncate"
                  >
                    + {d.n}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {report.defects.map((d, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2 min-w-0"
                >
                  <input
                    disabled={locked}
                    value={d.d}
                    onChange={(e) => updateDefect(idx, 'd', e.target.value)}
                    placeholder={`Defect ${idx + 1} description`}
                    className="w-full min-w-0 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_38px] gap-1.5 min-w-0">
                    <input
                      disabled={locked}
                      inputMode="numeric"
                      value={d.c}
                      onChange={(e) => updateDefect(idx, 'c', e.target.value)}
                      placeholder="Crit"
                      className="w-full min-w-0 min-h-[38px] px-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-center font-mono-num"
                    />
                    <input
                      disabled={locked}
                      inputMode="numeric"
                      value={d.ma}
                      onChange={(e) => updateDefect(idx, 'ma', e.target.value)}
                      placeholder="Maj"
                      className="w-full min-w-0 min-h-[38px] px-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-center font-mono-num"
                    />
                    <input
                      disabled={locked}
                      inputMode="numeric"
                      value={d.mi}
                      onChange={(e) => updateDefect(idx, 'mi', e.target.value)}
                      placeholder="Min"
                      className="w-full min-w-0 min-h-[38px] px-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-center font-mono-num"
                    />
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        const nextDef = report.defects.filter((_, i) => i !== idx);
                        if (!nextDef.length) nextDef.push({ d: '', c: '', ma: '', mi: '' });
                        onChange({ ...report, defects: nextDef, upd: Date.now() });
                      }}
                      className="min-h-[38px] rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={locked}
              onClick={() =>
                onChange({
                  ...report,
                  defects: [...report.defects, { d: '', c: '', ma: '', mi: '' }],
                  upd: Date.now(),
                })
              }
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Defect Row
            </button>
          </section>
          </>
          )}

          {(dept === 'all' || dept === 'finish') && (
          <>
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Comments & Result</h2>
            <textarea
              disabled={locked}
              rows={3}
              value={report.comments}
              onChange={(e) => setField('comments', e.target.value)}
              placeholder="Comments & Action..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <label className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>Auto calculate result from AQL</span>
              <input
                type="checkbox"
                disabled={locked}
                checked={report.resAuto}
                onChange={(e) => {
                  const resAuto = e.target.checked;
                  onChange({
                    ...report,
                    resAuto,
                    result: resAuto ? c.sug : report.result,
                    upd: Date.now(),
                  });
                }}
                className="w-5 h-5 accent-indigo-600"
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['Pass', 'Fail', 'Hold'] as ResultStatus[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  disabled={locked}
                  onClick={() =>
                    onChange({
                      ...report,
                      resAuto: false,
                      result: report.result === v ? '' : v,
                      upd: Date.now(),
                    })
                  }
                  className={`min-h-[42px] rounded-xl text-xs font-bold border transition ${
                    report.result === v
                      ? v === 'Pass'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : v === 'Fail'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-amber-500 text-white border-amber-500'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </section>

          {/* Main Report Signatures */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Signatures</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                ['prep', 'Prepared By'],
                ['fini', 'Fini. Inch'],
                ['pm', 'P.M'],
                ['qm', 'Q.M'],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  disabled={locked}
                  onClick={() => setSigTarget({ key: k, label })}
                  className="min-h-[82px] p-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 flex flex-col items-center justify-between"
                >
                  {report.sig?.[k] ? (
                    <img
                      src={report.sig[k]}
                      alt={label}
                      className="h-10 object-contain dark:invert"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400 my-auto">Tap to sign</span>
                  )}
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    {label}
                  </span>
                </button>
              ))}
            </div>
          </section>
          </>
          )}

          {(dept === 'all' || dept === 'defects') && (
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3 overflow-hidden">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Inspection Photos ({report.photos.filter((p) => p.src).length})
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={locked}
                onClick={() => setCamTargetIdx(-1)}
                className="min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Camera className="w-4 h-4" /> Camera (1:1)
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  uploadTargetIdxRef.current = null;
                  fileInputRef.current?.click();
                }}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4" /> Gallery
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() =>
                  onChange({
                    ...report,
                    photos: [...report.photos, { src: '', cap: '', def: '', sev: '' }],
                    upd: Date.now(),
                  })
                }
                className="col-span-2 sm:col-span-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Empty Slot
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {report.photos.map((p, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                >
                  {p.src ? (
                    <img
                      src={p.src}
                      alt={p.cap || `Photo ${idx + 1}`}
                      onClick={() => setLightboxIdx(idx)}
                      className={`w-full rounded-lg object-cover cursor-pointer ${
                        settings.pbox === '1:1' ? 'aspect-square' : 'aspect-video'
                      }`}
                    />
                  ) : (
                    <div className="w-full aspect-video rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                      <span>No image</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => setCamTargetIdx(idx)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold"
                        >
                          Camera
                        </button>
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => {
                            uploadTargetIdxRef.current = idx;
                            fileInputRef.current?.click();
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 font-bold text-slate-700 dark:text-slate-200"
                        >
                          Upload
                        </button>
                      </div>
                    </div>
                  )}

                  <input
                    disabled={locked}
                    value={p.cap}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange({
                        ...report,
                        photos: report.photos.map((x, i) => (i === idx ? { ...x, cap: val } : x)),
                        upd: Date.now(),
                      });
                    }}
                    placeholder={`Photo ${idx + 1} caption`}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      disabled={locked}
                      value={p.def}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = effectiveLib.find((d) => d.n === val);
                        onChange({
                          ...report,
                          photos: report.photos.map((x, i) =>
                            i === idx
                              ? { ...x, def: val, sev: found ? found.sev : x.sev }
                              : x
                          ),
                          upd: Date.now(),
                        });
                      }}
                      className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">Defect tag</option>
                      {effectiveLib.map((d) => (
                        <option key={d.n} value={d.n}>
                          {d.n}
                        </option>
                      ))}
                    </select>
                    <select
                      disabled={locked}
                      value={p.sev}
                      onChange={(e) => {
                        const val = e.target.value;
                        onChange({
                          ...report,
                          photos: report.photos.map((x, i) => (i === idx ? { ...x, sev: val } : x)),
                          upd: Date.now(),
                        });
                      }}
                      className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">Severity</option>
                      <option value="Critical">Critical</option>
                      <option value="Major">Major</option>
                      <option value="Minor">Minor</option>
                    </select>
                  </div>

                  <div className="flex gap-2">
                    {p.src && (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => setAnnotateIdx(idx)}
                        className="flex-1 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1"
                      >
                        <PenTool className="w-3.5 h-3.5" /> Annotate
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        onChange({
                          ...report,
                          photos: report.photos.filter((_, i) => i !== idx),
                          upd: Date.now(),
                        })
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
          )}

          {(dept === 'all' || dept === 'finish') && (
          <>
          {/* Finalize & Upload to All Report */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            {locked ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-300 text-xs font-bold">
                  <Lock className="w-4 h-4" />
                  Finalized by {report.finalBy || 'Inspector'}
                </div>
                {userRole === 'Admin' && (
                  <button
                    type="button"
                    onClick={onUnlock}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Unlock className="w-4 h-4" /> Admin Unlock
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    Finalizing saves, locks editing, and syncs a FINAL official copy.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onFinalize}
                  className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Check className="w-4 h-4" /> Finalize & Lock
                </button>
              </div>
            )}

            {onUploadShared && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  Publish this report to the shared <b>All Report</b> team feed for all QC staff.
                </span>
                <button
                  type="button"
                  disabled={uploadingShared}
                  onClick={async () => {
                    setUploadingShared(true);
                    try {
                      await onUploadShared(report);
                    } finally {
                      setUploadingShared(false);
                    }
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <CloudUpload className="w-4 h-4" />
                  {uploadingShared ? 'Uploading...' : 'Upload to All Report'}
                </button>
              </div>
            )}
          </section>
          </>
          )}
        </div>
      )}

      {subTab === 'ms' && (
        <MeasurementEditor
          report={report}
          savedStyles={savedStyles}
          disabled={locked}
          onUpdateMs={(updater: (ms: MeasurementSheet) => MeasurementSheet) => {
            onChange({
              ...report,
              ms: updater(report.ms),
              upd: Date.now(),
            });
          }}
          onSaveStyleNow={onSaveStyleNow}
          onApplySavedStyle={onApplySavedStyle}
          onOutToDefects={(outCount) => {
            quickPickDefect('Measurement out', 'Major');
            notify(`Measurement out defect added (${outCount} reading${outCount > 1 ? 's' : ''} out of tolerance)`);
          }}
          onOpenSignature={(key, label) => setSigTarget({ key, label })}
          notify={notify}
        />
      )}

      {subTab === 'ct' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Carton-wise Inspection
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {report.cartons.length} cartons · Pass{' '}
                {report.cartons.filter((x) => x.res === 'Pass').length} · Fail{' '}
                {report.cartons.filter((x) => x.res === 'Fail').length}
              </span>
            </div>
            <button
              type="button"
              disabled={locked}
              onClick={() =>
                onChange({
                  ...report,
                  cartons: [
                    ...report.cartons,
                    { no: '', pcs: '', c: '', ma: '', mi: '', res: '', rem: '' },
                  ],
                  upd: Date.now(),
                })
              }
              className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Carton
            </button>
          </section>

          {report.cartons.map((x, idx) => (
            <section
              key={idx}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3"
            >
              <div className="flex gap-2">
                <input
                  disabled={locked}
                  value={x.no}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange({
                      ...report,
                      cartons: report.cartons.map((cItem, ci) =>
                        ci === idx ? { ...cItem, no: val } : cItem
                      ),
                      upd: Date.now(),
                    });
                  }}
                  placeholder={`Carton #${idx + 1}`}
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold"
                />
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => setScanMode({ multi: false, cartonIdx: idx })}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <ScanLine className="w-4 h-4" /> Scan
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={x.pcs}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange({
                      ...report,
                      cartons: report.cartons.map((cItem, ci) =>
                        ci === idx ? { ...cItem, pcs: val } : cItem
                      ),
                      upd: Date.now(),
                    });
                  }}
                  placeholder="Pcs checked"
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
                />
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={x.c}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange({
                      ...report,
                      cartons: report.cartons.map((cItem, ci) =>
                        ci === idx ? { ...cItem, c: val } : cItem
                      ),
                      upd: Date.now(),
                    });
                  }}
                  placeholder="Critical"
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
                />
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={x.ma}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange({
                      ...report,
                      cartons: report.cartons.map((cItem, ci) =>
                        ci === idx ? { ...cItem, ma: val } : cItem
                      ),
                      upd: Date.now(),
                    });
                  }}
                  placeholder="Major"
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
                />
                <input
                  disabled={locked}
                  inputMode="numeric"
                  value={x.mi}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChange({
                      ...report,
                      cartons: report.cartons.map((cItem, ci) =>
                        ci === idx ? { ...cItem, mi: val } : cItem
                      ),
                      upd: Date.now(),
                    });
                  }}
                  placeholder="Minor"
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
                />
              </div>
              <input
                disabled={locked}
                value={x.rem}
                onChange={(e) => {
                  const val = e.target.value;
                  onChange({
                    ...report,
                    cartons: report.cartons.map((cItem, ci) =>
                      ci === idx ? { ...cItem, rem: val } : cItem
                    ),
                    upd: Date.now(),
                  });
                }}
                placeholder="Remark"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1.5 flex-1">
                  {(['Pass', 'Fail', 'Hold'] as ResultStatus[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        onChange({
                          ...report,
                          cartons: report.cartons.map((cItem, ci) =>
                            ci === idx ? { ...cItem, res: cItem.res === v ? '' : v } : cItem
                          ),
                          upd: Date.now(),
                        })
                      }
                      className={`flex-1 min-h-[36px] rounded-xl text-xs font-bold border ${
                        x.res === v
                          ? v === 'Pass'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : v === 'Fail'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-amber-500 text-white border-amber-500'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() =>
                    onChange({
                      ...report,
                      cartons: report.cartons.filter((_, ci) => ci !== idx),
                      upd: Date.now(),
                    })
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 text-xs font-bold"
                >
                  Delete
                </button>
              </div>
            </section>
          ))}
        </div>
      )}

      {subTab === 'bc' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Barcode Scanner
              </h2>
              <span className="text-xs text-slate-500">{report.barcodes.length} scanned</span>
            </div>
            <button
              type="button"
              disabled={locked}
              onClick={() => setScanMode({ multi: true })}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-2"
            >
              <ScanLine className="w-4 h-4" /> Scan Barcodes
            </button>
            <div className="flex gap-2">
              <input
                disabled={locked}
                value={manualBarcode}
                onChange={(e) => setManualBarcode(e.target.value)}
                placeholder="Or type a barcode"
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num"
              />
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  const val = manualBarcode.trim();
                  if (!val) return;
                  if (report.barcodes.some((b) => b.code === val)) {
                    notify('Already scanned');
                    return;
                  }
                  onChange({
                    ...report,
                    barcodes: [
                      ...report.barcodes,
                      { code: val, src: 'Manual', note: '', time: nowTimeStr() },
                    ],
                    upd: Date.now(),
                  });
                  setManualBarcode('');
                }}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Add
              </button>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Scanned List</h2>
            {report.barcodes.length === 0 ? (
              <p className="text-xs text-slate-400">
                No barcodes yet. Nothing prints if the list is empty.
              </p>
            ) : (
              report.barcodes.map((b, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold font-mono-num text-slate-900 dark:text-white">
                      {idx + 1}. {b.code}{' '}
                      <span className="font-sans font-normal text-slate-400">
                        {b.src} {b.time}
                      </span>
                    </div>
                    <input
                      disabled={locked}
                      value={b.note}
                      onChange={(e) => {
                        const val = e.target.value;
                        onChange({
                          ...report,
                          barcodes: report.barcodes.map((item, bi) =>
                            bi === idx ? { ...item, note: val } : item
                          ),
                          upd: Date.now(),
                        });
                      }}
                      placeholder="Note"
                      className="w-full mt-1.5 min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() =>
                      onChange({
                        ...report,
                        barcodes: report.barcodes.filter((_, bi) => bi !== idx),
                        upd: Date.now(),
                      })
                    }
                    className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* Modals */}
      {sigTarget && (
        <SignatureModal
          label={sigTarget.label}
          onClose={() => setSigTarget(null)}
          onSave={(dataUrl) => {
            onChange({
              ...report,
              sig: { ...report.sig, [sigTarget.key]: dataUrl },
              upd: Date.now(),
            });
            setSigTarget(null);
          }}
        />
      )}

      {camTargetIdx !== null && (
        <CameraModal
          shouldStamp={settings.stamp}
          userName={userName}
          onClose={() => setCamTargetIdx(null)}
          onCapture={(dataUrl) => {
            const nextPhotos = [...report.photos];
            if (camTargetIdx >= 0 && nextPhotos[camTargetIdx]) {
              nextPhotos[camTargetIdx] = { ...nextPhotos[camTargetIdx], src: dataUrl };
            } else {
              nextPhotos.push({ src: dataUrl, cap: '', def: '', sev: '' });
            }
            onChange({ ...report, photos: nextPhotos, upd: Date.now() });
            setCamTargetIdx(null);
          }}
        />
      )}

      {scanMode && (
        <BarcodeScannerModal
          multi={scanMode.multi}
          beepEnabled={settings.beep}
          onClose={() => setScanMode(null)}
          onScan={(code) => {
            if (!scanMode.multi && scanMode.cartonIdx !== undefined) {
              const ci = scanMode.cartonIdx;
              onChange({
                ...report,
                cartons: report.cartons.map((cItem, idx) =>
                  idx === ci ? { ...cItem, no: code } : cItem
                ),
                upd: Date.now(),
              });
              return true;
            }
            if (report.barcodes.some((b) => b.code === code)) return false;
            onChange({
              ...report,
              barcodes: [
                ...report.barcodes,
                { code, src: 'Scan', note: '', time: nowTimeStr() },
              ],
              upd: Date.now(),
            });
            return true;
          }}
        />
      )}

      {annotateIdx !== null && report.photos[annotateIdx]?.src && (
        <AnnotateModal
          src={report.photos[annotateIdx].src}
          onClose={() => setAnnotateIdx(null)}
          onSave={(newSrc) => {
            onChange({
              ...report,
              photos: report.photos.map((p, i) =>
                i === annotateIdx ? { ...p, src: newSrc } : p
              ),
              upd: Date.now(),
            });
            setAnnotateIdx(null);
          }}
        />
      )}

      {lightboxIdx !== null && report.photos[lightboxIdx]?.src && (
        <LightboxModal
          src={report.photos[lightboxIdx].src}
          caption={report.photos[lightboxIdx].cap}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </div>
  );
};
