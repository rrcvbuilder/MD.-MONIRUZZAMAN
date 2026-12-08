import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  BarChart3,
  Bell,
  ChevronLeft,
  ClipboardList,
  Cloud,
  Factory,
  Globe,
  Settings as SettingsIcon,
  Smartphone,
  X,
} from 'lucide-react';
import { APP_THEMES, LOGO, TX_BN } from './constants';
import { auth, googleProvider } from './firebase';
import {
  AppSettings,
  DailyReminderSettings,
  InspectionReport,
  LocalUser,
  ProductionReport,
  SavedStyleMeasurement,
  SharedReportRecord,
} from './types';
import {
  blankReport,
  calc,
  defSettings,
  nextNo,
  normalizeMs,
  normalizeSavedStyle,
  styleKey,
  today,
} from './utils/aql';
import {
  clearStore,
  delOne,
  loadProdLocal,
  loadReportsLocal,
  loadSavedStylesLocal,
  loadSettingsLocal,
  normalizeReport,
  putOne,
  saveProdLocal,
  saveSettingsLocal,
} from './utils/db';
import { checkAndTriggerDailyReminders } from './utils/notifications';
import {
  cvBytes,
  fname,
  htmlToCanvas,
  makePDF,
  pdfBlob,
  prodDocHtml,
  shareFile,
} from './utils/pdf';
import {
  deleteProductionFromCloud,
  deleteReportFromCloud,
  deleteSharedReport,
  deleteStyleMeasurementFromCloud,
  ensureUserProfile,
  fetchSharedReportPhotos,
  subscribeSharedNotifications,
  subscribeSharedReports,
  subscribeUserCloudData,
  syncConfigToCloud,
  syncProductionToCloud,
  syncReportToCloud,
  syncSharedNotifications,
  syncStyleMeasurementToCloud,
  uploadToAllReport,
} from './utils/sync';
import { AllReportsView } from './components/AllReportsView';
import { AuthView } from './components/AuthView';
import { HomeView } from './components/HomeView';
import { InsightsView } from './components/InsightsView';
import { InspectionEditor } from './components/InspectionEditor';
import { ProductionView } from './components/ProductionView';
import { ReportPreview } from './components/ReportPreview';
import { SettingsView } from './components/SettingsView';

type MainTab = 'home' | 'allrep' | 'prod' | 'insights' | 'settings';
type SubView = 'list' | 'edit' | 'view';

export default function App() {
  const [booted, setBooted] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(defSettings);
  const [reports, setReports] = useState<InspectionReport[]>([]);
  const [savedStyles, setSavedStyles] = useState<SavedStyleMeasurement[]>([]);
  const [prodList, setProdList] = useState<ProductionReport[]>([]);
  const [sharedReports, setSharedReports] = useState<SharedReportRecord[]>([]);
  const [openedSharedProd, setOpenedSharedProd] = useState<ProductionReport | null>(null);

  const [localUser, setLocalUser] = useState<LocalUser | null>(null);
  const [cloudUser, setCloudUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [recoveryBanner, setRecoveryBanner] = useState<string | null>(null);
  const [isDarkUI, setIsDarkUI] = useState(false);

  const [tab, setTab] = useState<MainTab>('home');
  const [subView, setSubView] = useState<SubView>('list');
  const [activeReport, setActiveReport] = useState<InspectionReport | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const [inAppReminder, setInAppReminder] = useState<{ msg: string; time: string } | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  const hiddenAtRef = useRef<number>(0);
  const settingsRef = useRef<AppSettings>(settings);
  const lastTeamNotifSigRef = useRef<string>('');

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(''), 3000);
  }, []);

  const t = useCallback(
    (k: string) => (settings.lang === 'bn' && TX_BN[k] ? TX_BN[k] : k),
    [settings.lang]
  );

  // Boot local IndexedDB + enforce per-session login if enabled + attach Firebase Auth listener
  useEffect(() => {
    let mounted = true;
    let unsubAuth: (() => void) | undefined;

    (async () => {
      try {
        const [s, r, st, pr] = await Promise.all([
          loadSettingsLocal(),
          loadReportsLocal(),
          loadSavedStylesLocal(),
          loadProdLocal(),
        ]);
        if (!mounted) return;
        settingsRef.current = s;
        setSettings(s);
        setReports(r);
        setSavedStyles(st);
        setProdList(pr);

        if (s.requireLoginPerSession && sessionStorage.getItem('mmk_session') !== '1') {
          if (auth.currentUser) {
            await signOut(auth).catch(() => {});
          }
        }
      } finally {
        if (mounted) setBooted(true);
      }

      if (!mounted) return;
      unsubAuth = onAuthStateChanged(auth, async (u) => {
        if (
          u &&
          settingsRef.current.requireLoginPerSession &&
          sessionStorage.getItem('mmk_session') !== '1'
        ) {
          setCloudUser(null);
          setAuthReady(true);
          return;
        }
        setCloudUser(u);
        setAuthReady(true);
        if (u) {
          sessionStorage.setItem('mmk_session', '1');
          try {
            await ensureUserProfile(u);
          } catch {
            // logged via handleFirestoreError
          }
        }
      });
    })();

    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBip);

    return () => {
      mounted = false;
      unsubAuth?.();
      window.removeEventListener('beforeinstallprompt', onBip);
    };
  }, []);

  // Theme Sync (Light / Dark / Auto) + track effective dark UI state
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark =
        settings.mode === 'auto'
          ? Boolean(mq?.matches)
          : settings.mode === 'dark' || (!settings.mode && settings.dark);
      document.documentElement.classList.toggle('dark', dark);
      setIsDarkUI(dark);
    };
    apply();
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [settings.mode, settings.dark]);

  // Auto-Lock for local user
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
      } else if (
        localUser &&
        !cloudUser &&
        settings.lock > 0 &&
        hiddenAtRef.current &&
        Date.now() - hiddenAtRef.current > settings.lock * 60000
      ) {
        sessionStorage.removeItem('mmk_session');
        setLocalUser(null);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [localUser, cloudUser, settings.lock]);

  // Real-time Firestore subscriptions (personal + team shared reports + team notifications)
  useEffect(() => {
    if (!cloudUser) {
      setSharedReports([]);
      return;
    }
    const unsubPersonal = subscribeUserCloudData(cloudUser.uid, {
      onReports: async (cloudReps) => {
        setReports((prev) => {
          const map = new Map<number, InspectionReport>();
          prev.forEach((r) => map.set(r.id, r));
          cloudReps.forEach((cr) => {
            const cur = map.get(cr.id);
            if (!cur || cr.upd >= cur.upd) {
              map.set(cr.id, cr);
              putOne('rep', cr).catch(() => {});
            }
          });
          return [...map.values()].sort((a, b) => b.upd - a.upd);
        });
      },
      onStyles: async (cloudStyles) => {
        setSavedStyles((prev) => {
          const map = new Map<string, SavedStyleMeasurement>();
          prev.forEach((s) => map.set(s.id, s));
          cloudStyles.forEach((cs) => {
            const cur = map.get(cs.id);
            if (!cur || cs.updatedAt >= cur.updatedAt) {
              map.set(cs.id, cs);
              putOne('styles', cs).catch(() => {});
            }
          });
          return [...map.values()].sort((a, b) => b.updatedAt - a.updatedAt);
        });
      },
      onProduction: async (cloudProd) => {
        if (cloudProd.length > 0) {
          setProdList(cloudProd);
          saveProdLocal(cloudProd).catch(() => {});
        }
      },
      onSettings: async (cloudCfg) => {
        setSettings((prev) => {
          const merged = {
            ...prev,
            ...cloudCfg,
            lists: { ...prev.lists, ...(cloudCfg.lists || {}) },
            reminders: { ...prev.reminders, ...(cloudCfg.reminders || {}) },
          };
          saveSettingsLocal(merged).catch(() => {});
          return merged;
        });
      },
    });

    const unsubShared = subscribeSharedReports((items) => {
      setSharedReports(items);
    });

    const unsubNotifs = subscribeSharedNotifications((teamRem) => {
      const sig = JSON.stringify({
        e: teamRem.enabled,
        m: teamRem.message,
        f: teamRem.frequency,
        t: teamRem.times,
        s: teamRem.sound,
      });
      if (sig === lastTeamNotifSigRef.current) return;
      lastTeamNotifSigRef.current = sig;

      setSettings((prev) => {
        const next: AppSettings = {
          ...prev,
          reminders: {
            ...prev.reminders,
            enabled: teamRem.enabled,
            message: teamRem.message,
            extraMessages: teamRem.extraMessages || [],
            frequency: teamRem.frequency,
            times: teamRem.times,
            sound: teamRem.sound,
            broadcastToTeam: true,
            updatedByName: teamRem.updatedByName,
          },
        };
        saveSettingsLocal(next).catch(() => {});
        return next;
      });
    });

    return () => {
      unsubPersonal();
      unsubShared();
      unsubNotifs();
    };
  }, [cloudUser]);

  // Daily Reminder Scheduler Tick (every 25 seconds)
  useEffect(() => {
    if (!booted) return;
    const run = () =>
      checkAndTriggerDailyReminders(settings.reminders, (msg, time) => {
        setInAppReminder({ msg, time });
      });
    run();
    const timer = window.setInterval(run, 25000);
    return () => clearInterval(timer);
  }, [booted, settings.reminders]);

  const activeUserName =
    localUser?.name ||
    cloudUser?.displayName ||
    cloudUser?.phoneNumber ||
    cloudUser?.email?.split('@')[0] ||
    'Inspector';
  const activeUsername = localUser?.username || cloudUser?.uid || 'inspector';
  const activeRole: 'Admin' | 'Inspector' =
    localUser?.role || (cloudUser?.email === 'mns645bd@gmail.com' ? 'Admin' : 'Inspector');

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettingsLocal(next);
    if (cloudUser) {
      await syncConfigToCloud(cloudUser.uid, next).catch(() => {});
    }
  };

  const handleBroadcastNotifications = async (rem: DailyReminderSettings) => {
    const next = { ...settings, reminders: { ...rem, broadcastToTeam: true } };
    await handleUpdateSettings(next);
    if (!cloudUser) {
      notify('Saved locally. Sign in with Google, Email, or Phone to push to all QC team devices.');
      return;
    }
    try {
      await syncSharedNotifications(cloudUser.uid, activeUserName, rem);
      notify('Notification schedule saved & broadcasted to all QC team devices!');
    } catch {
      notify('Failed to broadcast notification to cloud');
    }
  };

  // Helper to persist a SavedStyleMeasurement from a report
  const saveStyleFromReport = useCallback(
    async (r: InspectionReport, explicit = false) => {
      const styleNo = r.style.trim();
      if (!styleNo) {
        if (explicit) notify('Enter Style No in Order Details first');
        return;
      }
      const hasSpecs =
        r.ms.pts.length > 0 &&
        r.ms.pts.some((p) => p.n.trim() || p.s.some((z) => z.spec.trim()));
      if (!hasSpecs) {
        if (explicit) notify('Add at least one measurement point or Actual Meas first');
        return;
      }

      const id = styleKey(styleNo);
      const entry: SavedStyleMeasurement = normalizeSavedStyle({
        id,
        styleNo,
        buyer: r.buyer.trim(),
        unit: r.ms.unit,
        readCols: r.ms.readCols,
        specLocked: r.ms.specLocked,
        sizes: r.ms.sizes,
        pts: r.ms.pts,
        updatedAt: Date.now(),
      });

      await putOne('styles', entry);
      setSavedStyles((prev) => {
        const next = [entry, ...prev.filter((x) => x.id !== entry.id)];
        return next.sort((a, b) => b.updatedAt - a.updatedAt);
      });
      if (cloudUser) {
        syncStyleMeasurementToCloud(cloudUser.uid, entry).catch(() => {});
      }
      if (explicit) {
        notify(`Saved measurement sheet for style "${styleNo}"`);
      }
    },
    [cloudUser, notify]
  );

  // Auto-apply saved style if user enters a style name & measurement sheet is currently empty
  const handleReportChange = (updated: InspectionReport) => {
    let finalReport = updated;
    const prevStyle = activeReport?.style?.trim().toLowerCase() || '';
    const nextStyle = updated.style.trim().toLowerCase();

    if (
      nextStyle &&
      nextStyle !== prevStyle &&
      updated.ms.pts.length === 0
    ) {
      const match = savedStyles.find(
        (s) => s.styleNo.trim().toLowerCase() === nextStyle
      );
      if (match) {
        finalReport = {
          ...updated,
          ms: normalizeMs({
            ...updated.ms,
            unit: match.unit,
            readCols: match.readCols,
            specLocked: match.specLocked,
            sizes: [...match.sizes],
            pts: match.pts.map((p) => ({
              n: p.n,
              tm: p.tm,
              tp: p.tp,
              s: p.s.map((z) => ({
                spec: z.spec,
                vals: Array(match.readCols).fill(''),
              })),
            })),
          }),
        };
        notify(`Loaded saved measurement sheet for "${match.styleNo}"`);
      }
    }

    setActiveReport(finalReport);
    setIsDirty(true);
  };

  const persistReport = async (
    target: InspectionReport,
    opts?: { finalize?: boolean; unlock?: boolean }
  ): Promise<InspectionReport> => {
    const nextSettings = { ...settings };
    const r = { ...target, upd: Date.now() };

    if (!r.no) {
      const generated = nextNo(nextSettings);
      r.no = generated.no;
      nextSettings.counter = generated.counter;
    }

    // Update autocomplete suggestion lists
    const listKeys = ['buyer', 'order', 'style', 'item', 'merch', 'contact'] as const;
    const nextLists = { ...nextSettings.lists };
    listKeys.forEach((k) => {
      const v = String(r[k] || '').trim();
      if (v) {
        const cur = nextLists[k] || [];
        nextLists[k] = [v, ...cur.filter((x) => x !== v)].slice(0, 60);
      }
    });
    nextSettings.lists = nextLists;

    if (nextSettings.autoRes && r.resAuto) {
      r.result = calc(r, nextSettings.holdLimit).sug;
    }

    if (opts?.finalize) {
      r.final = true;
      r.finalBy = activeUserName;
      r.finalAt = Date.now();
    } else if (opts?.unlock) {
      r.final = false;
      r.unlockedBy = activeUserName;
    }

    await putOne('rep', r);
    await saveSettingsLocal(nextSettings);
    setSettings(nextSettings);
    setReports((prev) => {
      const next = [r, ...prev.filter((x) => x.id !== r.id)];
      return next.sort((a, b) => b.upd - a.upd);
    });
    setActiveReport(r);
    setIsDirty(false);

    // Auto-save style measurement sheet when saving report
    if (nextSettings.autoSaveStyleMs && r.style.trim()) {
      await saveStyleFromReport(r, false);
    }

    if (cloudUser) {
      await Promise.all([
        syncReportToCloud(cloudUser.uid, r).catch(() => {}),
        syncConfigToCloud(cloudUser.uid, nextSettings).catch(() => {}),
      ]);
    }

    return r;
  };

  const handleApplySavedStyle = (st: SavedStyleMeasurement) => {
    if (!activeReport || activeReport.final) return;
    const rc = st.readCols || 3;
    const updated: InspectionReport = {
      ...activeReport,
      style: activeReport.style || st.styleNo,
      buyer: activeReport.buyer || st.buyer,
      upd: Date.now(),
      ms: normalizeMs({
        ...activeReport.ms,
        unit: st.unit,
        readCols: rc,
        specLocked: st.specLocked,
        sizes: [...st.sizes],
        pts: st.pts.map((p) => ({
          n: p.n,
          tm: p.tm,
          tp: p.tp,
          s: p.s.map((z) => ({
            spec: z.spec,
            vals: Array(rc).fill(''),
          })),
        })),
      }),
    };
    setActiveReport(updated);
    setIsDirty(true);
    notify(`Applied saved measurement sheet for "${st.styleNo}"`);
  };

  const handleDuplicate = async (src: InspectionReport) => {
    const copy = normalizeReport(JSON.parse(JSON.stringify(src)));
    copy.id = Date.now();
    copy.upd = Date.now();
    copy.no = '';
    copy.date = today();
    copy.by = activeUserName;
    copy.owner = activeUsername;
    copy.final = false;
    delete copy.finalBy;
    delete copy.finalAt;
    copy.photos = [];
    copy.sig = {};
    copy.result = '';
    copy.resAuto = true;
    setTab('home');
    setActiveReport(copy);
    setSubView('edit');
    setIsDirty(true);
    notify('Duplicated — edit & save');
  };

  const handleReinspect = async (src: InspectionReport) => {
    const copy = normalizeReport(JSON.parse(JSON.stringify(src)));
    copy.id = Date.now();
    copy.upd = Date.now();
    copy.no = '';
    copy.reinsp = src.no || 'previous';
    copy.date = today();
    copy.by = activeUserName;
    copy.owner = activeUsername;
    copy.final = false;
    delete copy.finalBy;
    delete copy.finalAt;
    copy.defects = [{ d: '', c: '', ma: '', mi: '' }];
    copy.photos = [];
    copy.sig = {};
    copy.result = '';
    copy.resAuto = true;
    setTab('home');
    setActiveReport(copy);
    setSubView('edit');
    setIsDirty(true);
    notify(`Re-inspection of ${src.no || 'report'}`);
  };

  const handleDeleteReport = async (r: InspectionReport) => {
    if (r.final && activeRole !== 'Admin') {
      notify('Only an Admin can delete a FINAL report');
      return;
    }
    if (!window.confirm(`Delete report ${r.no || r.buyer || ''}?`)) return;
    await delOne('rep', r.id);
    setReports((prev) => prev.filter((x) => x.id !== r.id));
    if (activeReport?.id === r.id) {
      setActiveReport(null);
      setSubView('list');
    }
    if (cloudUser) {
      deleteReportFromCloud(cloudUser.uid, r.id).catch(() => {});
    }
    notify('Report deleted');
  };

  const handleGoogleLogin = async () => {
    try {
      sessionStorage.setItem('mmk_session', '1');
      const cred = await signInWithPopup(auth, googleProvider);
      setCloudUser(cred.user);
      notify('Signed in with Google — Cloud Sync active');
    } catch (e: any) {
      if (!auth.currentUser) sessionStorage.removeItem('mmk_session');
      notify(e?.message || 'Google Sign-in cancelled or blocked');
    }
  };

  const handleFirebaseAuthSuccess = async (
    user: FirebaseUser,
    extras?: { title?: string; username?: string; phone?: string }
  ) => {
    sessionStorage.setItem('mmk_session', '1');
    setCloudUser(user);
    await ensureUserProfile(user, extras?.title || 'Inspector', {
      username: extras?.username,
      phone: extras?.phone,
    });
  };

  const handleSyncAllToCloud = async () => {
    if (!cloudUser) return;
    const uid = cloudUser.uid;
    await ensureUserProfile(cloudUser);
    await syncConfigToCloud(uid, settings);
    for (const r of reports) {
      await syncReportToCloud(uid, r);
    }
    for (const s of savedStyles) {
      await syncStyleMeasurementToCloud(uid, s);
    }
    for (const p of prodList) {
      await syncProductionToCloud(uid, p);
    }
  };

  // Upload inspection or production report to All Report team hub
  const handleUploadShared = async (
    params:
      | { kind: 'inspection'; report: InspectionReport }
      | { kind: 'production'; production: ProductionReport }
  ) => {
    if (!cloudUser) {
      notify('Sign in with Google, Email, or Phone first to upload to All Report');
      return;
    }
    try {
      if (params.kind === 'inspection') {
        const saved = isDirty ? await persistReport(params.report) : params.report;
        await uploadToAllReport(cloudUser.uid, activeUserName, {
          kind: 'inspection',
          report: saved,
        });
      } else {
        await uploadToAllReport(cloudUser.uid, activeUserName, {
          kind: 'production',
          production: params.production,
        });
      }
      notify('Uploaded to All Report — visible to all QC team members!');
    } catch (err: any) {
      notify(err?.message || 'Failed to upload to All Report');
    }
  };

  const loadFullSharedInspection = async (
    record: SharedReportRecord
  ): Promise<InspectionReport> => {
    const base = normalizeReport(record.payload as InspectionReport);
    try {
      const photos = await fetchSharedReportPhotos(record.id);
      if (photos.length > 0) {
        return { ...base, photos };
      }
    } catch {
      // fall back to payload photos if subcollection unavailable
    }
    return base;
  };

  const handleOpenSharedInspection = async (record: SharedReportRecord) => {
    notify('Loading report...');
    const full = await loadFullSharedInspection(record);
    setActiveReport(full);
    setTab('home');
    setSubView('view');
    setIsDirty(false);
  };

  const handleOpenSharedProduction = (record: SharedReportRecord) => {
    setOpenedSharedProd(record.payload as ProductionReport);
    setTab('prod');
    setSubView('list');
  };

  const handlePrintShared = async (record: SharedReportRecord) => {
    if (record.kind === 'production') {
      const prd = record.payload as ProductionReport;
      let pdoc = document.getElementById('pdoc');
      if (!pdoc) {
        pdoc = document.createElement('div');
        pdoc.id = 'pdoc';
        document.body.appendChild(pdoc);
      }
      pdoc.innerHTML = prodDocHtml(prd, settings, prd.rows || [], 0, null, '#fff5f9', true);
      document.body.classList.add('pp-print');
      window.addEventListener(
        'afterprint',
        () => document.body.classList.remove('pp-print'),
        { once: true }
      );
      window.print();
      return;
    }

    const full = await loadFullSharedInspection(record);
    setActiveReport(full);
    setTab('home');
    setSubView('view');
    setIsDirty(false);
    setTimeout(() => {
      document.body.classList.remove('pp-print');
      window.print();
    }, 450);
  };

  const handlePdfShared = async (record: SharedReportRecord) => {
    notify('Preparing PDF...');
    try {
      if (record.kind === 'production') {
        const prd = record.payload as ProductionReport;
        const rows = prd.rows || [];
        const P = { w: 842, h: 595 };
        const W = 1280;
        const chunk = 16;
        const pages = [];
        for (let i = 0; i < Math.max(1, rows.length); i += chunk) {
          const last = i + chunk >= rows.length;
          const html = prodDocHtml(
            prd,
            settings,
            rows.slice(i, i + chunk),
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
          new File([blob], `Production_${prd.date || today()}.pdf`, {
            type: 'application/pdf',
          }),
          'Production Report'
        );
        return;
      }

      const full = await loadFullSharedInspection(record);
      const b = await pdfBlob(full, settings);
      await shareFile(
        new File([b], fname(full, 'pdf'), { type: 'application/pdf' }),
        'Inspection ' + (full.no || '')
      );
    } catch {
      notify('PDF generation failed — try Print instead');
    }
  };

  const handleDeleteShared = async (id: string) => {
    if (!window.confirm('Remove this shared report from All Report?')) return;
    try {
      await deleteSharedReport(id);
      notify('Removed from All Report');
    } catch {
      notify('Failed to remove shared report');
    }
  };

  const handleBackFromSubView = () => {
    if (subView === 'edit' && isDirty) {
      if (!window.confirm('Discard unsaved edits?')) return;
    }
    setSubView('list');
    setActiveReport(null);
    setIsDirty(false);
  };

  if (!booted || !authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center space-y-2">
          <img src={LOGO} alt="Loading" className="h-12 mx-auto" />
          <p className="text-xs font-semibold text-slate-500">Loading Inspection Suite...</p>
        </div>
      </div>
    );
  }

  // Auth Gate (neither local nor cloud signed in)
  if (!localUser && !cloudUser) {
    return (
      <>
        <AuthView
          onLocalLogin={(u, rc) => {
            sessionStorage.setItem('mmk_session', '1');
            setLocalUser(u);
            if (rc) setRecoveryBanner(rc);
          }}
          onGoogleLogin={handleGoogleLogin}
          onFirebaseAuthSuccess={handleFirebaseAuthSuccess}
          notify={notify}
        />
        {toastMsg && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold shadow-lg">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  const inSubView = tab === 'home' && subView !== 'list' && activeReport;
  const activeTheme =
    APP_THEMES.find((x) => x.id === (settings.colorTheme || 'midnight')) || APP_THEMES[0];

  return (
    <div
      style={{ background: isDarkUI ? activeTheme.darkBg : activeTheme.lightBg }}
      className="min-h-screen text-slate-900 dark:text-white pb-24 transition-colors duration-300"
    >
      {/* Top Bar */}
      <header
        style={{ backgroundColor: isDarkUI ? activeTheme.darkHeader : activeTheme.lightHeader }}
        className="no-print sticky top-0 z-30 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800"
      >
        <div className="max-w-5xl mx-auto px-4 h-[58px] flex items-center justify-between gap-3">
          {inSubView ? (
            <button
              type="button"
              onClick={handleBackFromSubView}
              className="min-h-[38px] px-2.5 -ml-2 rounded-xl text-xs font-bold text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              {subView === 'view' ? t('Reports') : t('Back')}
            </button>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <img src={LOGO} alt="MM Knitwear" className="h-8 w-8 object-contain shrink-0" />
              <div className="min-w-0">
                <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate leading-tight">
                  {settings.company || 'M. M. Knitwear Ltd.'}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-300 truncate">
                  Garment QC &amp; Measurement Suite
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {deferredPrompt && (
              <button
                type="button"
                onClick={async () => {
                  deferredPrompt.prompt();
                  await deferredPrompt.userChoice;
                  setDeferredPrompt(null);
                }}
                className="min-h-[34px] px-2.5 rounded-xl bg-indigo-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Smartphone className="w-3.5 h-3.5" /> Install
              </button>
            )}
            {cloudUser ? (
              <button
                type="button"
                onClick={() => {
                  setTab('settings');
                  setSubView('list');
                }}
                title={`Online Sync: ${cloudUser.email || cloudUser.phoneNumber || cloudUser.uid}`}
                className="min-h-[34px] px-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Cloud className="w-3.5 h-3.5" /> Synced
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
              >
                <Cloud className="w-3.5 h-3.5" /> Connect Cloud
              </button>
            )}
          </div>
        </div>
      </header>

      {/* In-App Daily Reminder Banner */}
      {inAppReminder && (
        <div className="no-print max-w-5xl mx-auto px-4 pt-3">
          <div className="rounded-2xl bg-gradient-to-r from-rose-600 to-orange-500 text-white p-3.5 shadow-md flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-5 h-5 shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] font-bold opacity-90">
                  Daily Reminder ({inAppReminder.time})
                </div>
                <div className="text-xs font-extrabold truncate">{inAppReminder.msg}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInAppReminder(null)}
              className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 py-4">
        {tab === 'home' && subView === 'list' && (
          <HomeView
            reports={reports}
            settings={settings}
            userName={activeUserName}
            cloudUid={cloudUser?.uid}
            lang={settings.lang}
            t={t}
            onNewReport={() => {
              setActiveReport(blankReport(settings, activeUserName, activeUsername));
              setSubView('edit');
              setIsDirty(false);
            }}
            onOpenReport={(r) => {
              setActiveReport(r);
              setSubView('view');
              setIsDirty(false);
            }}
            onDuplicate={handleDuplicate}
            onReinspect={handleReinspect}
            onDelete={handleDeleteReport}
            onGoBackup={() => setTab('settings')}
          />
        )}

        {tab === 'home' && subView === 'edit' && activeReport && (
          <InspectionEditor
            report={activeReport}
            settings={settings}
            savedStyles={savedStyles}
            userRole={activeRole}
            userName={activeUserName}
            isDirty={isDirty}
            t={t}
            onChange={handleReportChange}
            onSave={async () => {
              await persistReport(activeReport);
              notify('Saved');
            }}
            onPreview={async () => {
              let r = activeReport;
              if (isDirty) {
                r = await persistReport(activeReport);
              }
              setActiveReport(r);
              setSubView('view');
            }}
            onFinalize={async () => {
              if (!window.confirm('Finalize & Lock this report? Only an Admin can unlock it later.')) {
                return;
              }
              await persistReport(activeReport, { finalize: true });
              notify('Finalized and locked');
            }}
            onUnlock={async () => {
              await persistReport(activeReport, { unlock: true });
              notify('Report unlocked');
            }}
            onSaveStyleNow={() => saveStyleFromReport(activeReport, true)}
            onApplySavedStyle={handleApplySavedStyle}
            onUploadShared={(r) => handleUploadShared({ kind: 'inspection', report: r })}
            notify={notify}
          />
        )}

        {tab === 'home' && subView === 'view' && activeReport && (
          <ReportPreview
            report={activeReport}
            settings={settings}
            t={t}
            onEdit={() => {
              setSubView('edit');
              setIsDirty(false);
            }}
            onDuplicate={handleDuplicate}
            onReinspect={handleReinspect}
            onDelete={handleDeleteReport}
            onUploadShared={(r) => handleUploadShared({ kind: 'inspection', report: r })}
            notify={notify}
          />
        )}

        {tab === 'allrep' && (
          <AllReportsView
            sharedReports={sharedReports}
            currentUserId={cloudUser?.uid || ''}
            isAdmin={activeRole === 'Admin'}
            settings={settings}
            onOpenInspection={handleOpenSharedInspection}
            onOpenProduction={handleOpenSharedProduction}
            onPrintShared={handlePrintShared}
            onPdfShared={handlePdfShared}
            onDeleteShared={handleDeleteShared}
          />
        )}

        {tab === 'prod' && (
          <ProductionView
            prodList={prodList}
            settings={settings}
            userName={activeUserName}
            openProd={openedSharedProd}
            onClearOpenProd={() => setOpenedSharedProd(null)}
            t={t}
            onSaveProdList={async (nextList, savedItem) => {
              setProdList(nextList);
              await saveProdLocal(nextList);
              if (cloudUser) {
                if (savedItem) {
                  await syncProductionToCloud(cloudUser.uid, savedItem).catch(() => {});
                } else {
                  for (const item of nextList) {
                    await syncProductionToCloud(cloudUser.uid, item).catch(() => {});
                  }
                }
              }
            }}
            onDeleteProdItem={async (idx, item) => {
              if (!window.confirm('Delete this saved production report?')) return;
              const next = prodList.filter((_, i) => i !== idx);
              setProdList(next);
              await saveProdLocal(next);
              if (cloudUser && item.id) {
                deleteProductionFromCloud(cloudUser.uid, item.id).catch(() => {});
              }
              notify('Deleted');
            }}
            onUploadShared={(p) => handleUploadShared({ kind: 'production', production: p })}
            notify={notify}
          />
        )}

        {tab === 'insights' && (
          <InsightsView reports={reports} settings={settings} t={t} notify={notify} />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            reports={reports}
            savedStyles={savedStyles}
            prodList={prodList}
            localUser={localUser}
            cloudUserEmail={cloudUser?.email || cloudUser?.phoneNumber || null}
            cloudUserName={cloudUser?.displayName || null}
            canInstallPwa={!!deferredPrompt}
            onInstallPwa={async () => {
              if (!deferredPrompt) return;
              deferredPrompt.prompt();
              await deferredPrompt.userChoice;
              setDeferredPrompt(null);
            }}
            t={t}
            onUpdateSettings={handleUpdateSettings}
            onDeleteSavedStyle={async (id) => {
              await delOne('styles', id);
              setSavedStyles((prev) => prev.filter((x) => x.id !== id));
              if (cloudUser) {
                deleteStyleMeasurementFromCloud(cloudUser.uid, id).catch(() => {});
              }
              notify('Saved style removed');
            }}
            onGoogleLogin={handleGoogleLogin}
            onSyncAllToCloud={handleSyncAllToCloud}
            onLogout={async () => {
              sessionStorage.removeItem('mmk_session');
              setLocalUser(null);
              if (cloudUser) await signOut(auth);
            }}
            onImportFullBackup={async (payload, mode) => {
              const incomingReps = (payload.reports || []).map(normalizeReport);
              const nextReps = mode === 'replace' ? [] : [...reports];
              if (mode === 'replace') await clearStore('rep');

              for (const r of incomingReps) {
                if (mode === 'replace' || !nextReps.some((x) => x.id === r.id)) {
                  await putOne('rep', r);
                  nextReps.push(r);
                }
              }
              nextReps.sort((a, b) => b.upd - a.upd);
              setReports(nextReps);

              if (Array.isArray(payload.savedStyles)) {
                const nextStyles = [...(mode === 'replace' ? [] : savedStyles)];
                if (mode === 'replace') await clearStore('styles');
                for (const st of payload.savedStyles) {
                  const norm = normalizeSavedStyle(st);
                  await putOne('styles', norm);
                  if (!nextStyles.some((x) => x.id === norm.id)) nextStyles.push(norm);
                }
                setSavedStyles(nextStyles);
              }
            }}
            onDeleteAllReports={async () => {
              await clearStore('rep');
              setReports([]);
            }}
            onResetApp={async () => {
              setReports([]);
              setSavedStyles([]);
              setProdList([]);
            }}
            onBroadcastNotifications={handleBroadcastNotifications}
            notify={notify}
          />
        )}
      </main>

      {/* Bottom Tab Navigation (5 Tabs) */}
      {!inSubView && (
        <nav
          style={{ backgroundColor: isDarkUI ? activeTheme.darkHeader : activeTheme.lightHeader }}
          className="no-print fixed bottom-0 left-0 right-0 z-30 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800"
        >
          <div className="max-w-5xl mx-auto grid grid-cols-5 h-16">
            {[
              { id: 'home' as MainTab, label: t('Reports'), icon: ClipboardList },
              { id: 'allrep' as MainTab, label: t('All Report'), icon: Globe },
              { id: 'prod' as MainTab, label: t('Production'), icon: Factory },
              { id: 'insights' as MainTab, label: t('Insights'), icon: BarChart3 },
              { id: 'settings' as MainTab, label: t('Settings'), icon: SettingsIcon },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setSubView('list');
                  }}
                  className={`flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-bold transition ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : ''}`} />
                  <span className="truncate max-w-full px-1">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* New Recovery Code Modal */}
      {recoveryBanner && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 space-y-3 tactile-card text-center">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Save Your Recovery Code
            </h3>
            <p className="text-xs text-slate-500">
              Use this code if you ever forget your local password.
            </p>
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono-num text-lg font-extrabold tracking-widest text-slate-900 dark:text-white">
              {recoveryBanner}
            </div>
            <button
              type="button"
              onClick={() => setRecoveryBanner(null)}
              className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
            >
              I Saved It
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div className="no-print fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold shadow-xl">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
