import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileText,
  Printer,
  Search,
  Share2,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { AppSettings, SharedReportRecord } from '../types';
import { calc, fd } from '../utils/aql';

interface AllReportsViewProps {
  sharedReports: SharedReportRecord[];
  currentUserId: string;
  isAdmin: boolean;
  settings: AppSettings;
  onOpenInspection: (record: SharedReportRecord) => void;
  onOpenProduction: (record: SharedReportRecord) => void;
  onPrintShared: (record: SharedReportRecord) => void;
  onPdfShared: (record: SharedReportRecord) => void;
  onDeleteShared: (id: string) => void;
}

export const AllReportsView: React.FC<AllReportsViewProps> = ({
  sharedReports,
  currentUserId,
  isAdmin,
  settings,
  onOpenInspection,
  onOpenProduction,
  onPrintShared,
  onPdfShared,
  onDeleteShared,
}) => {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'Inline' | 'Pre Final' | 'Final' | 'Production'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sharedReports.filter((r) => {
      if (filterType === 'Production' && r.kind !== 'production') return false;
      if (
        filterType !== 'all' &&
        filterType !== 'Production' &&
        (r.kind !== 'inspection' || r.reportType.toLowerCase() !== filterType.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return [r.no, r.buyer, r.order, r.style, r.uploaderName, r.reportType, r.result]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [sharedReports, filterType, search]);

  const countByType = (t: string) => {
    if (t === 'all') return sharedReports.length;
    if (t === 'Production') return sharedReports.filter((r) => r.kind === 'production').length;
    return sharedReports.filter(
      (r) => r.kind === 'inspection' && r.reportType.toLowerCase() === t.toLowerCase()
    ).length;
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-gradient-to-r from-indigo-600 via-sky-600 to-teal-500 p-5 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight flex items-center gap-2">
              <UserCheck className="w-5 h-5" /> All Report — Team Shared Hub
            </h1>
            <p className="text-xs text-white/90 mt-1">
              Live shared Inspection &amp; Production reports uploaded by all QC team members.
            </p>
          </div>
          <div className="px-3.5 py-2 rounded-2xl bg-white/15 backdrop-blur-xs text-xs font-extrabold">
            {sharedReports.length} Shared Reports
          </div>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 tactile-card space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by buyer, style, order, report no, or inspector name..."
            className="w-full min-h-[42px] pl-10 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['all', 'Inline', 'Pre Final', 'Final', 'Production'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition ${
                filterType === t
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              {t === 'all' ? 'All' : t} ({countByType(t)})
            </button>
          ))}
        </div>
      </div>

      {/* Feed List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500">
          No shared reports found. Use &ldquo;Upload to All Report&rdquo; inside any Inspection or Production report to publish it to the team.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((item) => {
            const canDelete = isAdmin || item.uploaderId === currentUserId;
            const inspCalc =
              item.kind === 'inspection'
                ? calc(item.payload as any, settings.holdLimit)
                : null;
            return (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 tactile-card"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${
                          item.kind === 'production'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                            : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                        }`}
                      >
                        {item.reportType || (item.kind === 'production' ? 'Production' : 'Inspection')}
                      </span>
                      <span className="text-xs font-mono-num font-bold text-slate-500">
                        {item.no || '—'}
                      </span>
                      {item.result && (
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 ${
                            item.result === 'Pass'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : item.result === 'Fail'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                          }`}
                        >
                          {item.result === 'Pass' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : item.result === 'Fail' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {item.result}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {item.buyer || 'Unnamed Buyer'}
                      {item.style ? ` · Style ${item.style}` : ''}
                      {item.order ? ` · Ord ${item.order}` : ''}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Uploaded by <b className="text-slate-700 dark:text-slate-200">{item.uploaderName}</b> · Date {fd(item.date) || '—'}
                      {inspCalc ? ` · Sample ${inspCalc.sample} · Cr ${inspCalc.c} / Ma ${inspCalc.ma} / Mi ${inspCalc.mi}` : ''}
                    </p>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onDeleteShared(item.id)}
                      title="Remove from All Report"
                      className="w-9 h-9 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 flex items-center justify-center shrink-0 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      item.kind === 'production'
                        ? onOpenProduction(item)
                        : onOpenInspection(item)
                    }
                    className="min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" /> View Full Report
                  </button>
                  <button
                    type="button"
                    onClick={() => onPrintShared(item)}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print
                  </button>
                  <button
                    type="button"
                    onClick={() => onPdfShared(item)}
                    className="min-h-[38px] px-3 rounded-xl border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Save / Share
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
