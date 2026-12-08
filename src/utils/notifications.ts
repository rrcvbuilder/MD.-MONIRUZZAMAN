import { DailyReminderSettings } from '../types';

const FIRED_KEY = 'mmk_reminders_fired';

interface FiredMap {
  date: string;
  slots: Record<string, boolean>;
}

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readFired(): FiredMap {
  const today = getTodayStr();
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FiredMap;
      if (parsed.date === today) return parsed;
    }
  } catch {
    // ignore
  }
  return { date: today, slots: {} };
}

function writeFired(map: FiredMap): void {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function playNotificationChime(): void {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const playTone = (freq: number, delay: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + delay + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + dur);
    };
    playTone(880, 0, 0.16);
    playTone(1174.66, 0.17, 0.24);
    setTimeout(() => ctx.close().catch(() => {}), 700);
  } catch {
    // ignore
  }
}

export async function requestReminderPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function dispatchSystemNotification(
  title: string,
  body: string,
  withSound: boolean
): Promise<boolean> {
  if (withSound) {
    playNotificationChime();
    if (navigator.vibrate) {
      navigator.vibrate([180, 90, 180]);
    }
  }

  let shown = false;
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.active) {
        reg.active.postMessage({
          type: 'SHOW_REMINDER',
          title,
          body,
          tag: 'mmk-daily-' + Date.now(),
        });
        shown = true;
      }
    } catch {
      // fallback below
    }
  }

  if (!shown && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/icon.svg',
        badge: '/icon.svg',
      });
      shown = true;
    } catch {
      // ignore
    }
  }

  return shown;
}

export function presetTimesForFrequency(freq: number): string[] {
  switch (freq) {
    case 1:
      return ['10:00'];
    case 2:
      return ['09:30', '17:00'];
    case 3:
      return ['09:00', '14:00', '19:30'];
    case 4:
      return ['09:00', '13:00', '17:00', '20:30'];
    case 5:
      return ['08:30', '11:30', '14:30', '17:30', '20:30'];
    case 6:
      return ['08:00', '10:30', '13:00', '15:30', '18:00', '20:30'];
    default:
      return ['09:00', '13:00', '17:00', '20:30'];
  }
}

export async function checkAndTriggerDailyReminders(
  reminders: DailyReminderSettings,
  onInAppNotify: (msg: string, slotTime: string) => void
): Promise<void> {
  if (!reminders?.enabled) return;
  const times = Array.isArray(reminders.times) ? reminders.times : [];
  if (!times.length) return;

  const now = new Date();
  const currentMin = now.getHours() * 60 + now.getMinutes();
  const fired = readFired();
  let changed = false;

  const msgs = [reminders.message, ...(reminders.extraMessages || [])]
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  const body = msgs[0] || 'স্ট্যাটাস: অর্ডার হয়েছে — আজকের ইন্সপেকশন আপডেট দেখুন।';

  for (let idx = 0; idx < times.length; idx++) {
    const tStr = times[idx];
    const [hh, mm] = String(tStr || '').split(':').map(Number);
    if (isNaN(hh) || isNaN(mm)) continue;
    const slotMin = hh * 60 + mm;
    const slotKey = `${idx}_${tStr}`;
    // Trigger within a 15-minute window after scheduled time if not yet fired today
    if (!fired.slots[slotKey] && currentMin >= slotMin && currentMin <= slotMin + 15) {
      fired.slots[slotKey] = true;
      changed = true;
      const customMsg = msgs.length > 1 ? msgs[idx % msgs.length] : body;
      onInAppNotify(customMsg, tStr);
      await dispatchSystemNotification(
        `MM Knitwear Reminder (${tStr})`,
        customMsg,
        reminders.sound
      );
    }
  }

  if (changed) {
    writeFired(fired);
  }
}
