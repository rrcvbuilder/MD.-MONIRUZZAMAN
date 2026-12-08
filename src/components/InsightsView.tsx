import React, { useMemo } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  Ruler,
  ShieldAlert,
} from 'lucide-react';
import { AppSettings, InspectionReport } from '../types';
import { calc, iso, msCount } from '../utils/aql';
import { exportReportsCsv } from '../utils/pdf';

interface InsightsViewProps {
  reports: InspectionReport[];
  settings: AppSettings;
  t: (k: string) => string;
  notify: (msg: string) => void;
}

const BUYER_COLORS = [
  'from-indigo-500 to-violet-500',
  'from-emerald-500 to-teal-500',
  'from-amber-500 to-orange-500',
  'from-pink-500 to-rose-500',
  'from-sky-500 to-cyan-500',
  'from-fuchsia-500 to-purple-500',
];

const DEFECT_COLORS = [
  'bg-gradient-to-r from-rose-500 to-pink-500',
  'bg-gradient-to-r from-orange-500 to-amber-500',
  'bg-gradient-to-r from-violet-500 to-purple-500',
  'bg-gradient-to-r from-sky-500 to-indigo-500',
  'bg-gradient-to-r from-teal-500 to-emerald-500',
  'bg-gradient-to-r from-fuchsia-500 to-pink-500',
];

export const InsightsView: React.FC<InsightsViewProps> = ({
  reports,
  settings,
  t,
  notify,
}) => {
  const analytics = useMemo(() => {
    const n = reports.length;
    const pass = reports.filter((x) => x.result === 'Pass').length;
    const fail = reports.filter((x) => x.result === 'Fail').length;
    const hold = reports.filter((x) => x.result === 'Hold').length;
    const graded = pass + fail + hold;
    const passRate = graded ? Math.round((pass * 100) / graded) : 0;

    let totalDef = 0;
    let totalCrit = 0;
    let msChecks = 0;
    let msOut = 0;

    const defectMap: Record<string, number> = {};
    const buyerMap: Record<string, { total: number; pass: number }> = {};

    reports.forEach((r) => {
      const c = calc(r, settings.holdLimit);
      totalDef += c.found;
      totalCrit += c.c;
      (r.defects || []).forEach((d) => {
        const name = (d.d || '').trim();
        const cnt = (+d.c || 0) + (+d.ma || 0) + (+d.mi || 0);
        if (name && cnt > 0) defectMap[name] = (defectMap[name] || 0) + cnt;
      });
      if (r.buyer) {
        const b = r.buyer.trim();
        if (!buyerMap[b]) buyerMap[b] = { total: 0, pass: 0 };
        buyerMap[b].total++;
        if (r.result === 'Pass') buyerMap[b].pass++;
      }
      const mc = msCount(r.ms);
      msChecks += mc.n;
      msOut += mc.out;
    });

    const msPassRate = msChecks
      ? Math.round(((msChecks - msOut) * 100) / msChecks)
      : 100;

    // 7-day breakdown
    const days: {
      date: string;
      label: string;
      pass: number;
      fail: number;
      hold: number;
      total: number;
    }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const ds = iso(d);
      const dayReps = reports.filter((x) => x.date === ds);
      days.push({
        date: ds,
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        pass: dayReps.filter((x) => x.result === 'Pass').length,
        fail: dayReps.filter((x) => x.result === 'Fail').length,
        hold: dayReps.filter((x) => x.result === 'Hold').length,
        total: dayReps.length,
      });
    }
    const maxDay = Math.max(1, ...days.map((d) => d.total));

    const topDefects = Object.entries(defectMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const maxDef = Math.max(1, topDefects[0]?.[1] || 1);

    const topBuyers = Object.entries(buyerMap)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 6);

    return {
      n,
      pass,
      fail,
      hold,
      graded,
      passRate,
      totalDef,
      totalCrit,
      msChecks,
      msOut,
      msPassRate,
      days,
      maxDay,
      topDefects,
      maxDef,
      topBuyers,
    };
  }, [reports, settings.holdLimit]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 text-white flex items-center justify-center shadow-sm">
              <BarChart3 className="w-4 h-4" />
            </span>
            {t('Insights')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live quality performance, defect heat & tolerance telemetry
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!reports.length) return notify('No reports to export');
            exportReportsCsv(reports, settings.holdLimit);
            notify('CSV exported');
          }}
          className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
        >
          <FileSpreadsheet className="w-4 h-4" /> {t('Export CSV')}
        </button>
      </div>

      {/* Colorful KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl p-4 bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20">
          <div className="flex items-center justify-between opacity-90 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider">{t('Pass rate')}</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold tabular-nums">
            {analytics.graded ? `${analytics.passRate}%` : '—'}
          </div>
          <div className="text-[11px] opacity-85 mt-1 tabular-nums">
            {analytics.pass} Pass · {analytics.fail} Fail · {analytics.hold} Hold
          </div>
        </div>

        <div className="rounded-2xl p-4 bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-md shadow-indigo-600/20">
          <div className="flex items-center justify-between opacity-90 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider">{t('Total')} Reports</span>
            <Activity className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold tabular-nums">{analytics.n}</div>
          <div className="text-[11px] opacity-85 mt-1 tabular-nums">
            {reports.filter((r) => r.final).length} finalized · {reports.length - reports.filter((r) => r.final).length} open
          </div>
        </div>

        <div className="rounded-2xl p-4 bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-md shadow-rose-600/20">
          <div className="flex items-center justify-between opacity-90 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider">Total Defects</span>
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold tabular-nums">{analytics.totalDef}</div>
          <div className="text-[11px] opacity-85 mt-1 tabular-nums">
            {analytics.totalCrit} critical ·{' '}
            {analytics.n ? (analytics.totalDef / analytics.n).toFixed(1) : '0'} avg/report
          </div>
        </div>

        <div className="rounded-2xl p-4 bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-md shadow-violet-600/20">
          <div className="flex items-center justify-between opacity-90 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider">Spec Accuracy</span>
            <Ruler className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold tabular-nums">
            {analytics.msChecks ? `${analytics.msPassRate}%` : '—'}
          </div>
          <div className="text-[11px] opacity-85 mt-1 tabular-nums">
            {analytics.msOut} out of {analytics.msChecks} readings
          </div>
        </div>
      </div>

      {/* Colorful Last 7 Days Stacked Chart */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 tactile-card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {t('Last 7 days chart')} (Pass / Hold / Fail)
          </h2>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <i className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" /> Pass
            </span>
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
              <i className="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block" /> Hold
            </span>
            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
              <i className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" /> Fail
            </span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 items-end h-36 pt-4">
          {analytics.days.map((d) => {
            const pH = (d.pass / analytics.maxDay) * 100;
            const hH = (d.hold / analytics.maxDay) * 100;
            const fH = (d.fail / analytics.maxDay) * 100;
            return (
              <div key={d.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <span className="text-[11px] font-bold font-mono-num text-slate-500">
                  {d.total || ''}
                </span>
                <div className="w-full max-w-[36px] h-24 rounded-xl bg-slate-100 dark:bg-slate-800/80 overflow-hidden flex flex-col justify-end p-0.5 gap-0.5">
                  {d.fail > 0 && (
                    <div
                      style={{ height: `${Math.max(8, fH)}%` }}
                      className="w-full rounded-md bg-gradient-to-t from-rose-600 to-pink-500 transition-all"
                    />
                  )}
                  {d.hold > 0 && (
                    <div
                      style={{ height: `${Math.max(8, hH)}%` }}
                      className="w-full rounded-md bg-gradient-to-t from-amber-500 to-yellow-400 transition-all"
                    />
                  )}
                  {d.pass > 0 && (
                    <div
                      style={{ height: `${Math.max(8, pH)}%` }}
                      className="w-full rounded-md bg-gradient-to-t from-emerald-600 to-teal-400 transition-all"
                    />
                  )}
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Top Defects */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 tactile-card">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            {t('Top defects')}
          </h2>
          {analytics.topDefects.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No defect records yet.</p>
          ) : (
            <div className="space-y-3">
              {analytics.topDefects.map(([name, cnt], idx) => (
                <div key={name} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-slate-800 dark:text-slate-200 truncate">{name}</span>
                    <span className="font-mono-num text-slate-600 dark:text-slate-400">{cnt}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${Math.round((cnt * 100) / analytics.maxDef)}%` }}
                      className={`h-full rounded-full ${DEFECT_COLORS[idx % DEFECT_COLORS.length]}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* By Buyer */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 tactile-card">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <Award className="w-4 h-4 text-indigo-500" />
            {t('By buyer')}
          </h2>
          {analytics.topBuyers.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No buyer data yet.</p>
          ) : (
            <div className="space-y-3">
              {analytics.topBuyers.map(([buyer, info], idx) => {
                const rate = Math.round((info.pass * 100) / Math.max(1, info.total));
                return (
                  <div key={buyer} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-800 dark:text-slate-200 truncate">{buyer}</span>
                      <span className="font-mono-num text-slate-600 dark:text-slate-400">
                        {info.pass}/{info.total} ({rate}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${rate}%` }}
                        className={`h-full rounded-full bg-gradient-to-r ${
                          BUYER_COLORS[idx % BUYER_COLORS.length]
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
