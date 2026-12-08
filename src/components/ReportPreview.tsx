import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CloudUpload,
  Copy,
  Download,
  Edit3,
  FileCode2,
  FileJson,
  MoreVertical,
  Printer,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { AppSettings, InspectionReport } from '../types';
import {
  dl,
  fitPage,
  fname,
  paper,
  pdfBlob,
  shareFile,
  summaryText,
} from '../utils/pdf';

interface ReportPreviewProps {
  report: InspectionReport;
  settings: AppSettings;
  t: (k: string) => string;
  onEdit: () => void;
  onDuplicate: (r: InspectionReport) => void;
  onReinspect: (r: InspectionReport) => void;
  onDelete: (r: InspectionReport) => void;
  onUploadShared?: (r: InspectionReport) => Promise<void>;
  notify: (msg: string) => void;
}

export const ReportPreview: React.FC<ReportPreviewProps> = ({
  report,
  settings,
  t,
  onEdit,
  onDuplicate,
  onReinspect,
  onDelete,
  onUploadShared,
  notify,
}) => {
  const pvRef = useRef<HTMLDivElement>(null);
  const ppwRef = useRef<HTMLDivElement>(null);
  const [busyPdf, setBusyPdf] = useState(false);
  const [uploadingShared, setUploadingShared] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const html = useMemo(() => paper(report, settings), [report, settings]);

  useEffect(() => {
    const pv = pvRef.current;
    const ppw = ppwRef.current;
    if (!pv || !ppw) return;

    const fit = () => {
      if (!pvRef.current || !ppwRef.current) return;
      const s = pvRef.current.clientWidth / 794;
      ppwRef.current.style.transform = `scale(${s})`;
      pvRef.current.style.height = ppwRef.current.offsetHeight * s + 'px';
    };

    fitPage(ppw);
    fit();
    const timer = setTimeout(() => {
      fitPage(ppwRef.current);
      fit();
    }, 260);
    const ro = new ResizeObserver(fit);
    ro.observe(ppw);
    window.addEventListener('resize', fit);

    return () => {
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [html]);

  const handleSavePdf = async () => {
    setBusyPdf(true);
    try {
      const b = await pdfBlob(report, settings);
      dl(b, fname(report, 'pdf'));
      notify('PDF saved');
    } catch {
      notify('PDF failed here. Try Print -> Save as PDF.');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleSharePdf = async () => {
    setBusyPdf(true);
    try {
      const b = await pdfBlob(report, settings);
      const res = await shareFile(
        new File([b], fname(report, 'pdf'), { type: 'application/pdf' }),
        'Inspection ' + (report.no || '')
      );
      if (res === 'downloaded') notify('Sharing not supported here — PDF downloaded');
    } catch {
      notify('PDF share failed');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleExportHtml = () => {
    const docHtml = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${report.no || 'Inspection Report'}</title><style>body{margin:0;padding:16px;background:#f8fafc;display:flex;justify-content:center}@media print{body{padding:0;background:#fff}.pgl{page:land}@page land{size:A4 landscape;margin:0}}</style></head><body>${html}</body></html>`;
    dl(new Blob([docHtml], { type: 'text/html' }), fname(report, 'html'));
    setMoreOpen(false);
    notify('HTML report downloaded');
  };

  const handleExportJson = () => {
    const payload = {
      app: 'mmk-inspection',
      v: 3,
      reports: [report],
      lib: settings.lib,
      lists: settings.lists,
    };
    dl(
      new Blob([JSON.stringify(payload)], { type: 'application/json' }),
      fname(report, 'json')
    );
    setMoreOpen(false);
    notify('JSON exported');
  };

  const handleShareSummary = async () => {
    const text = summaryText(report, settings.holdLimit);
    setMoreOpen(false);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Inspection ' + (report.no || ''), text });
        return;
      } catch (e: any) {
        if (e?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      notify('Summary copied to clipboard');
    } catch {
      notify('Copy unavailable');
    }
  };

  return (
    <div className="space-y-4">
      {/* Action Strip */}
      <div className="no-print flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onEdit}
          className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Edit3 className="w-4 h-4" /> {t('Edit')}
        </button>
        <button
          type="button"
          disabled={busyPdf}
          onClick={handleSharePdf}
          className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <Share2 className="w-4 h-4" /> {busyPdf ? 'Generating...' : t('Share PDF')}
        </button>
        <button
          type="button"
          disabled={busyPdf}
          onClick={handleSavePdf}
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <Download className="w-4 h-4" /> {t('Save PDF')}
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Printer className="w-4 h-4" /> {t('Print')}
        </button>
        {onUploadShared && (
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
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <CloudUpload className="w-4 h-4" /> {uploadingShared ? 'Uploading...' : t('Upload Report')}
          </button>
        )}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <MoreVertical className="w-4 h-4" /> {t('More')}
        </button>
      </div>

      {/* Scaled Paper Preview */}
      <div
        id="pv"
        ref={pvRef}
        className="w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white shadow-md"
      >
        <div
          id="ppw"
          ref={ppwRef}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>

      {/* More Sheet */}
      {moreOpen && (
        <div
          onClick={() => setMoreOpen(false)}
          className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm p-4 space-y-2 tactile-card"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Report Actions</h3>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleExportHtml}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileCode2 className="w-4 h-4 text-violet-500" /> Download HTML
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileJson className="w-4 h-4 text-sky-500" /> Export JSON
            </button>
            <button
              type="button"
              onClick={handleShareSummary}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Share2 className="w-4 h-4 text-emerald-500" /> Share Text Summary
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onDuplicate(report);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Copy className="w-4 h-4 text-indigo-500" /> {t('Duplicate')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onReinspect(report);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-4 h-4 text-amber-500" /> {t('Re-inspect')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onDelete(report);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-4 h-4" /> {t('Delete')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
