import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AppSettings,
  DailyReminderSettings,
  InspectionReport,
  PhotoSlot,
  ProductionReport,
  SavedStyleMeasurement,
  SharedReportRecord,
} from '../types';
import { normalizeMs, normalizeSavedStyle, styleKey } from './aql';
import { normalizeReport } from './db';

const ADMIN_EMAIL = 'mns645bd@gmail.com';

export function validDocId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return (cleaned || 'id_' + Date.now()).slice(0, 128);
}

export async function ensureUserProfile(
  user: User,
  title = 'Inspector',
  extras?: { username?: string; phone?: string }
): Promise<void> {
  const uid = user.uid;
  const userRef = doc(db, 'users', uid);
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(userRef);
    const displayName = (
      user.displayName ||
      extras?.username ||
      user.phoneNumber ||
      user.email?.split('@')[0] ||
      'Inspector'
    ).slice(0, 120);
    const cleanUsername = String(extras?.username || snap.data()?.username || '').slice(0, 80);
    const cleanPhone = String(extras?.phone || user.phoneNumber || '').slice(0, 40);

    if (!snap.exists()) {
      const role = user.email === ADMIN_EMAIL ? 'Admin' : 'Inspector';
      const profileDoc: Record<string, unknown> = {
        uid,
        displayName,
        title: title.slice(0, 80),
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanUsername) profileDoc.username = cleanUsername;
      await setDoc(userRef, profileDoc);
    } else {
      const updateDoc: Record<string, unknown> = {
        uid,
        displayName,
        title: (snap.data()?.title || title).slice(0, 80),
        role: snap.data()?.role || 'Inspector',
        createdAt: snap.data()?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanUsername) updateDoc.username = cleanUsername;
      await setDoc(userRef, updateDoc, { merge: true });
    }

    const privRef = doc(db, 'users', uid, 'private', 'info');
    const privDoc: Record<string, unknown> = {
      uid,
      email: (user.email || '').slice(0, 200),
      updatedAt: serverTimestamp(),
    };
    if (cleanPhone) privDoc.phone = cleanPhone;
    if (cleanUsername) privDoc.username = cleanUsername;
    await setDoc(privRef, privDoc, { merge: true });
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
}

export async function syncReportToCloud(
  uid: string,
  r: InspectionReport
): Promise<void> {
  const reportId = validDocId(String(r.id));
  const path = `users/${uid}/reports/${reportId}`;
  const reportRef = doc(db, 'users', uid, 'reports', reportId);

  try {
    const existing = await getDoc(reportRef);
    const existingCreatedAt = existing.exists() ? existing.data()?.createdAt : null;
    const wasFinal = existing.exists() ? Boolean(existing.data()?.final) : false;

    // Strip heavy photo data from main report payload so doc stays under 1MB
    const payloadObj = {
      ...r,
      photos: (r.photos || []).map((p) => ({
        cap: p.cap || '',
        def: p.def || '',
        sev: p.sev || '',
        bc: p.bc || '',
        src: '',
      })),
    };

    // If report isn't finalized in cloud yet, upload/update photos first so rules allow it
    if (!wasFinal) {
      const photos = r.photos || [];
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        if (!p.src) continue;
        const photoId = `p_${i}`;
        const pRef = doc(db, 'users', uid, 'reports', reportId, 'photos', photoId);
        // Ensure src complies with <= 750000 chars rule
        const srcSafe = p.src.length <= 750000 ? p.src : p.src.slice(0, 750000);
        await setDoc(pRef, {
          id: photoId,
          ownerId: uid,
          reportId,
          orderIndex: i,
          src: srcSafe,
          cap: String(p.cap || '').slice(0, 300),
          def: String(p.def || '').slice(0, 120),
          sev: String(p.sev || '').slice(0, 32),
          updatedAt: serverTimestamp(),
        });
      }
      // Remove extra trailing photo docs if user deleted photos
      const curPhotosSnap = await getDocs(collection(db, 'users', uid, 'reports', reportId, 'photos'));
      for (const dSnap of curPhotosSnap.docs) {
        const idx = Number(dSnap.id.replace('p_', ''));
        if (isNaN(idx) || idx >= photos.length || !photos[idx]?.src) {
          await deleteDoc(dSnap.ref);
        }
      }
    }

    const docData: Record<string, unknown> = {
      id: reportId,
      ownerId: uid,
      no: String(r.no || '').slice(0, 64),
      type: String(r.type || '').slice(0, 40),
      typeOther: String(r.typeOther || '').slice(0, 80),
      buyer: String(r.buyer || '').slice(0, 120),
      order: String(r.order || '').slice(0, 120),
      style: String(r.style || '').slice(0, 120),
      item: String(r.item || '').slice(0, 120),
      date: String(r.date || '').slice(0, 20),
      by: String(r.by || '').slice(0, 120),
      result: ['Pass', 'Fail', 'Hold'].includes(r.result) ? r.result : '',
      final: Boolean(r.final),
      payload: payloadObj,
      createdAt: existingCreatedAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(reportRef, docData);
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
}

export async function deleteReportFromCloud(uid: string, reportIdNum: number): Promise<void> {
  const reportId = validDocId(String(reportIdNum));
  const path = `users/${uid}/reports/${reportId}`;
  try {
    const photosSnap = await getDocs(collection(db, 'users', uid, 'reports', reportId, 'photos'));
    for (const d of photosSnap.docs) {
      await deleteDoc(d.ref);
    }
    await deleteDoc(doc(db, 'users', uid, 'reports', reportId));
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
  }
}

export async function fetchReportPhotosFromCloud(
  uid: string,
  reportIdNum: number
): Promise<PhotoSlot[]> {
  const reportId = validDocId(String(reportIdNum));
  const path = `users/${uid}/reports/${reportId}/photos`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'reports', reportId, 'photos'));
    const items = snap.docs
      .map((d) => d.data())
      .sort((a, b) => (Number(a.orderIndex) || 0) - (Number(b.orderIndex) || 0));
    return items.map((p) => ({
      src: String(p.src || ''),
      cap: String(p.cap || ''),
      def: String(p.def || ''),
      sev: String(p.sev || ''),
    }));
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
  }
}

export async function syncStyleMeasurementToCloud(
  uid: string,
  style: SavedStyleMeasurement
): Promise<void> {
  if (!style.styleNo.trim()) return;
  const styleId = validDocId(style.id || styleKey(style.styleNo));
  const path = `users/${uid}/styleMeasurements/${styleId}`;
  const ref = doc(db, 'users', uid, 'styleMeasurements', styleId);
  try {
    const existing = await getDoc(ref);
    const sizes = style.sizes.length ? style.sizes.slice(0, 20) : ['S', 'M', 'L', 'XL', 'XXL'];
    await setDoc(ref, {
      id: styleId,
      ownerId: uid,
      styleNo: style.styleNo.trim().slice(0, 120),
      buyer: String(style.buyer || '').slice(0, 120),
      unit: style.unit === 'inch' ? 'inch' : 'cm',
      readCols: Math.max(1, Math.min(12, Number(style.readCols) || 3)),
      specLocked: Boolean(style.specLocked),
      sizes,
      pts: (style.pts || []).slice(0, 80).map((p) => ({
        n: String(p.n || ''),
        tm: String(p.tm || ''),
        tp: String(p.tp || ''),
        s: p.s.slice(0, sizes.length).map((z) => ({
          spec: String(z.spec || ''),
          vals: [],
        })),
      })),
      createdAt: existing.exists() ? existing.data()?.createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
}

export async function deleteStyleMeasurementFromCloud(uid: string, styleId: string): Promise<void> {
  const safeId = validDocId(styleId);
  const path = `users/${uid}/styleMeasurements/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'styleMeasurements', safeId));
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
  }
}

export async function syncProductionToCloud(
  uid: string,
  prod: ProductionReport
): Promise<void> {
  const prodId = validDocId(
    prod.id || `${prod.date || 'prod'}_${(prod.title || 'report').slice(0, 40)}`
  );
  const path = `users/${uid}/production/${prodId}`;
  const ref = doc(db, 'users', uid, 'production', prodId);
  try {
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: prodId,
      ownerId: uid,
      date: String(prod.date || '').slice(0, 20),
      title: String(prod.title || '').slice(0, 160),
      cols: (prod.cols || []).slice(0, 40),
      rows: (prod.rows || []).slice(0, 200),
      createdAt: existing.exists() ? existing.data()?.createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
}

export async function deleteProductionFromCloud(uid: string, prodId: string): Promise<void> {
  const safeId = validDocId(prodId);
  const path = `users/${uid}/production/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'production', safeId));
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
  }
}

export async function syncConfigToCloud(uid: string, settings: AppSettings): Promise<void> {
  const path = `users/${uid}/config/settings`;
  const ref = doc(db, 'users', uid, 'config', 'settings');
  try {
    // Strip custom massive logos if > 400KB just in case
    const safeSettings = {
      ...settings,
      logo: settings.logo && settings.logo.length < 400000 ? settings.logo : '',
      nameImg: settings.nameImg && settings.nameImg.length < 400000 ? settings.nameImg : '',
    };
    await setDoc(ref, {
      id: 'settings',
      ownerId: uid,
      data: safeSettings,
      updatedAt: serverTimestamp(),
    });
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
}

export function subscribeUserCloudData(
  uid: string,
  callbacks: {
    onReports: (reports: InspectionReport[]) => void;
    onStyles: (styles: SavedStyleMeasurement[]) => void;
    onProduction: (prods: ProductionReport[]) => void;
    onSettings: (settings: Partial<AppSettings>) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];

  // Reports listener
  unsubs.push(
    onSnapshot(
      collection(db, 'users', uid, 'reports'),
      async (snap) => {
        const list: InspectionReport[] = [];
        for (const d of snap.docs) {
          const data = d.data();
          if (data?.payload) {
            const norm = normalizeReport({
              ...data.payload,
              ms: normalizeMs(data.payload.ms, data.payload.meas),
            });
            // Fetch photos subcollection cleanly if report has photo slots
            try {
              const pSnap = await getDocs(
                collection(db, 'users', uid, 'reports', d.id, 'photos')
              );
              if (!pSnap.empty) {
                const cloudPhotos = pSnap.docs
                  .map((pd) => pd.data())
                  .sort((a, b) => (Number(a.orderIndex) || 0) - (Number(b.orderIndex) || 0))
                  .map((pd) => ({
                    src: String(pd.src || ''),
                    cap: String(pd.cap || ''),
                    def: String(pd.def || ''),
                    sev: String(pd.sev || ''),
                  }));
                norm.photos = cloudPhotos;
              }
            } catch {
              // ignore individual photo fetch errors
            }
            list.push(norm);
          }
        }
        callbacks.onReports(list.sort((a, b) => b.upd - a.upd));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/reports`)
    )
  );

  // Saved style measurements listener
  unsubs.push(
    onSnapshot(
      collection(db, 'users', uid, 'styleMeasurements'),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return normalizeSavedStyle({
              ...data,
              updatedAt: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : Date.now(),
            });
          })
          .sort((a, b) => b.updatedAt - a.updatedAt);
        callbacks.onStyles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/styleMeasurements`)
    )
  );

  // Production reports listener
  unsubs.push(
    onSnapshot(
      collection(db, 'users', uid, 'production'),
      (snap) => {
        const list: ProductionReport[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            date: String(data.date || ''),
            title: String(data.title || ''),
            cols: Array.isArray(data.cols) ? data.cols : [],
            rows: Array.isArray(data.rows) ? data.rows : [],
            updatedAt: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : Date.now(),
          };
        });
        callbacks.onProduction(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/production`)
    )
  );

  // Settings config listener
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'config', 'settings'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data()?.data;
          if (data && typeof data === 'object') {
            callbacks.onSettings(data as Partial<AppSettings>);
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/config/settings`)
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

// Team-Wide Shared Reports (All Report Tab)
export async function uploadToAllReport(
  uid: string,
  uploaderName: string,
  params:
    | { kind: 'inspection'; report: InspectionReport }
    | { kind: 'production'; production: ProductionReport }
): Promise<string> {
  const isInsp = params.kind === 'inspection';
  const sharedId = validDocId(
    isInsp
      ? `insp_${params.report.id}`
      : `prod_${params.production.id || `${params.production.date || 'd'}_${(params.production.title || 'rep').slice(0, 24)}`}`
  );
  const ref = doc(db, 'sharedReports', sharedId);
  const path = `sharedReports/${sharedId}`;

  try {
    const existing = await getDoc(ref);
    const existingCreatedAt = existing.exists() ? existing.data()?.createdAt : null;

    let payloadObj: Record<string, unknown>;
    let reportType = '';
    let no = '';
    let buyer = '';
    let order = '';
    let style = '';
    let date = '';
    let result: '' | 'Pass' | 'Fail' | 'Hold' = '';

    if (isInsp) {
      const r = params.report;
      reportType = (r.type || r.typeOther || 'Inspection').slice(0, 60);
      no = String(r.no || `RPT-${r.id}`).slice(0, 64);
      buyer = String(r.buyer || '').slice(0, 120);
      order = String(r.order || '').slice(0, 120);
      style = String(r.style || '').slice(0, 120);
      date = String(r.date || '').slice(0, 20);
      result = ['Pass', 'Fail', 'Hold'].includes(r.result) ? r.result : '';
      payloadObj = {
        ...r,
        photos: (r.photos || []).map((p) => ({
          cap: p.cap || '',
          def: p.def || '',
          sev: p.sev || '',
          bc: p.bc || '',
          src: '',
        })),
      };
    } else {
      const pr = params.production;
      reportType = 'Production';
      no = String(pr.id || pr.date || 'PROD').slice(0, 64);
      buyer = String(pr.title || 'Production Report').slice(0, 120);
      order = '';
      style = String(pr.rows?.length ? `${pr.rows.length} rows` : '').slice(0, 120);
      date = String(pr.date || '').slice(0, 20);
      result = '';
      // Keep non-oversized payload (photo cells intact if total JSON < 700KB, else strip heavy data URLs)
      const serialized = JSON.stringify(pr);
      payloadObj =
        serialized.length < 700000
          ? { ...pr }
          : {
              ...pr,
              rows: (pr.rows || []).map((row) => {
                const clean: Record<string, string> = {};
                Object.keys(row).forEach((k) => {
                  const v = row[k] || '';
                  clean[k] = v.startsWith('data:image/') && v.length > 50000 ? '' : v;
                });
                return clean;
              }),
            };
    }

    await setDoc(ref, {
      id: sharedId,
      uploaderId: uid,
      uploaderName: (uploaderName || 'Inspector').slice(0, 120),
      kind: params.kind,
      reportType,
      no,
      buyer,
      order,
      style,
      date,
      result,
      payload: payloadObj,
      createdAt: existingCreatedAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // After parent sharedReport exists, sync photos subcollection for inspection reports
    if (isInsp) {
      const photos = params.report.photos || [];
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        if (!p.src) continue;
        const photoId = `p_${i}`;
        const pRef = doc(db, 'sharedReports', sharedId, 'photos', photoId);
        const srcSafe = p.src.length <= 750000 ? p.src : p.src.slice(0, 750000);
        await setDoc(pRef, {
          id: photoId,
          uploaderId: uid,
          sharedId,
          orderIndex: i,
          src: srcSafe,
          cap: String(p.cap || '').slice(0, 300),
          def: String(p.def || '').slice(0, 120),
          sev: String(p.sev || '').slice(0, 32),
          updatedAt: serverTimestamp(),
        });
      }
      const curPhotosSnap = await getDocs(collection(db, 'sharedReports', sharedId, 'photos'));
      for (const dSnap of curPhotosSnap.docs) {
        const idx = Number(dSnap.id.replace('p_', ''));
        if (isNaN(idx) || idx >= photos.length || !photos[idx]?.src) {
          await deleteDoc(dSnap.ref);
        }
      }
    }

    return sharedId;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
}

export async function fetchSharedReportPhotos(sharedId: string): Promise<PhotoSlot[]> {
  const safeId = validDocId(sharedId);
  const path = `sharedReports/${safeId}/photos`;
  try {
    const snap = await getDocs(collection(db, 'sharedReports', safeId, 'photos'));
    return snap.docs
      .map((d) => d.data())
      .sort((a, b) => (Number(a.orderIndex) || 0) - (Number(b.orderIndex) || 0))
      .map((p) => ({
        src: String(p.src || ''),
        cap: String(p.cap || ''),
        def: String(p.def || ''),
        sev: String(p.sev || ''),
      }));
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
  }
}

export async function deleteSharedReport(sharedId: string): Promise<void> {
  const safeId = validDocId(sharedId);
  const path = `sharedReports/${safeId}`;
  try {
    const photosSnap = await getDocs(collection(db, 'sharedReports', safeId, 'photos'));
    for (const d of photosSnap.docs) {
      await deleteDoc(d.ref);
    }
    await deleteDoc(doc(db, 'sharedReports', safeId));
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
  }
}

export function subscribeSharedReports(
  onUpdate: (items: SharedReportRecord[]) => void
): () => void {
  return onSnapshot(
    collection(db, 'sharedReports'),
    (snap) => {
      const items: SharedReportRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          const kind: 'inspection' | 'production' =
            data.kind === 'production' ? 'production' : 'inspection';
          const payload =
            kind === 'inspection' && data.payload
              ? normalizeReport({
                  ...data.payload,
                  ms: normalizeMs(data.payload.ms, data.payload.meas),
                })
              : (data.payload as ProductionReport);
          return {
            id: d.id,
            uploaderId: String(data.uploaderId || ''),
            uploaderName: String(data.uploaderName || 'Inspector'),
            kind,
            reportType: String(data.reportType || ''),
            no: String(data.no || ''),
            buyer: String(data.buyer || ''),
            order: String(data.order || ''),
            style: String(data.style || ''),
            date: String(data.date || ''),
            result: (['Pass', 'Fail', 'Hold'].includes(data.result) ? data.result : '') as
              | ''
              | 'Pass'
              | 'Fail'
              | 'Hold',
            payload,
            updatedAt: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : Date.now(),
          };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onUpdate(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'sharedReports')
  );
}

// Team-Wide Shared Daily Notifications
export async function syncSharedNotifications(
  uid: string,
  updaterName: string,
  reminders: DailyReminderSettings
): Promise<void> {
  const path = 'sharedConfig/notifications';
  try {
    await setDoc(doc(db, 'sharedConfig', 'notifications'), {
      id: 'notifications',
      updatedBy: uid,
      updatedByName: (updaterName || 'Inspector').slice(0, 120),
      data: {
        enabled: Boolean(reminders.enabled),
        message: String(reminders.message || ''),
        extraMessages: Array.isArray(reminders.extraMessages) ? reminders.extraMessages : [],
        frequency: Math.max(1, Math.min(8, Number(reminders.frequency) || 3)),
        times: Array.isArray(reminders.times) ? reminders.times : ['09:00', '13:00', '17:00'],
        sound: Boolean(reminders.sound),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
  }
}

export function subscribeSharedNotifications(
  onUpdate: (reminders: DailyReminderSettings & { updatedAt?: number }) => void
): () => void {
  return onSnapshot(
    doc(db, 'sharedConfig', 'notifications'),
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data();
      const d = raw?.data;
      if (d && typeof d === 'object') {
        onUpdate({
          enabled: Boolean(d.enabled),
          message: String(d.message || ''),
          extraMessages: Array.isArray(d.extraMessages) ? d.extraMessages : [],
          frequency: Math.max(1, Math.min(8, Number(d.frequency) || 3)),
          times: Array.isArray(d.times) ? d.times : ['09:00', '13:00', '17:00'],
          sound: Boolean(d.sound),
          broadcastToTeam: true,
          updatedByName: String(raw.updatedByName || ''),
          updatedAt: raw.updatedAt?.toMillis ? raw.updatedAt.toMillis() : Date.now(),
        });
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, 'sharedConfig/notifications')
  );
}
