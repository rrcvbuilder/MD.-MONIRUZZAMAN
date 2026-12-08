import React, { useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookmarkCheck,
  Building2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FileText,
  HardDrive,
  Info,
  ListChecks,
  Lock,
  LogOut,
  Palette,
  Plus,
  Printer,
  Ruler,
  Search,
  Send,
  Smartphone,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { APP_THEMES, AQLS, DLIB } from '../constants';
import {
  AppSettings,
  BuyerTemplate,
  DailyReminderSettings,
  FactoryProfile,
  InspectionReport,
  LocalUser,
  ProductionReport,
  SavedStyleMeasurement,
} from '../types';
import { defSettings, today } from '../utils/aql';
import { clearStore, createLocalUser, getAll, hashPassword, putOne, rcGen } from '../utils/db';
import {
  dispatchSystemNotification,
  presetTimesForFrequency,
  requestReminderPermission,
} from '../utils/notifications';
import { dl, exportReportsCsv, hdrHtml, PCSS } from '../utils/pdf';

interface SettingsViewProps {
  settings: AppSettings;
  reports: InspectionReport[];
  savedStyles: SavedStyleMeasurement[];
  prodList: ProductionReport[];
  localUser: LocalUser | null;
  cloudUserEmail: string | null;
  cloudUserName: string | null;
  canInstallPwa: boolean;
  onInstallPwa: () => Promise<void>;
  t: (k: string) => string;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onDeleteSavedStyle: (id: string) => Promise<void>;
  onGoogleLogin: () => Promise<void>;
  onSyncAllToCloud: () => Promise<void>;
  onLogout: () => Promise<void>;
  onImportFullBackup: (payload: any, mode: 'merge' | 'replace') => Promise<void>;
  onDeleteAllReports: () => Promise<void>;
  onResetApp: () => Promise<void>;
  onBroadcastNotifications?: (rem: DailyReminderSettings) => Promise<void>;
  notify: (msg: string) => void;
}

type CategoryId =
  | ''
  | 'profile'
  | 'reminders'
  | 'styles'
  | 'cloud'
  | 'appearance'
  | 'header'
  | 'report'
  | 'tpl'
  | 'suggest'
  | 'media'
  | 'print'
  | 'security'
  | 'users'
  | 'backup'
  | 'data'
  | 'about';

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  reports,
  savedStyles,
  prodList,
  localUser,
  cloudUserEmail,
  cloudUserName,
  canInstallPwa,
  onInstallPwa,
  t,
  onUpdateSettings,
  onDeleteSavedStyle,
  onGoogleLogin,
  onSyncAllToCloud,
  onLogout,
  onImportFullBackup,
  onDeleteAllReports,
  onResetApp,
  onBroadcastNotifications,
  notify,
}) => {
  const [cat, setCat] = useState<CategoryId>('');
  const [styleSearch, setStyleSearch] = useState('');
  const [expandedStyleId, setExpandedStyleId] = useState<string | null>(null);
  const [newDefName, setNewDefName] = useState('');
  const [newDefSev, setNewDefSev] = useState<'Critical' | 'Major' | 'Minor'>('Major');
  const [newTimeInput, setNewTimeInput] = useState('12:00');
  const [suggestInputs, setSuggestInputs] = useState<Record<string, string>>({});
  const [newFactoryName, setNewFactoryName] = useState('');
  const [pfName, setPfName] = useState(localUser?.name || cloudUserName || '');
  const [pfTitle, setPfTitle] = useState(localUser?.title || 'Inspector');
  const [newPw, setNewPw] = useState('');
  const [allUsers, setAllUsers] = useState<LocalUser[]>([]);
  const [newUser, setNewUser] = useState({ name: '', title: 'Inspector', username: '', password: '', role: 'Inspector' as 'Admin' | 'Inspector' });
  const [pendingBackup, setPendingBackup] = useState<any>(null);
  const [syncingCloud, setSyncingCloud] = useState(false);

  const importFileRef = useRef<HTMLInputElement>(null);
  const logoUploadRef = useRef<HTMLInputElement>(null);
  const nameImgUploadRef = useRef<HTMLInputElement>(null);

  const updateS = (patch: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...patch });
  };

  const categories: { id: CategoryId; title: string; desc: string; icon: any; accent?: string }[] = [
    {
      id: 'reminders',
      title: t('Daily Notifications'),
      desc: `Custom order status alerts (${settings.reminders?.frequency || 4}x/day)`,
      icon: Bell,
      accent: 'text-rose-500',
    },
    {
      id: 'styles',
      title: t('Saved Style Measurements'),
      desc: `${savedStyles.length} saved style measurement sheet(s)`,
      icon: Ruler,
      accent: 'text-indigo-500',
    },
    {
      id: 'cloud',
      title: t('Cloud Sync'),
      desc: cloudUserEmail ? `Synced: ${cloudUserEmail}` : 'Connect Google for real-time online sync',
      icon: Cloud,
      accent: 'text-sky-500',
    },
    { id: 'profile', title: t('Profile'), desc: 'Name, title, password, log out', icon: UserIcon },
    { id: 'appearance', title: t('Appearance'), desc: '12 Themes, Light/Dark mode, Language', icon: Palette },
    { id: 'header', title: 'Factories & Report Header', desc: 'Multiple factories, logo, address, phone', icon: Building2 },
    { id: 'report', title: 'Inspection Defaults', desc: 'AQL, auto result, quick-pick defects', icon: ListChecks },
    { id: 'tpl', title: 'Buyer Templates', desc: 'AQL, defects & points per buyer', icon: BookmarkCheck },
    { id: 'suggest', title: 'Suggestion Lists', desc: 'Order, buyer, style, item & more', icon: Search },
    { id: 'media', title: 'Photos & Barcode', desc: 'Quality, crop ratio, stamp, beep', icon: Smartphone },
    { id: 'print', title: 'PDF & Print', desc: 'Paper size, photos per page', icon: Printer },
    { id: 'security', title: t('Security'), desc: 'Auto-lock, recovery code', icon: Lock },
    ...(localUser?.role === 'Admin'
      ? [{ id: 'users' as CategoryId, title: t('Users'), desc: 'Manage local accounts', icon: Users }]
      : []),
    { id: 'backup', title: t('Backup and restore'), desc: 'JSON backup, restore, CSV', icon: HardDrive },
    { id: 'data', title: t('Data'), desc: 'Delete reports, reset app', icon: Database },
    { id: 'about', title: 'About & Mobile App', desc: 'Version, install PWA, storage', icon: Info },
  ];

  const filteredStyles = useMemo(() => {
    const q = styleSearch.trim().toLowerCase();
    if (!q) return savedStyles;
    return savedStyles.filter(
      (s) => s.styleNo.toLowerCase().includes(q) || s.buyer.toLowerCase().includes(q)
    );
  }, [savedStyles, styleSearch]);

  if (!cat) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('Settings')}
          </h1>
          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="min-h-[38px] px-3.5 rounded-xl bg-indigo-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Smartphone className="w-4 h-4" /> Install Mobile App
            </button>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden tactile-card">
          {categories.map((c) => {
            const Icon = c.icon;
            return (
              <button
                key={c.id}
                type="button"
                onClick={async () => {
                  if (c.id === 'users') {
                    setAllUsers(await getAll<LocalUser>('users'));
                  }
                  setCat(c.id);
                }}
                className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                  <Icon className={`w-5 h-5 ${c.accent || 'text-slate-600 dark:text-slate-300'}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white">{c.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {c.desc}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const activeCat = categories.find((c) => c.id === cat);

  return (
    <div className="space-y-4">
      <input
        ref={importFileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const j = JSON.parse(await f.text());
            if (!Array.isArray(j.reports)) throw new Error('Invalid');
            setPendingBackup(j);
          } catch {
            notify('Invalid backup file');
          }
        }}
      />

      <input
        ref={logoUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const r = new FileReader();
          r.onload = () => {
            updateS({ logo: String(r.result || ''), hdLogo: 'custom' });
            notify('Custom logo saved');
          };
          r.readAsDataURL(f);
        }}
      />

      <input
        ref={nameImgUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const r = new FileReader();
          r.onload = () => {
            updateS({ nameImg: String(r.result || ''), hdName: 'image' });
            notify('Name image saved');
          };
          r.readAsDataURL(f);
        }}
      />

      {/* Category Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCat('')}
          className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold inline-flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" /> {t('Settings')}
        </button>
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
          {activeCat?.title}
        </h2>
        <span className="w-16" />
      </div>

      {/* 1. DAILY NOTIFICATIONS */}
      {cat === 'reminders' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Daily Order / Status Reminders
                </h3>
                <p className="text-xs text-slate-500">
                  Receive automatic notifications 3–4+ times every day on your phone.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.reminders.enabled}
                onChange={async (e) => {
                  const enabled = e.target.checked;
                  if (enabled) {
                    const perm = await requestReminderPermission();
                    if (perm === 'denied') {
                      notify('Browser notification permission denied — in-app alerts will still show.');
                    }
                  }
                  updateS({ reminders: { ...settings.reminders, enabled } });
                }}
                className="w-5 h-5 accent-rose-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Notification Message (Status / Order Text)
              </label>
              <textarea
                rows={3}
                value={settings.reminders.message}
                onChange={(e) =>
                  updateS({
                    reminders: { ...settings.reminders, message: e.target.value },
                  })
                }
                placeholder="e.g. স্ট্যাটাস: অর্ডার হয়েছে — আজকের ইন্সপেকশন আপডেট দিন"
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                How many times per day?
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[3, 4, 5, 6].map((freq) => (
                  <button
                    key={freq}
                    type="button"
                    onClick={() =>
                      updateS({
                        reminders: {
                          ...settings.reminders,
                          frequency: freq,
                          times: presetTimesForFrequency(freq),
                        },
                      })
                    }
                    className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                      settings.reminders.frequency === freq
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {freq}x / day
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                Scheduled Times
              </label>
              <div className="flex flex-wrap gap-2 mb-2">
                {settings.reminders.times.map((tm, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <input
                      type="time"
                      value={tm}
                      onChange={(e) => {
                        const nextTimes = settings.reminders.times.map((x, i) =>
                          i === idx ? e.target.value : x
                        );
                        updateS({
                          reminders: { ...settings.reminders, times: nextTimes },
                        });
                      }}
                      className="bg-transparent text-xs font-mono-num font-bold text-slate-900 dark:text-white"
                    />
                    {settings.reminders.times.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextTimes = settings.reminders.times.filter((_, i) => i !== idx);
                          updateS({
                            reminders: {
                              ...settings.reminders,
                              frequency: nextTimes.length,
                              times: nextTimes,
                            },
                          });
                        }}
                        className="text-rose-500 font-bold text-xs"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="time"
                  value={newTimeInput}
                  onChange={(e) => setNewTimeInput(e.target.value)}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTimeInput) return;
                    const nextTimes = [...settings.reminders.times, newTimeInput].sort();
                    updateS({
                      reminders: {
                        ...settings.reminders,
                        frequency: nextTimes.length,
                        times: nextTimes,
                      },
                    });
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Time
                </button>
              </div>
            </div>

            <label className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Play Chime Sound &amp; Vibration</span>
              <input
                type="checkbox"
                checked={settings.reminders.sound}
                onChange={(e) =>
                  updateS({
                    reminders: { ...settings.reminders, sound: e.target.checked },
                  })
                }
                className="w-5 h-5 accent-rose-600"
              />
            </label>

            <label className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 pt-1">
              <span>Sync this notification schedule to all QC team phones</span>
              <input
                type="checkbox"
                checked={Boolean(settings.reminders.broadcastToTeam)}
                onChange={(e) =>
                  updateS({
                    reminders: { ...settings.reminders, broadcastToTeam: e.target.checked },
                  })
                }
                className="w-5 h-5 accent-emerald-600"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  const p = await requestReminderPermission();
                  notify(
                    p === 'granted'
                      ? 'Notifications allowed on this device!'
                      : 'Notification permission: ' + p
                  );
                }}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Enable Phone Permission
              </button>
              <button
                type="button"
                onClick={async () => {
                  await requestReminderPermission();
                  await dispatchSystemNotification(
                    'MM Knitwear Order Status',
                    settings.reminders.message || 'স্ট্যাটাস: অর্ডার হয়েছে',
                    settings.reminders.sound
                  );
                  notify('Test notification sent!');
                }}
                className="min-h-[42px] rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Send Test Notification Now
              </button>
            </div>

            {onBroadcastNotifications && (
              <button
                type="button"
                onClick={() => onBroadcastNotifications(settings.reminders)}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" /> Save &amp; Broadcast Notification to All QC Team
              </button>
            )}
          </section>
        </div>
      )}

      {/* 2. SAVED STYLE MEASUREMENTS */}
      {cat === 'styles' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Auto-save Style Measurement Sheets
                </div>
                <div className="text-xs text-slate-500">
                  Automatically save Actual Meas specs whenever you edit a Style No
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoSaveStyleMs}
                onChange={(e) => updateS({ autoSaveStyleMs: e.target.checked })}
                className="w-5 h-5 accent-indigo-600"
              />
            </label>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={styleSearch}
                onChange={(e) => setStyleSearch(e.target.value)}
                placeholder="Search saved Style No or Buyer..."
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
          </section>

          <div className="space-y-2.5">
            {filteredStyles.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-400">
                No saved style measurement sheets yet. Enter a Style No & Actual Meas specs in any
                inspection to save automatically.
              </div>
            ) : (
              filteredStyles.map((st) => {
                const open = expandedStyleId === st.id;
                return (
                  <div
                    key={st.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedStyleId(open ? null : st.id)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          Style: {st.styleNo}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {st.buyer ? `Buyer: ${st.buyer} · ` : ''}
                          {st.pts.length} points · {st.sizes.length} sizes ({st.sizes.filter(Boolean).join(', ') || 'Default'}) · {st.readCols} reading cols ({st.unit})
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedStyle(st.id)}
                        className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {open && st.pts.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              <th className="p-1.5 text-left border border-slate-200 dark:border-slate-700">
                                Point
                              </th>
                              <th className="p-1.5 border border-slate-200 dark:border-slate-700">
                                Tol -/+
                              </th>
                              {st.sizes.map((sz, i) => (
                                <th
                                  key={i}
                                  className="p-1.5 border border-slate-200 dark:border-slate-700"
                                >
                                  {sz || `Sz ${i + 1}`}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {st.pts.map((pt, pi) => (
                              <tr key={pi}>
                                <td className="p-1.5 border border-slate-200 dark:border-slate-700 font-semibold">
                                  {pt.n}
                                </td>
                                <td className="p-1.5 border border-slate-200 dark:border-slate-700 text-center font-mono-num">
                                  -{pt.tm || 0} / +{pt.tp || 0}
                                </td>
                                {st.sizes.map((_, si) => (
                                  <td
                                    key={si}
                                    className="p-1.5 border border-slate-200 dark:border-slate-700 text-center font-mono-num font-bold"
                                  >
                                    {pt.s[si]?.spec || '—'}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 3. CLOUD SYNC */}
      {cat === 'cloud' && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 tactile-card space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 flex items-center justify-center">
              <Cloud className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {cloudUserEmail ? 'Firebase Real-Time Sync Active' : 'Connect Online Cloud Sync'}
              </h3>
              <p className="text-xs text-slate-500">
                {cloudUserEmail
                  ? `Signed in as ${cloudUserEmail}`
                  : 'Sign in with Google to sync reports, style measurement sheets, and production logs in real time.'}
              </p>
            </div>
          </div>

          {cloudUserEmail ? (
            <button
              type="button"
              disabled={syncingCloud}
              onClick={async () => {
                setSyncingCloud(true);
                try {
                  await onSyncAllToCloud();
                  notify('All local reports, styles & settings synced to Cloud!');
                } finally {
                  setSyncingCloud(false);
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-sky-600 text-white text-xs font-bold disabled:opacity-60"
            >
              {syncingCloud ? 'Syncing...' : 'Push All Local Data to Cloud Now'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoogleLogin}
              className="w-full min-h-[44px] rounded-xl bg-indigo-600 text-white text-xs font-bold"
            >
              Sign in with Google for Online Sync
            </button>
          )}
        </section>
      )}

      {/* PROFILE */}
      {cat === 'profile' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              {localUser?.name || cloudUserName || 'Inspector'}{' '}
              <span className="text-xs font-normal text-slate-500">
                ({localUser ? `@${localUser.username} · ${localUser.role}` : cloudUserEmail})
              </span>
            </div>
            <input
              value={pfName}
              onChange={(e) => setPfName(e.target.value)}
              placeholder="Full name"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <input
              value={pfTitle}
              onChange={(e) => setPfTitle(e.target.value)}
              placeholder="Title"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            {localUser && (
              <button
                type="button"
                onClick={async () => {
                  const nextUser = {
                    ...localUser,
                    name: pfName.trim() || localUser.name,
                    title: pfTitle.trim(),
                  };
                  await putOne('users', nextUser);
                  notify('Profile saved');
                }}
                className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
              >
                Save Local Profile
              </button>
            )}
          </section>

          {localUser && (
            <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
              <h3 className="text-sm font-bold">Change Local Password</h3>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="New password (4+ chars)"
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (newPw.length < 4) return notify('Needs 4+ chars');
                    const salt = Math.random().toString(36).slice(2);
                    const hash = await hashPassword(newPw, salt);
                    await putOne('users', { ...localUser, salt, hash });
                    setNewPw('');
                    notify('Password updated');
                  }}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
                >
                  Change
                </button>
              </div>
            </section>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[44px] rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" /> {t('Log out')}
          </button>
        </div>
      )}

      {/* APPEARANCE — 12 THEMES */}
      {cat === 'appearance' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">Colour Mode</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  ['light', 'Light'],
                  ['dark', 'Dark'],
                  ['auto', 'Auto'],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => updateS({ mode: v as AppSettings['mode'], dark: v === 'dark' })}
                    className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                      (settings.mode || (settings.dark ? 'dark' : 'light')) === v
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">{t('Language')}</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['en', 'English'],
                  ['bn', 'বাংলা'],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => updateS({ lang: v as 'en' | 'bn' })}
                    className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                      settings.lang === v
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                App Themes ({APP_THEMES.length} Realistic Themes)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick a subtle tint for Light or Dark mode with guaranteed crisp readability.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {APP_THEMES.map((thm) => {
                const active = (settings.colorTheme || 'midnight') === thm.id;
                return (
                  <button
                    key={thm.id}
                    type="button"
                    onClick={() =>
                      updateS({ colorTheme: thm.id, accent: thm.accentHex })
                    }
                    className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                      active
                        ? 'border-slate-900 dark:border-white bg-slate-100/80 dark:bg-slate-800/80 shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: thm.swatch }}
                      className="w-6 h-6 rounded-lg shrink-0 shadow-xs border border-black/10"
                    />
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {thm.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* FACTORIES & REPORT HEADER */}
      {cat === 'header' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Factory Profiles ({(settings.factories || []).length})
              </h3>
            </div>
            <div className="flex gap-2">
              <input
                value={newFactoryName}
                onChange={(e) => setNewFactoryName(e.target.value)}
                placeholder="New Factory Name (e.g. Unit 2 Knitwear)"
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const nm = newFactoryName.trim();
                  if (!nm) return;
                  const newProf: FactoryProfile = {
                    id: 'fac_' + Date.now(),
                    company: nm,
                    address: settings.address,
                    msAddress: settings.msAddress,
                    msPhone: settings.msPhone,
                    formCode: settings.formCode,
                    formRev: settings.formRev,
                    hdLogo: 'custom',
                    hdName: 'text',
                    hdFont: 'serif',
                    logo: '',
                    nameImg: '',
                  };
                  const nextFactories = [...(settings.factories || []), newProf];
                  updateS({
                    factories: nextFactories,
                    activeFactoryId: newProf.id,
                    company: newProf.company,
                    hdName: newProf.hdName,
                    hdLogo: newProf.hdLogo,
                    logo: '',
                  });
                  setNewFactoryName('');
                  notify(`Added & switched to factory: ${nm}`);
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold shrink-0"
              >
                + Add Factory
              </button>
            </div>
            {(settings.factories || []).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {settings.factories.map((fac) => {
                  const isActive = settings.activeFactoryId === fac.id;
                  return (
                    <div
                      key={fac.id}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${
                        isActive
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          updateS({
                            activeFactoryId: fac.id,
                            company: fac.company,
                            address: fac.address,
                            msAddress: fac.msAddress,
                            msPhone: fac.msPhone,
                            formCode: fac.formCode,
                            formRev: fac.formRev,
                            hdLogo: fac.hdLogo,
                            hdName: fac.hdName,
                            hdFont: fac.hdFont,
                            logo: fac.logo,
                            nameImg: fac.nameImg,
                          });
                          notify(`Switched to ${fac.company}`);
                        }}
                      >
                        {fac.company}
                      </button>
                      {settings.factories.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const remaining = settings.factories.filter((f) => f.id !== fac.id);
                            updateS({
                              factories: remaining,
                              activeFactoryId: isActive ? remaining[0]?.id || '' : settings.activeFactoryId,
                            });
                          }}
                          className="opacity-80 hover:opacity-100 ml-1"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <div className="p-3 rounded-xl bg-white text-black border border-slate-200 overflow-x-auto">
              <div
                className="pp"
                style={{ width: 'auto' }}
                dangerouslySetInnerHTML={{
                  __html: `<style>${PCSS}</style>${hdrHtml(settings)}`,
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Logo</label>
                <select
                  value={settings.hdLogo}
                  onChange={(e) => updateS({ hdLogo: e.target.value as AppSettings['hdLogo'] })}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="orig">Original</option>
                  <option value="custom">My Logo</option>
                  <option value="none">None</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Company Name</label>
                <select
                  value={settings.hdName}
                  onChange={(e) => updateS({ hdName: e.target.value as AppSettings['hdName'] })}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="orig">Original (M. M. Knitwear Ltd.)</option>
                  <option value="text">My text name</option>
                  <option value="image">My name image</option>
                  <option value="none">None</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => logoUploadRef.current?.click()}
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Upload Logo
              </button>
              <button
                type="button"
                onClick={() => nameImgUploadRef.current?.click()}
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Upload Name Image
              </button>
            </div>
            {[
              ['company', 'Company Name Text'],
              ['address', 'Address Line'],
              ['msAddress', 'Measurement Sheet Address'],
              ['msPhone', 'Measurement Sheet Phone'],
              ['formCode', 'Form Code'],
              ['formRev', 'Form Revision'],
            ].map(([k, lbl]) => (
              <div key={k}>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{lbl}</label>
                <input
                  value={String((settings as any)[k] || '')}
                  onChange={(e) => {
                    const val = e.target.value;
                    const updatedFactories = (settings.factories || []).map((fac) =>
                      fac.id === settings.activeFactoryId ? { ...fac, [k]: val } : fac
                    );
                    updateS({ [k]: val, factories: updatedFactories } as any);
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            ))}
          </section>
        </div>
      )}

      {/* REPORT DEFAULTS */}
      {cat === 'report' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Report No Prefix</label>
                <input
                  value={settings.prefix}
                  onChange={(e) => updateS({ prefix: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Default Level</label>
                <select
                  value={settings.defLevel}
                  onChange={(e) => updateS({ defLevel: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {['I', 'II', 'III'].map((v) => (
                    <option key={v} value={v}>
                      Level {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Default AQL Major</label>
                <select
                  value={settings.defMa}
                  onChange={(e) => updateS({ defMa: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {AQLS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Default AQL Minor</label>
                <select
                  value={settings.defMi}
                  onChange={(e) => updateS({ defMi: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {AQLS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="flex items-center justify-between text-xs font-semibold">
              <span>Auto calculate Pass / Fail / Hold</span>
              <input
                type="checkbox"
                checked={settings.autoRes}
                onChange={(e) => updateS({ autoRes: e.target.checked })}
                className="w-5 h-5 accent-indigo-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs font-semibold">
              <span>Mark as Hold when defects reach allowed limit</span>
              <input
                type="checkbox"
                checked={settings.holdLimit}
                onChange={(e) => updateS({ holdLimit: e.target.checked })}
                className="w-5 h-5 accent-indigo-600"
              />
            </label>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Quick-Pick Defects Library</h3>
              <button
                type="button"
                onClick={() => updateS({ lib: [...DLIB] })}
                className="text-xs font-bold text-indigo-600"
              >
                Reset Default
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={newDefName}
                onChange={(e) => setNewDefName(e.target.value)}
                placeholder="Defect name"
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <select
                value={newDefSev}
                onChange={(e) => setNewDefSev(e.target.value as any)}
                className="min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="Critical">Critical</option>
                <option value="Major">Major</option>
                <option value="Minor">Minor</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (!newDefName.trim()) return;
                  updateS({
                    lib: [...settings.lib, { n: newDefName.trim(), sev: newDefSev }],
                  });
                  setNewDefName('');
                }}
                className="min-h-[40px] px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
              >
                Add
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {settings.lib.map((d, i) => (
                <div key={i} className="py-2 flex items-center justify-between text-xs">
                  <span>
                    <b>{d.n}</b> <span className="text-slate-400">({d.sev})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateS({ lib: settings.lib.filter((_, idx) => idx !== i) })
                    }
                    className="text-rose-500 font-bold"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* BUYER TEMPLATES */}
      {cat === 'tpl' && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              const nextTpl: BuyerTemplate = {
                buyer: '',
                level: 'II',
                ma: '2.5',
                mi: '4.0',
                lib: '',
                pts: '',
                sizes: '',
              };
              updateS({ tpl: [...settings.tpl, nextTpl] });
            }}
            className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
          >
            + Add Buyer Template
          </button>
          {settings.tpl.map((tp, idx) => (
            <section
              key={idx}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-2.5"
            >
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-slate-400">Template #{idx + 1}</span>
                <button
                  type="button"
                  onClick={() =>
                    updateS({ tpl: settings.tpl.filter((_, i) => i !== idx) })
                  }
                  className="text-xs font-bold text-rose-500"
                >
                  Delete
                </button>
              </div>
              <input
                value={tp.buyer}
                onChange={(e) => {
                  const tpl = settings.tpl.map((x, i) =>
                    i === idx ? { ...x, buyer: e.target.value } : x
                  );
                  updateS({ tpl });
                }}
                placeholder="Buyer name"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
              <input
                value={tp.sizes}
                onChange={(e) => {
                  const tpl = settings.tpl.map((x, i) =>
                    i === idx ? { ...x, sizes: e.target.value } : x
                  );
                  updateS({ tpl });
                }}
                placeholder="Sizes (comma separated: S, M, L, XL, XXL)"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <textarea
                rows={3}
                value={tp.pts}
                onChange={(e) => {
                  const tpl = settings.tpl.map((x, i) =>
                    i === idx ? { ...x, pts: e.target.value } : x
                  );
                  updateS({ tpl });
                }}
                placeholder="Measurement points: Name | Tol- | Tol+ | Spec1 | Spec2..."
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
              />
            </section>
          ))}
        </div>
      )}

      {/* SUGGESTION LISTS */}
      {cat === 'suggest' && (
        <div className="space-y-3">
          {['buyer', 'order', 'style', 'item', 'merch', 'contact'].map((k) => {
            const arr = settings.lists[k] || [];
            const draftVal = suggestInputs[k] || '';
            const addSuggestVal = () => {
              const cleaned = draftVal.trim();
              if (!cleaned) return;
              if (!arr.includes(cleaned)) {
                updateS({ lists: { ...settings.lists, [k]: [cleaned, ...arr] } });
              }
              setSuggestInputs((prev) => ({ ...prev, [k]: '' }));
            };
            return (
              <section
                key={k}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold capitalize">{k}</span>
                  {arr.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateS({ lists: { ...settings.lists, [k]: [] } })
                      }
                      className="text-xs font-bold text-rose-500"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    value={draftVal}
                    onChange={(e) =>
                      setSuggestInputs((prev) => ({ ...prev, [k]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addSuggestVal();
                      }
                    }}
                    placeholder={`Add ${k} suggestion...`}
                    className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addSuggestVal}
                    className="min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
                  >
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {arr.length ? (
                    arr.map((val, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() =>
                          updateS({
                            lists: {
                              ...settings.lists,
                              [k]: arr.filter((_, idx) => idx !== i),
                            },
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium"
                      >
                        {val} ×
                      </button>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">No saved values yet.</span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* MEDIA */}
      {cat === 'media' && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Photo Quality</label>
            <select
              value={settings.pq}
              onChange={(e) => updateS({ pq: e.target.value as AppSettings['pq'] })}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="small">Small (800px)</option>
              <option value="med">Medium (1200px)</option>
              <option value="large">Large (1600px)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Photo Frame Ratio</label>
            <select
              value={settings.pbox}
              onChange={(e) => updateS({ pbox: e.target.value as '16:9' | '1:1' })}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="16:9">16:9 Landscape</option>
              <option value="1:1">1:1 Square</option>
            </select>
          </div>
          <label className="flex items-center justify-between text-xs font-semibold">
            <span>Stamp date & inspector name on photos</span>
            <input
              type="checkbox"
              checked={settings.stamp}
              onChange={(e) => updateS({ stamp: e.target.checked })}
              className="w-5 h-5 accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between text-xs font-semibold">
            <span>Barcode scanner beep sound</span>
            <input
              type="checkbox"
              checked={settings.beep}
              onChange={(e) => updateS({ beep: e.target.checked })}
              className="w-5 h-5 accent-indigo-600"
            />
          </label>
        </section>
      )}

      {/* PRINT */}
      {cat === 'print' && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Paper Size</label>
            <select
              value={settings.paper}
              onChange={(e) => updateS({ paper: e.target.value as 'A4' | 'Letter' })}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="A4">A4</option>
              <option value="Letter">Letter</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Photos per PDF Page</label>
            <select
              value={settings.ppp}
              onChange={(e) => updateS({ ppp: Number(e.target.value) })}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              {[1, 2, 4, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </section>
      )}

      {/* SECURITY */}
      {cat === 'security' && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
          <label className="flex items-center justify-between text-xs font-semibold">
            <span>Require login when opening app in a new tab/session</span>
            <input
              type="checkbox"
              checked={Boolean(settings.requireLoginPerSession)}
              onChange={(e) => updateS({ requireLoginPerSession: e.target.checked })}
              className="w-5 h-5 accent-indigo-600"
            />
          </label>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Auto-Lock When App Minimized (Local User)
            </label>
            <select
              value={settings.lock}
              onChange={(e) => updateS({ lock: Number(e.target.value) })}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value={0}>Off</option>
              <option value={1}>After 1 minute</option>
              <option value={5}>After 5 minutes</option>
              <option value={15}>After 15 minutes</option>
            </select>
          </div>
          {localUser && (
            <button
              type="button"
              onClick={async () => {
                const rc = rcGen();
                const rcs = Math.random().toString(36).slice(2);
                const rcHash = await hashPassword(rc.replace(/-/g, ''), rcs);
                await putOne('users', { ...localUser, rcs, rc: rcHash });
                notify(`New Recovery Code: ${rc}`);
              }}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
            >
              Generate New Recovery Code
            </button>
          )}
        </section>
      )}

      {/* USERS */}
      {cat === 'users' && localUser?.role === 'Admin' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-2.5">
            <h3 className="text-sm font-bold">Add Local User</h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={newUser.name}
                onChange={(e) => setNewUser((u) => ({ ...u, name: e.target.value }))}
                placeholder="Full name"
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                value={newUser.title}
                onChange={(e) => setNewUser((u) => ({ ...u, title: e.target.value }))}
                placeholder="Title"
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                value={newUser.username}
                onChange={(e) => setNewUser((u) => ({ ...u, username: e.target.value }))}
                placeholder="Username"
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="password"
                value={newUser.password}
                onChange={(e) => setNewUser((u) => ({ ...u, password: e.target.value }))}
                placeholder="Password"
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!newUser.name || !newUser.username || newUser.password.length < 4) {
                  return notify('Enter valid user details');
                }
                await createLocalUser(
                  newUser.name,
                  newUser.title,
                  newUser.username,
                  newUser.password,
                  newUser.role
                );
                setAllUsers(await getAll<LocalUser>('users'));
                setNewUser({ name: '', title: 'Inspector', username: '', password: '', role: 'Inspector' });
                notify('User added');
              }}
              className="w-full min-h-[40px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
            >
              Add User
            </button>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 tactile-card">
            {allUsers.map((u) => (
              <div key={u.username} className="p-3.5 flex items-center justify-between text-xs">
                <div>
                  <b>{u.name}</b> <span className="text-slate-400">@{u.username} · {u.role}</span>
                </div>
              </div>
            ))}
          </section>
        </div>
      )}

      {/* BACKUP & RESTORE */}
      {cat === 'backup' && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                const payload = {
                  app: 'mmk-inspection',
                  v: 4,
                  reports,
                  savedStyles,
                  prod: prodList,
                  settings,
                };
                dl(
                  new Blob([JSON.stringify(payload)], { type: 'application/json' }),
                  `MMK_full_backup_${today()}.json`
                );
                updateS({ lastBackup: Date.now() });
                notify('Full backup exported');
              }}
              className="min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Download className="w-4 h-4" /> Full Backup (JSON)
            </button>
            <button
              type="button"
              onClick={() => importFileRef.current?.click()}
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Upload className="w-4 h-4" /> Import Backup
            </button>
            <button
              type="button"
              onClick={() => {
                if (!reports.length) return notify('No reports');
                exportReportsCsv(reports, settings.holdLimit);
                notify('CSV saved');
              }}
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
            >
              Export All Reports (CSV)
            </button>
            <label className="flex items-center justify-between px-3 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              <span>Weekly backup reminder</span>
              <input
                type="checkbox"
                checked={settings.remind}
                onChange={(e) => updateS({ remind: e.target.checked })}
                className="w-4 h-4 accent-indigo-600"
              />
            </label>
          </div>
        </section>
      )}

      {/* DATA */}
      {cat === 'data' && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-2.5">
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm('Delete all inspection reports?')) return;
              await onDeleteAllReports();
              notify('All reports deleted');
            }}
            className="w-full min-h-[42px] rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 text-xs font-bold"
          >
            Delete All Inspection Reports
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm('Reset app settings and local data?')) return;
              await clearStore('rep');
              await clearStore('styles');
              await clearStore('meta');
              await onUpdateSettings(defSettings());
              await onResetApp();
              notify('App reset complete');
            }}
            className="w-full min-h-[42px] rounded-xl bg-rose-600 text-white text-xs font-bold"
          >
            Reset Entire Local App Data
          </button>
        </section>
      )}

      {/* ABOUT & MOBILE PWA */}
      {cat === 'about' && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 tactile-card space-y-3">
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            M. M. Knitwear Ltd. — Online & Offline QC Suite
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Version 4.0 · Supports real-time Firebase Firestore cloud sync, offline IndexedDB storage,
            dynamic measurement sheets (5+ sizes & adjustable A/B/C/D... columns), Saved Style Library,
            and scheduled daily mobile notifications.
          </p>
          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="w-full min-h-[44px] rounded-xl bg-indigo-600 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <Smartphone className="w-4 h-4" /> Install App on Mobile Home Screen
            </button>
          )}
        </section>
      )}

      {/* Pending Full Import Modal */}
      {pendingBackup && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 space-y-3 tactile-card">
            <h3 className="text-base font-bold">Import Backup</h3>
            <p className="text-xs text-slate-500">
              {pendingBackup.reports.length} report(s) found. Choose Merge or Replace.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onImportFullBackup(pendingBackup, 'merge');
                  setPendingBackup(null);
                  notify('Backup merged');
                }}
                className="min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
              >
                Merge
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onImportFullBackup(pendingBackup, 'replace');
                  setPendingBackup(null);
                  notify('Backup replaced');
                }}
                className="min-h-[42px] rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Replace
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPendingBackup(null)}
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
