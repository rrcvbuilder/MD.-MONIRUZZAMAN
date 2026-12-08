import { AppSettings, InspectionReport, LocalUser, ProductionReport, SavedStyleMeasurement } from '../types';
import { defSettings, normalizeMs, normalizeSavedStyle } from './aql';

const DB_NAME = 'mmk_insp';
const DB_VER = 3;

let dbPromise: Promise<IDBDatabase> | null = null;

export function openLocalDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('rep')) {
        db.createObjectStore('rep', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('users')) {
        db.createObjectStore('users', { keyPath: 'username' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'k' });
      }
      if (!db.objectStoreNames.contains('styles')) {
        db.createObjectStore('styles', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function getAll<T = any>(store: 'rep' | 'users' | 'meta' | 'styles'): Promise<T[]> {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function getOne<T = any>(
  store: 'rep' | 'users' | 'meta' | 'styles',
  key: IDBValidKey
): Promise<T | undefined> {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function putOne<T = any>(
  store: 'rep' | 'users' | 'meta' | 'styles',
  val: T
): Promise<void> {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(val);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function delOne(
  store: 'rep' | 'users' | 'meta' | 'styles',
  key: IDBValidKey
): Promise<void> {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearStore(store: 'rep' | 'users' | 'meta' | 'styles'): Promise<void> {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function normalizeReport(raw: any): InspectionReport {
  return {
    ...raw,
    id: Number(raw.id) || Date.now(),
    upd: Number(raw.upd) || Date.now(),
    no: String(raw.no || ''),
    owner: String(raw.owner || ''),
    type: String(raw.type || ''),
    typeOther: String(raw.typeOther || ''),
    buyer: String(raw.buyer || ''),
    order: String(raw.order || ''),
    style: String(raw.style || ''),
    item: String(raw.item || ''),
    oqty: String(raw.oqty || ''),
    offer: String(raw.offer || ''),
    extra: String(raw.extra || ''),
    short: String(raw.short || ''),
    date: String(raw.date || ''),
    by: String(raw.by || ''),
    contact: String(raw.contact || ''),
    merch: String(raw.merch || ''),
    start: String(raw.start || ''),
    finish: String(raw.finish || ''),
    gsmReq: String(raw.gsmReq || ''),
    gsmFound: String(raw.gsmFound || ''),
    pp: String(raw.pp || ''),
    sty: raw.sty && typeof raw.sty === 'object' ? raw.sty : {},
    level: String(raw.level || 'II'),
    aqlMa: String(raw.aqlMa || '2.5'),
    aqlMi: String(raw.aqlMi || '4.0'),
    defects: Array.isArray(raw.defects) && raw.defects.length ? raw.defects : [{ d: '', c: '', ma: '', mi: '' }],
    lot: String(raw.lot || ''),
    sample: String(raw.sample || ''),
    allowMa: String(raw.allowMa || ''),
    allowMi: String(raw.allowMi || ''),
    carton: String(raw.carton || ''),
    comments: String(raw.comments || ''),
    result: raw.result || '',
    resAuto: raw.resAuto !== false,
    reinsp: String(raw.reinsp || ''),
    sig: raw.sig && typeof raw.sig === 'object' ? raw.sig : {},
    photos: Array.isArray(raw.photos) ? raw.photos : [],
    barcodes: Array.isArray(raw.barcodes) ? raw.barcodes : [],
    cartons: Array.isArray(raw.cartons) ? raw.cartons : [],
    ms: normalizeMs(raw.ms, raw.meas),
    final: Boolean(raw.final),
  };
}

export async function loadSettingsLocal(): Promise<AppSettings> {
  const m = await getOne<{ k: string; v: Partial<AppSettings> }>('meta', 'set');
  const d = defSettings();
  if (!m?.v) return d;
  return {
    ...d,
    ...m.v,
    lists: { ...d.lists, ...(m.v.lists || {}) },
    counter: { ...d.counter, ...(m.v.counter || {}) },
    reminders: { ...d.reminders, ...(m.v.reminders || {}) },
    lib: Array.isArray(m.v.lib) && m.v.lib.length ? m.v.lib : d.lib,
    tpl: Array.isArray(m.v.tpl) ? m.v.tpl : [],
  };
}

export async function saveSettingsLocal(s: AppSettings): Promise<void> {
  await putOne('meta', { k: 'set', v: s });
}

export async function loadReportsLocal(): Promise<InspectionReport[]> {
  const all = await getAll<any>('rep');
  return all.map(normalizeReport).sort((a, b) => b.upd - a.upd);
}

export async function loadSavedStylesLocal(): Promise<SavedStyleMeasurement[]> {
  const all = await getAll<any>('styles');
  return all.map(normalizeSavedStyle).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadProdLocal(): Promise<ProductionReport[]> {
  const m = await getOne<{ k: string; v: ProductionReport[] }>('meta', 'prod');
  return Array.isArray(m?.v) ? m!.v : [];
}

export async function saveProdLocal(list: ProductionReport[]): Promise<void> {
  await putOne('meta', { k: 'prod', v: list });
}

export async function hashPassword(p: string, salt: string): Promise<string> {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + p));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch {
    let h = 5381;
    for (const c of salt + p) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
    return 'f' + h.toString(16);
  }
}

export function rcGen(): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return [...a]
    .map((x, i) => (i && i % 4 === 0 ? '-' : '') + A[x % A.length])
    .join('');
}

export async function createLocalUser(
  name: string,
  title: string,
  username: string,
  password: string,
  role: 'Admin' | 'Inspector'
): Promise<LocalUser> {
  const u = username.trim().toLowerCase();
  const salt = Math.random().toString(36).slice(2);
  const rc = rcGen();
  const rcs = Math.random().toString(36).slice(2);
  const user: LocalUser = {
    username: u,
    name: name.trim(),
    title: title.trim() || 'Inspector',
    role,
    salt,
    hash: await hashPassword(password, salt),
    rcs,
    rc: await hashPassword(rc.replace(/-/g, ''), rcs),
  };
  await putOne('users', user);
  return user;
}

export function stampCanvas(
  c: HTMLCanvasElement,
  shouldStamp: boolean,
  userName: string
): void {
  if (!shouldStamp) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const s = Math.max(14, Math.round(c.width / 42));
  const n = new Date();
  const tx =
    n.toLocaleDateString('en-GB') +
    ' ' +
    n.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) +
    '  ' +
    userName;
  ctx.font = `600 ${s}px sans-serif`;
  const w = ctx.measureText(tx).width;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(c.width - w - s * 1.2, c.height - s * 1.9, w + s * 1.2, s * 1.9);
  ctx.fillStyle = '#fff';
  ctx.fillText(tx, c.width - w - s * 0.6, c.height - s * 0.6);
}

export function shrinkImage(
  file: File,
  pq: 'small' | 'med' | 'large',
  shouldStamp: boolean,
  userName: string
): Promise<string> {
  const cfg = {
    small: { d: 800, q: 0.6 },
    med: { d: 1200, q: 0.72 },
    large: { d: 1600, q: 0.8 },
  }[pq] || { d: 1200, q: 0.72 };

  return new Promise((resolve, reject) => {
    const im = new Image();
    const u = URL.createObjectURL(file);
    im.onload = () => {
      const s = Math.min(1, cfg.d / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.round(im.width * s);
      c.height = Math.round(im.height * s);
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(im, 0, 0, c.width, c.height);
        stampCanvas(c, shouldStamp, userName);
      }
      URL.revokeObjectURL(u);
      // Keep base64 well below Firestore 750KB limit
      let out = c.toDataURL('image/jpeg', cfg.q);
      if (out.length > 680000) {
        out = c.toDataURL('image/jpeg', 0.55);
      }
      resolve(out);
    };
    im.onerror = (e) => {
      URL.revokeObjectURL(u);
      reject(e);
    };
    im.src = u;
  });
}

export function compressProdImage(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => {
      const im = new Image();
      im.onerror = rej;
      im.onload = () => {
        const r = Math.min(1, 1000 / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * r);
        c.height = Math.round(im.height * r);
        c.getContext('2d')?.drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.72));
      };
      im.src = String(fr.result || '');
    };
    fr.readAsDataURL(file);
  });
}

export function rotateDataUrl(src: string, deg: number): Promise<string> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onerror = rej;
    im.onload = () => {
      const c = document.createElement('canvas');
      const sw = Math.abs(deg) % 180 === 90;
      c.width = sw ? im.height : im.width;
      c.height = sw ? im.width : im.height;
      const g = c.getContext('2d');
      if (g) {
        g.translate(c.width / 2, c.height / 2);
        g.rotate((deg * Math.PI) / 180);
        g.drawImage(im, -im.width / 2, -im.height / 2);
      }
      res(c.toDataURL('image/jpeg', 0.85));
    };
    im.src = src;
  });
}

export function playBeep(enabled: boolean): void {
  if (!enabled) return;
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const x = new AC();
    const o = x.createOscillator();
    const g = x.createGain();
    o.frequency.value = 1080;
    g.gain.value = 0.08;
    o.connect(g);
    g.connect(x.destination);
    o.start();
    o.stop(x.currentTime + 0.08);
    setTimeout(() => x.close().catch(() => {}), 200);
  } catch {
    // ignore audio block
  }
}
