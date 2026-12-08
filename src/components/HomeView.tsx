import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Copy,
  FilePlus2,
  Filter,
  Lock,
  MoreVertical,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { AppSettings, FilterState, InspectionReport } from '../types';
import { calc, fd, iso } from '../utils/aql';

interface HomeViewProps {
  reports: InspectionReport[];
  settings: AppSettings;
  userName: string;
  cloudUid?: string | null;
  lang: 'en' | 'bn';
  t: (k: string) => string;
  onNewReport: () => void;
  onOpenReport: (r: InspectionReport) => void;
  onDuplicate: (r: InspectionReport) => void;
  onReinspect: (r: InspectionReport) => void;
  onDelete: (r: InspectionReport) => void;
  onGoBackup: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  reports,
  settings,
  userName,
  cloudUid,
  t,
  onNewReport,
  onOpenReport,
  onDuplicate,
  onReinspect,
  onDelete,
  onGoBackup,
}) => {
  const [query, setQuery] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [menuReport, setMenuReport] = useState<InspectionReport | null>(null);
  const [filter, setFilter] = useState<FilterState>({
    date: 'all',
    from: '',
    to: '',
    result: '',
    type: '',
    buyer: '',
    by: '',
    sort: 'new',
  });

  const stats = useMemo(() => {
    const pass = reports.filter((x) => x.result === 'Pass').length;
    const fail = reports.filter((x) => x.result === 'Fail').length;
    const hold = reports.filter((x) => x.result === 'Hold').length;
    const total = reports.length;
    const graded = pass + fail + hold;
    const rate = graded ? Math.round((pass * 100) / graded) : 0;
    return { pass, fail, hold, total, graded, rate };
  }, [reports]);

  const buyers = useMemo(
    () => [...new Set(reports.map((r) => r.buyer).filter(Boolean))],
    [reports]
  );
  const inspectors = useMemo(
    () => [...new Set(reports.map((r) => r.by).filter(Boolean))],
    [reports]
  );

  const filtered = useMemo(() => {
    const td = iso(new Date());
    const d7 = iso(new Date(Date.now() - 6 * 86400000));
    const d30 = iso(new Date(Date.now() - 29 * 86400000));
    const q = query.trim().toLowerCase();

    const list = reports.filter((r) => {
      if (filter.date === 'today' && r.date !== td) return false;
      if (filter.date === '7' && r.date < d7) return false;
      if (filter.date === '30' && r.date < d30) return false;
      if (filter.date === 'custom') {
        if (filter.from && r.date < filter.from) return false;
        if (filter.to && r.date > filter.to) return false;
      }
      if (filter.result === 'Pending' && r.result) return false;
      if (filter.result && filter.result !== 'Pending' && r.result !== filter.result) return false;
      if (filter.type && r.type !== filter.type) return false;
      if (filter.buyer && r.buyer !== filter.buyer) return false;
      if (filter.by && r.by !== filter.by) return false;
      if (q) {
        const hay = [r.no, r.buyer, r.order, r.style, r.item, r.by, r.type, r.typeOther, r.date]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (filter.sort === 'old') list.sort((a, b) => a.upd - b.upd);
    else if (filter.sort === 'def') {
      list.sort(
        (a, b) => calc(b, settings.holdLimit).found - calc(a, settings.holdLimit).found
      );
    } else {
      list.sort((a, b) => b.upd - a.upd);
    }
    return list;
  }, [reports, query, filter, settings.holdLimit]);

  const activeFilterCount =
    (filter.date !== 'all' ? 1 : 0) +
    (filter.result ? 1 : 0) +
    (filter.type ? 1 : 0) +
    (filter.buyer ? 1 : 0) +
    (filter.by ? 1 : 0) +
    (filter.sort !== 'new' ? 1 : 0);

  const showBackupBanner =
    settings.remind &&
    reports.length >= 5 &&
    (!settings.lastBackup || Date.now() - settings.lastBackup > 7 * 86400000);

  // SVG Donut ring calculation
  const R = 36;
  const C = 2 * Math.PI * R;
  const g = Math.max(stats.graded, 1);
  const segs = [
    { val: stats.pass, color: '#10b981' },
    { val: stats.fail, color: '#ef4444' },
    { val: stats.hold, color: '#f59e0b' },
  ];
  let accLen = 0;

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('Reports')}
          </h1>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
            {userName} · {stats.total} report{stats.total === 1 ? '' : 's'}
            {cloudUid && (
              <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold">
                · <Cloud className="w-3.5 h-3.5" /> Cloud Synced
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onNewReport}
          className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-sm inline-flex items-center gap-2 shadow-sm hover:opacity-90 active:scale-[0.99] transition"
        >
          <FilePlus2 className="w-4 h-4" />
          {t('New inspection')}
        </button>
      </div>

      {/* Backup Warning */}
      {showBackupBanner && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 p-3.5 flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
            Save a JSON backup copy of your {reports.length} inspection reports.
          </p>
          <button
            type="button"
            onClick={onGoBackup}
            className="min-h-[36px] px-3 rounded-lg bg-amber-600 text-white text-xs font-bold shrink-0"
          >
            {t('Backup')}
          </button>
        </div>
      )}

      {/* Donut Summary Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-4 flex-1">
            <svg viewBox="0 0 92 92" className="w-20 h-20 shrink-0">
              <circle
                cx="46"
                cy="46"
                r={R}
                fill="none"
                strokeWidth="10"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              {stats.graded > 0 &&
                segs.map((s, idx) => {
                  if (!s.val) return null;
                  const len = (s.val / g) * C;
                  const offset = -accLen;
                  accLen += len;
                  return (
                    <circle
                      key={idx}
                      cx="46"
                      cy="46"
                      r={R}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${len} ${C}`}
                      strokeDashoffset={offset}
                      transform="rotate(-90 46 46)"
                    />
                  );
                })}
              <text
                x="46"
                y="45"
                textAnchor="middle"
                className="fill-slate-900 dark:fill-white font-extrabold text-base tabular-nums"
              >
                {stats.graded ? `${stats.rate}%` : '—'}
              </text>
              <text
                x="46"
                y="59"
                textAnchor="middle"
                className="fill-slate-400 text-[9px] font-semibold uppercase"
              >
                {t('Pass rate')}
              </text>
            </svg>

            <div className="grid grid-cols-3 gap-2 flex-1">
              <button
                type="button"
                onClick={() =>
                  setFilter((f) => ({ ...f, result: f.result === 'Pass' ? '' : 'Pass' }))
                }
                className={`rounded-xl p-2.5 text-left border transition ${
                  filter.result === 'Pass'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-transparent hover:border-slate-200 dark:hover:border-slate-700'
                }`}
              >
                <span className="block text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {t('Pass')}
                </span>
                <span className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats.pass}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setFilter((f) => ({ ...f, result: f.result === 'Fail' ? '' : 'Fail' }))
                }
                className={`rounded-xl p-2.5 text-left border transition ${
                  filter.result === 'Fail'
                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-400'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-transparent hover:border-slate-200 dark:hover:border-slate-700'
                }`}
              >
                <span className="block text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  {t('Fail')}
                </span>
                <span className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats.fail}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setFilter((f) => ({ ...f, result: f.result === 'Hold' ? '' : 'Hold' }))
                }
                className={`rounded-xl p-2.5 text-left border transition ${
                  filter.result === 'Hold'
                    ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-400'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-transparent hover:border-slate-200 dark:hover:border-slate-700'
                }`}
              >
                <span className="block text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  {t('Hold')}
                </span>
                <span className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats.hold}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filter Strip */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`${t('Search')} buyer, style, order, report no...`}
            className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
          />
        </div>
        <button
          type="button"
          onClick={() => setFilterOpen(true)}
          className={`min-h-[44px] px-4 rounded-xl border font-semibold text-sm inline-flex items-center gap-2 transition ${
            activeFilterCount
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          {t('Filter')}
          {activeFilterCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-xs tabular-nums">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Reports List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center tactile-card">
          <CheckCircle2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {reports.length ? 'No matching reports found.' : 'No inspection reports yet.'}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {reports.length
              ? 'Try clearing your search or filters.'
              : 'Tap "New inspection" to start your first report.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden tactile-card">
          {filtered.map((r) => {
            const c = calc(r, settings.holdLimit);
            const resColor =
              r.result === 'Pass'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : r.result === 'Fail'
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                  : r.result === 'Hold'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700';

            return (
              <div
                key={r.id}
                onClick={() => onOpenReport(r)}
                className="p-3.5 sm:p-4 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {r.buyer || 'No buyer'}
                      {r.style ? ` — ${r.style}` : ''}
                    </span>
                    {r.final && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                        <Lock className="w-2.5 h-2.5" /> FINAL
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 tabular-nums">
                    {r.no && <span className="font-mono-num">{r.no}</span>}
                    {r.order && <span>Ord: {r.order}</span>}
                    <span>{fd(r.date)}</span>
                    {r.type || r.typeOther ? <span>{r.type || r.typeOther}</span> : null}
                    {r.by && <span>by {r.by}</span>}
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      C:{c.c} Ma:{c.ma} Mi:{c.mi}
                    </span>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 ${resColor}`}
                >
                  {r.result || t('Pending')}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuReport(r);
                  }}
                  aria-label="Report actions"
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Add Button (Mobile) */}
      <button
        type="button"
        onClick={onNewReport}
        aria-label={t('New inspection')}
        className="sm:hidden fixed right-5 bottom-24 z-30 w-14 h-14 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xl flex items-center justify-center active:scale-95 transition"
      >
        <FilePlus2 className="w-6 h-6" />
      </button>

      {/* Report Action Sheet */}
      {menuReport && (
        <div
          onClick={() => setMenuReport(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm p-4 space-y-2 tactile-card"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                  {menuReport.buyer || 'Report'} {menuReport.style ? `(${menuReport.style})` : ''}
                </p>
                <p className="text-xs text-slate-400">{menuReport.no || fd(menuReport.date)}</p>
              </div>
              <button
                type="button"
                onClick={() => setMenuReport(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                const r = menuReport;
                setMenuReport(null);
                onDuplicate(r);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Copy className="w-4 h-4 text-indigo-500" /> {t('Duplicate')}
            </button>
            <button
              type="button"
              onClick={() => {
                const r = menuReport;
                setMenuReport(null);
                onReinspect(r);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-4 h-4 text-amber-500" /> {t('Re-inspect')}
            </button>
            <button
              type="button"
              onClick={() => {
                const r = menuReport;
                setMenuReport(null);
                onDelete(r);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-4 h-4" /> {t('Delete')}
            </button>
          </div>
        </div>
      )}

      {/* Filter Modal */}
      {filterOpen && (
        <div
          onClick={() => setFilterOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md p-5 max-h-[85vh] overflow-y-auto space-y-4 tactile-card"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Filter className="w-4 h-4" /> {t('Filter')} Reports
              </h3>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">{t('Date')}</label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['all', t('All')],
                  ['today', t('Today')],
                  ['7', t('Last 7 days')],
                  ['30', t('Last 30 days')],
                  ['custom', 'Custom'],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, date: v as FilterState['date'] }))}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border ${
                      filter.date === v
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {filter.date === 'custom' && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <input
                    type="date"
                    value={filter.from}
                    onChange={(e) => setFilter((f) => ({ ...f, from: e.target.value }))}
                    className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="date"
                    value={filter.to}
                    onChange={(e) => setFilter((f) => ({ ...f, to: e.target.value }))}
                    className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">{t('Result')}</label>
              <div className="flex flex-wrap gap-1.5">
                {['', 'Pass', 'Fail', 'Hold', 'Pending'].map((v) => (
                  <button
                    key={v || 'all'}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, result: v as FilterState['result'] }))}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border ${
                      filter.result === v
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {v ? t(v) : t('All')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">{t('Type')}</label>
              <div className="flex flex-wrap gap-1.5">
                {['', 'Inline', 'Pre Final', 'Final'].map((v) => (
                  <button
                    key={v || 'all'}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, type: v }))}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border ${
                      filter.type === v
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {v || t('All')}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Buyer</label>
                <select
                  value={filter.buyer}
                  onChange={(e) => setFilter((f) => ({ ...f, buyer: e.target.value }))}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="">All buyers</option>
                  {buyers.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Inspector</label>
                <select
                  value={filter.by}
                  onChange={(e) => setFilter((f) => ({ ...f, by: e.target.value }))}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="">All inspectors</option>
                  {inspectors.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">{t('Sort')}</label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['new', t('Newest')],
                  ['old', t('Oldest')],
                  ['def', t('Most defects')],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, sort: v as FilterState['sort'] }))}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border ${
                      filter.sort === v
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setFilter({
                    date: 'all',
                    from: '',
                    to: '',
                    result: '',
                    type: '',
                    buyer: '',
                    by: '',
                    sort: 'new',
                  });
                  setFilterOpen(false);
                }}
                className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-sm text-slate-700 dark:text-slate-200"
              >
                {t('Reset')}
              </button>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm"
              >
                {t('Apply')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
