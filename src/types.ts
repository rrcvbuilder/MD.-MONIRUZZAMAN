export type ResultStatus = '' | 'Pass' | 'Fail' | 'Hold';
export type Severity = 'Critical' | 'Major' | 'Minor';
export type StylingState = '' | 'ok' | 'no';

export interface DefectLibItem {
  n: string;
  sev: Severity;
}

export interface DefectRow {
  d: string;
  c: string | number;
  ma: string | number;
  mi: string | number;
}

export interface PhotoSlot {
  src: string;
  cap: string;
  def: string;
  sev: string;
  bc?: string;
}

export interface BarcodeEntry {
  code: string;
  src: string;
  note: string;
  time: string;
}

export interface CartonEntry {
  no: string;
  pcs: string;
  c: string;
  ma: string;
  mi: string;
  res: ResultStatus;
  rem: string;
}

export interface SizeReading {
  spec: string;
  vals?: string[];
  a?: string;
  b?: string;
  c?: string;
  [key: string]: unknown;
}

export interface MeasurementPoint {
  n: string;
  tm: string;
  tp: string;
  s: SizeReading[];
}

export interface MeasurementSheet {
  sizes: string[];
  readCols: number;
  specLocked: boolean;
  pts: MeasurementPoint[];
  note: string;
  line: string;
  force: boolean;
  unit: 'cm' | 'inch';
}

export interface SavedStyleMeasurement {
  id: string;
  styleNo: string;
  buyer: string;
  unit: 'cm' | 'inch';
  readCols: number;
  specLocked: boolean;
  sizes: string[];
  pts: MeasurementPoint[];
  updatedAt: number;
}

export interface InspectionReport {
  id: number;
  upd: number;
  no: string;
  owner: string;
  type: string;
  typeOther: string;
  buyer: string;
  order: string;
  style: string;
  item: string;
  oqty: string;
  offer: string;
  extra: string;
  short: string;
  date: string;
  by: string;
  contact: string;
  merch: string;
  start: string;
  finish: string;
  gsmReq: string;
  gsmFound: string;
  pp: string;
  sty: Record<string, StylingState>;
  level: string;
  aqlMa: string;
  aqlMi: string;
  defects: DefectRow[];
  lot: string;
  sample: string;
  allowMa: string;
  allowMi: string;
  carton: string;
  comments: string;
  result: ResultStatus;
  resAuto: boolean;
  reinsp: string;
  sig: Record<string, string>;
  photos: PhotoSlot[];
  barcodes: BarcodeEntry[];
  cartons: CartonEntry[];
  ms: MeasurementSheet;
  final: boolean;
  finalBy?: string;
  finalAt?: number;
  unlockedBy?: string;
  tplName?: string;
}

export interface ProductionColumn {
  key: string;
  label: string;
  type: 'text' | 'photo';
}

export interface ProductionReport {
  id?: string;
  date: string;
  title: string;
  cols: ProductionColumn[];
  rows: Record<string, string>[];
  columns?: { key: string; label: string }[];
  updatedAt?: number;
}

export interface SharedReportRecord {
  id: string;
  uploaderId: string;
  uploaderName: string;
  kind: 'inspection' | 'production';
  reportType: string;
  no: string;
  buyer: string;
  order: string;
  style: string;
  date: string;
  result: ResultStatus;
  payload: InspectionReport | ProductionReport;
  updatedAt: number;
}

export interface BuyerTemplate {
  buyer: string;
  level: string;
  ma: string;
  mi: string;
  lib: string;
  pts: string;
  sizes: string;
  fmt?: number;
}

export interface FactoryProfile {
  id: string;
  company: string;
  address: string;
  msAddress: string;
  msPhone: string;
  formCode: string;
  formRev: string;
  hdLogo: 'orig' | 'custom' | 'none';
  hdName: 'orig' | 'text' | 'image' | 'none';
  hdFont: 'serif' | 'sans';
  logo: string;
  nameImg: string;
}

export interface DailyReminderSettings {
  enabled: boolean;
  message: string;
  extraMessages: string[];
  frequency: number;
  times: string[];
  sound: boolean;
  broadcastToTeam?: boolean;
  updatedByName?: string;
}

export interface AppSettings {
  company: string;
  address: string;
  logo: string;
  lang: 'en' | 'bn';
  dark: boolean;
  mode: 'light' | 'dark' | 'auto' | '';
  accent: string;
  colorTheme: string;
  pbox: '16:9' | '1:1';
  beep: boolean;
  tpl: BuyerTemplate[];
  factories: FactoryProfile[];
  activeFactoryId: string;
  msAddress: string;
  msPhone: string;
  formCode: string;
  formRev: string;
  pq: 'small' | 'med' | 'large';
  stamp: boolean;
  paper: 'A4' | 'Letter';
  ppp: number;
  prefix: string;
  defLevel: string;
  defMa: string;
  defMi: string;
  autoRes: boolean;
  holdLimit: boolean;
  autoSaveStyleMs: boolean;
  requireLoginPerSession: boolean;
  remind: boolean;
  lastBackup: number;
  counter: Record<string, number>;
  lists: {
    buyer: string[];
    order: string[];
    style: string[];
    item: string[];
    merch: string[];
    contact: string[];
    [key: string]: string[];
  };
  lib: DefectLibItem[];
  theme: 'aurora' | 'waves' | 'mesh' | 'knit' | 'off';
  hdLogo: 'orig' | 'custom' | 'none';
  hdName: 'orig' | 'text' | 'image' | 'none';
  hdFont: 'serif' | 'sans';
  nameImg: string;
  lock: number;
  reminders: DailyReminderSettings;
}

export interface LocalUser {
  username: string;
  name: string;
  title: string;
  email?: string;
  phone?: string;
  role: 'Admin' | 'Inspector';
  salt: string;
  hash: string;
  rcs: string;
  rc: string;
  cred?: string;
}

export interface FilterState {
  date: 'all' | 'today' | '7' | '30' | 'custom';
  from: string;
  to: string;
  result: '' | 'Pass' | 'Fail' | 'Hold' | 'Pending';
  type: string;
  buyer: string;
  by: string;
  sort: 'new' | 'old' | 'def';
}
