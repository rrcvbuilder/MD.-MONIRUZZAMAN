import { AQLS, DLIB, LOT, PT, STY, SZ } from '../constants';
import {
  AppSettings,
  BuyerTemplate,
  DefectLibItem,
  InspectionReport,
  MeasurementPoint,
  MeasurementSheet,
  SavedStyleMeasurement,
  SizeReading,
} from '../types';

export const DEFAULT_SIZE_COUNT = 5;
export const DEFAULT_READ_COLS = 3;

export function colLetter(idx: number): string {
  let s = '';
  let n = idx;
  while (n >= 0) {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

export function stripSerialPrefix(name: string): string {
  return String(name || '')
    .replace(/^\s*\d+\s*[\.\)\-:]+\s*/, '')
    .trim();
}

export function getReadingVals(z: SizeReading | undefined | null, readCols: number): string[] {
  const count = Math.max(1, Math.min(12, readCols || DEFAULT_READ_COLS));
  if (!z) return Array(count).fill('');
  if (Array.isArray(z.vals) && z.vals.length > 0) {
    return Array.from({ length: count }, (_, i) => String(z.vals?.[i] ?? ''));
  }
  const legacy = [z.a ?? '', z.b ?? '', z.c ?? ''];
  return Array.from({ length: count }, (_, i) => String(legacy[i] ?? ''));
}

export function makeEmptySizeReading(readCols: number = DEFAULT_READ_COLS): SizeReading {
  const count = Math.max(1, Math.min(12, readCols));
  return {
    spec: '',
    vals: Array(count).fill(''),
  };
}

export function msNew(
  sizeCount: number = DEFAULT_SIZE_COUNT,
  readCols: number = DEFAULT_READ_COLS
): MeasurementSheet {
  const sz = Math.max(1, Math.min(20, sizeCount));
  const rc = Math.max(1, Math.min(12, readCols));
  return {
    sizes: Array(sz).fill(''),
    readCols: rc,
    specLocked: false,
    pts: [],
    note: '',
    line: '',
    force: false,
    unit: 'cm',
  };
}

export function ptNew(
  n = '',
  tm = '',
  tp = '',
  sizeCount: number = DEFAULT_SIZE_COUNT,
  readCols: number = DEFAULT_READ_COLS
): MeasurementPoint {
  const sz = Math.max(1, Math.min(20, sizeCount));
  return {
    n: stripSerialPrefix(n),
    tm: tm || '',
    tp: tp || '',
    s: Array.from({ length: sz }, () => makeEmptySizeReading(readCols)),
  };
}

export function normalizeMs(raw?: Partial<MeasurementSheet> | null, legacyMeas?: any): MeasurementSheet {
  if (!raw && legacyMeas) {
    const m = msNew(DEFAULT_SIZE_COUNT, DEFAULT_READ_COLS);
    m.unit = legacyMeas.unit === 'inch' ? 'inch' : 'cm';
    m.sizes[0] = String(legacyMeas.size || '');
    (legacyMeas.pts || []).forEach((p: any) => {
      const q = ptNew(stripSerialPrefix(p.n), p.tm, p.tp, m.sizes.length, m.readCols);
      const v = Array.isArray(p.vals) ? p.vals : [];
      q.s[0] = {
        spec: String(p.spec || ''),
        vals: [String(v[0] || ''), String(v[1] || ''), String(v[2] || '')],
      };
      m.pts.push(q);
    });
    return m;
  }

  const readCols = Math.max(1, Math.min(12, Number(raw?.readCols) || DEFAULT_READ_COLS));
  const rawSizes =
    Array.isArray(raw?.sizes) && raw!.sizes.length > 0
      ? raw!.sizes.map((s) => String(s ?? ''))
      : Array(DEFAULT_SIZE_COUNT).fill('');
  const szLen = Math.max(1, Math.min(20, rawSizes.length));

  const pts: MeasurementPoint[] = Array.isArray(raw?.pts)
    ? raw!.pts.map((p: any) => {
        const sArr: SizeReading[] = Array.from({ length: szLen }, (_, i) => {
          const z = p?.s?.[i];
          return {
            spec: String(z?.spec ?? ''),
            vals: getReadingVals(z, readCols),
          };
        });
        return {
          n: stripSerialPrefix(String(p?.n ?? '')),
          tm: String(p?.tm ?? ''),
          tp: String(p?.tp ?? ''),
          s: sArr,
        };
      })
    : [];

  return {
    sizes: rawSizes.slice(0, szLen),
    readCols,
    specLocked: Boolean(raw?.specLocked),
    pts,
    note: String(raw?.note ?? ''),
    line: String(raw?.line ?? ''),
    force: Boolean(raw?.force),
    unit: raw?.unit === 'inch' ? 'inch' : 'cm',
  };
}

export function normalizeSavedStyle(raw: any): SavedStyleMeasurement {
  const readCols = Math.max(1, Math.min(12, Number(raw?.readCols) || DEFAULT_READ_COLS));
  const sizes =
    Array.isArray(raw?.sizes) && raw.sizes.length > 0
      ? raw.sizes.map((s: any) => String(s ?? ''))
      : Array(DEFAULT_SIZE_COUNT).fill('');
  const pts: MeasurementPoint[] = Array.isArray(raw?.pts)
    ? raw.pts.map((p: any) => ({
        n: stripSerialPrefix(String(p?.n ?? '')),
        tm: String(p?.tm ?? ''),
        tp: String(p?.tp ?? ''),
        s: Array.from({ length: sizes.length }, (_, i) => ({
          spec: String(p?.s?.[i]?.spec ?? ''),
          vals: Array(readCols).fill(''),
        })),
      }))
    : [];

  return {
    id: String(raw?.id || styleKey(raw?.styleNo || 'style')),
    styleNo: String(raw?.styleNo || '').trim(),
    buyer: String(raw?.buyer || '').trim(),
    unit: raw?.unit === 'inch' ? 'inch' : 'cm',
    readCols,
    specLocked: Boolean(raw?.specLocked),
    sizes,
    pts,
    updatedAt: Number(raw?.updatedAt) || Date.now(),
  };
}

export function styleKey(styleNo: string): string {
  const trimmed = String(styleNo || '').trim().toLowerCase();
  if (!trimmed) return 'style_empty';
  let slug = trimmed.replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  let h = 5381;
  for (let i = 0; i < trimmed.length; i++) {
    h = ((h * 33) ^ trimmed.charCodeAt(i)) >>> 0;
  }
  if (!slug) {
    slug = 'st_' + h.toString(36);
  }
  const suffix = '_' + h.toString(36).slice(0, 6);
  return ('st_' + slug).slice(0, 110) + suffix;
}

export function tolOf(p: Pick<MeasurementPoint, 'tm' | 'tp'>): [number, number] {
  const tm = parseFloat(p.tm);
  const tp = parseFloat(p.tp);
  return [
    isNaN(tm) ? (isNaN(tp) ? 0 : tp) : tm,
    isNaN(tp) ? (isNaN(tm) ? 0 : tm) : tp,
  ];
}

export function cellEval(
  p: MeasurementPoint,
  z: SizeReading | undefined,
  readCols: number = DEFAULT_READ_COLS
): ('ok' | 'out' | null)[] {
  const vals = getReadingVals(z, readCols);
  const s = parseFloat(z?.spec ?? '');
  const T = tolOf(p);
  return vals.map((raw) => {
    const x = parseFloat(raw);
    if (raw === '' || isNaN(x) || isNaN(s)) return null;
    return x < s - T[0] - 1e-9 || x > s + T[1] + 1e-9 ? 'out' : 'ok';
  });
}

export function msCount(m: MeasurementSheet): { out: number; n: number } {
  const rc = m.readCols || DEFAULT_READ_COLS;
  let out = 0;
  let n = 0;
  m.pts.forEach((p) =>
    p.s.forEach((z) =>
      cellEval(p, z, rc).forEach((r) => {
        if (r) {
          n++;
          if (r === 'out') out++;
        }
      })
    )
  );
  return { out, n };
}

export function mfmt(n: number): string {
  return isNaN(n) ? '' : String(+n.toFixed(2));
}

export function parseSpecLine(l: string): {
  n: string;
  spec: string;
  tm: string;
  tp: string;
} | null {
  const cleanedLine = stripSerialPrefix(l);
  const tk = cleanedLine.split(/[\t|]+|\s+/).filter(Boolean);
  const num = (s: string) => /^[±+-]?\d+(\.\d+)?$/.test(s);
  const i = tk.findIndex(num);
  if (i <= 0) return null;
  const nums = tk
    .slice(i)
    .filter(num)
    .map((s) => s.replace(/^[±+]/, ''));
  return {
    n: stripSerialPrefix(tk.slice(0, i).join(' ').replace(/:$/, '')),
    spec: nums[0] || '',
    tm: nums[1] || '',
    tp: nums[2] || nums[1] || '',
  };
}

export function acc(n: number, a: number): number {
  const x = (n * a) / 100;
  return x < 0.25
    ? 0
    : x < 0.65
      ? 1
      : x < 1
        ? 2
        : x < 1.6
          ? 3
          : x < 2.8
            ? 5
            : x < 4
              ? 7
              : x < 6.5
                ? 10
                : x < 10
                  ? 14
                  : 21;
}

export interface CalcResult {
  c: number;
  ma: number;
  mi: number;
  sample: number | '';
  allowMa: number | '';
  allowMi: number | '';
  prow: (typeof PT)[number] | undefined;
  found: number;
  sug: '' | 'Pass' | 'Fail' | 'Hold';
}

export function calc(r: InspectionReport, holdLimit: boolean = true): CalcResult {
  const has = (v: unknown) => v !== '' && v != null;
  const lot = +r.lot || 0;
  const row = LOT.find((x) => lot >= x[0] && lot <= x[1]);
  const li = ({ I: 2, II: 3, III: 4 } as const)[(r.level as 'I' | 'II' | 'III') || 'II'] ?? 3;
  const n0 = row ? SZ[row[li]] : '';
  const S_ = (k: 'c' | 'ma' | 'mi') =>
    (r.defects || []).reduce((a, d) => a + (+d[k] || 0), 0);

  const c = S_('c');
  const ma = S_('ma');
  const mi = S_('mi');
  const sample: number | '' = has(r.sample) ? +r.sample : n0;
  const nn = sample;
  const allowMa: number | '' = has(r.allowMa)
    ? +r.allowMa
    : nn === ''
      ? ''
      : acc(Number(nn), +(r.aqlMa || 2.5));
  const allowMi: number | '' = has(r.allowMi)
    ? +r.allowMi
    : nn === ''
      ? ''
      : acc(Number(nn), +(r.aqlMi || 4));
  const prow = (r.level || 'II') === 'II' ? PT.find((x) => lot >= x[0] && lot <= x[1]) : undefined;
  const found = c + ma + mi;
  const sug: '' | 'Pass' | 'Fail' | 'Hold' =
    allowMa === '' || allowMi === ''
      ? ''
      : c > 0 || ma > allowMa || mi > allowMi
        ? 'Fail'
        : holdLimit && ((ma > 0 && ma === allowMa) || (mi > 0 && mi === allowMi))
          ? 'Hold'
          : 'Pass';

  return { c, ma, mi, sample, allowMa, allowMi, prow, found, sug };
}

export function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function today(): string {
  return iso(new Date());
}

export function fd(s: string | undefined): string {
  if (!s) return '';
  const p = String(s).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
}

export function esc(s: unknown): string {
  return String(s == null ? '' : s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c
  );
}

export function defSettings(): AppSettings {
  return {
    company: 'M. M. Knitwear Ltd.',
    address: 'Ambagh Road, Konabari, Gazipur.',
    logo: '',
    lang: 'en',
    dark: false,
    mode: '',
    accent: '',
    colorTheme: 'indigo',
    pbox: '16:9',
    beep: true,
    tpl: [],
    factories: [
      {
        id: 'mm_knitwear_default',
        company: 'M. M. Knitwear Ltd.',
        address: 'Ambagh Road, Konabari, Gazipur.',
        msAddress: 'Ambagh Road, Konabari, Nilnagar, Gazipur.Bangladesh.',
        msPhone: 'Phone : 880-2-9297840, 880-9666-791791, 880-2-9298784-7',
        formCode: 'FROM/MMKL Qc gar-15',
        formRev: 'Rev # 0',
        hdLogo: 'orig',
        hdName: 'orig',
        hdFont: 'serif',
        logo: '',
        nameImg: '',
      },
    ],
    activeFactoryId: 'mm_knitwear_default',
    msAddress: 'Ambagh Road, Konabari, Nilnagar, Gazipur.Bangladesh.',
    msPhone: 'Phone : 880-2-9297840, 880-9666-791791, 880-2-9298784-7',
    formCode: 'FROM/MMKL Qc gar-15',
    formRev: 'Rev # 0',
    pq: 'med',
    stamp: false,
    paper: 'A4',
    ppp: 4,
    prefix: 'MMK',
    defLevel: 'II',
    defMa: '2.5',
    defMi: '4.0',
    autoRes: true,
    holdLimit: true,
    autoSaveStyleMs: true,
    requireLoginPerSession: true,
    remind: false,
    lastBackup: 0,
    counter: {},
    lists: { buyer: [], order: [], style: [], item: [], merch: [], contact: [] },
    lib: [...DLIB],
    theme: 'aurora',
    hdLogo: 'orig',
    hdName: 'orig',
    hdFont: 'serif',
    nameImg: '',
    lock: 0,
    reminders: {
      enabled: false,
      message: 'স্ট্যাটাস: অর্ডার হয়েছে — আজকের ইন্সপেকশন ও প্রোডাকশন আপডেট চেক করুন।',
      extraMessages: [],
      frequency: 4,
      times: ['09:00', '13:00', '17:00', '20:30'],
      sound: true,
      broadcastToTeam: true,
    },
  };
}

export function nextNo(settings: AppSettings): { no: string; counter: Record<string, number> } {
  const d = today().replace(/-/g, '');
  const counter = { ...(settings.counter || {}) };
  const n = (counter[d] || 0) + 1;
  counter[d] = n;
  return {
    no: `${settings.prefix || 'MMK'}-${d}-${String(n).padStart(3, '0')}`,
    counter,
  };
}

export function blankReport(
  settings: AppSettings,
  ownerName: string,
  ownerUsername: string
): InspectionReport {
  return {
    id: Date.now(),
    upd: Date.now(),
    no: '',
    owner: ownerUsername,
    type: '',
    typeOther: '',
    buyer: '',
    order: '',
    style: '',
    item: '',
    oqty: '',
    offer: '',
    extra: '',
    short: '',
    date: today(),
    by: ownerName,
    contact: '',
    merch: '',
    start: '',
    finish: '',
    gsmReq: '',
    gsmFound: '',
    pp: '',
    sty: {},
    level: settings.defLevel || 'II',
    aqlMa: settings.defMa || '2.5',
    aqlMi: settings.defMi || '4.0',
    defects: [{ d: '', c: '', ma: '', mi: '' }],
    lot: '',
    sample: '',
    allowMa: '',
    allowMi: '',
    carton: '',
    comments: '',
    result: '',
    resAuto: true,
    reinsp: '',
    sig: {},
    photos: [],
    barcodes: [],
    cartons: [],
    ms: msNew(DEFAULT_SIZE_COUNT, DEFAULT_READ_COLS),
    final: false,
  };
}

export function parseLib(s: string): DefectLibItem[] {
  return String(s || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const a = l.split('|').map((x) => x.trim());
      return {
        n: a[0],
        sev: (['Critical', 'Major', 'Minor'].includes(a[1]) ? a[1] : 'Major') as DefectLibItem['sev'],
      };
    })
    .filter((x) => x.n);
}

export function parsePts(
  s: string,
  sizeCount: number = DEFAULT_SIZE_COUNT,
  readCols: number = DEFAULT_READ_COLS
): MeasurementPoint[] {
  return String(s || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const a = l.split('|').map((x) => x.trim());
      const specCount = Math.max(sizeCount, a.length - 3);
      const p = ptNew(stripSerialPrefix(a[0]), a[1], a[2], specCount, readCols);
      for (let i = 0; i < specCount; i++) {
        p.s[i].spec = a[3 + i] || '';
      }
      return p;
    })
    .filter((x) => x.n);
}

export function effLib(buyer: string, settings: AppSettings): DefectLibItem[] {
  const tp = (settings.tpl || []).find(
    (x) => x.buyer && x.buyer.trim().toLowerCase() === String(buyer || '').trim().toLowerCase()
  );
  const tl = tp ? parseLib(tp.lib) : [];
  const seen = new Set(tl.map((x) => x.n.toLowerCase()));
  return [...tl, ...(settings.lib || []).filter((x) => !seen.has(x.n.toLowerCase()))];
}

export function tplOf(buyer: string, settings: AppSettings): BuyerTemplate | undefined {
  return (settings.tpl || []).find(
    (x) => x.buyer && x.buyer.trim().toLowerCase() === String(buyer || '').trim().toLowerCase()
  );
}

export { AQLS, STY };
