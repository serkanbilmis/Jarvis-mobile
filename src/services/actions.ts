/**
 * Ayrıştırılan komutları (Intent) gerçekleştirir ve JARVIS'in söyleyeceği yanıtı üretir.
 * Tüm işlemler işletim sisteminin standart izinleri ile yapılır.
 */
import * as Notifications from 'expo-notifications';
import JarvisSystem, { type LiveStats } from '../../modules/jarvis-system';
import { matchApp, type InstalledApp } from '../core/appMatcher';
import type { Intent, SystemTopic } from '../core/intentParser';
import { formatDateTr, formatTimeTr, formatWhenTr } from '../core/prompt';
import { getState } from '../state/store';
import * as db from './db';

export interface ActionResult {
  reply: string;
  /** Sohbet balonunda gösterilecek kısa eylem etiketi */
  badge?: string;
}

const CHANNEL = 'jarvis-reminders';
let appsCache: { at: number; apps: InstalledApp[] } | null = null;

export async function initNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'JARVIS Hatırlatıcıları',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
    lightColor: '#00E5FF',
  });
}

async function ensureNotificationPermission(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

export async function getApps(): Promise<InstalledApp[]> {
  if (appsCache && Date.now() - appsCache.at < 5 * 60_000) return appsCache.apps;
  const apps = await JarvisSystem.listLaunchableApps();
  appsCache = { at: Date.now(), apps };
  return apps;
}

const gb = (b: number) => (b / 1024 ** 3).toFixed(1).replace('.', ',');

const THERMAL = ['normal', 'hafif ılık', 'ılık', 'sıcak', 'çok sıcak', 'kritik', 'kapanma eşiğinde'];

export function describeSystem(topic: SystemTopic, s: LiveStats): string {
  const ramUsed = s.totalRamBytes - s.availRamBytes;
  const ramPct = Math.round((ramUsed / s.totalRamBytes) * 100);
  const storagePct = Math.round(((s.totalStorageBytes - s.freeStorageBytes) / s.totalStorageBytes) * 100);
  const battery =
    s.batteryPercent >= 0
      ? `Pil yüzde ${s.batteryPercent}${s.charging ? ', şarj oluyor' : ''}${s.powerSave ? ', güç tasarrufu açık' : ''}.`
      : 'Pil bilgisi okunamadı.';
  const thermal = s.thermalStatus >= 0 ? THERMAL[s.thermalStatus] ?? 'bilinmiyor' : 'normal';
  const freqs = s.cpuFreqsMhz.filter((f) => f > 0);
  const maxFreq = freqs.length ? Math.max(...freqs) : 0;
  const llm = getState().llmStats;

  switch (topic) {
    case 'pil':
      return battery;
    case 'bellek':
      return `Bellek kullanımı yüzde ${ramPct}. ${gb(s.availRamBytes)} gigabayt boş, toplam ${gb(s.totalRamBytes)} gigabayt.`;
    case 'depolama':
      return `Depolama yüzde ${storagePct} dolu, ${gb(s.freeStorageBytes)} gigabayt boş alan var.`;
    case 'sicaklik':
      return `Pil sıcaklığı ${Math.round(s.batteryTempC)} derece, termal durum ${thermal}.`;
    case 'islemci':
      return `İşlemci ${s.cpuFreqsMhz.length} çekirdek${maxFreq ? `, en hızlı çekirdek şu an ${(maxFreq / 1000).toFixed(1).replace('.', ',')} gigahertz` : ''}. Benim işlemci payım yüzde ${Math.round(s.appCpuPercent)}.`;
    case 'model': {
      const id = getState().activeLlmId ?? 'yüklenmedi';
      return llm
        ? `Aktif model ${id}, ${llm.device} üzerinde saniyede yaklaşık ${llm.tokensPerSec.toFixed(1).replace('.', ',')} token üretiyor.`
        : `Aktif model: ${id}.`;
    }
    default:
      return `Tüm sistemler çevrimiçi. ${battery} Bellek yüzde ${ramPct} dolu, depolamada ${gb(s.freeStorageBytes)} gigabayt boş. Termal durum ${thermal}.`;
  }
}

export async function executeIntent(intent: Intent, now: Date = new Date()): Promise<ActionResult | null> {
  switch (intent.type) {
    case 'time':
      return { reply: `Saat ${formatTimeTr(now)}.` };
    case 'date':
      return { reply: `Bugün ${formatDateTr(now)}.` };

    case 'alarm': {
      const ok = JarvisSystem.setAlarm(intent.hour, intent.minute, intent.label ?? 'JARVIS', true);
      const hhmm = `${String(intent.hour).padStart(2, '0')}:${String(intent.minute).padStart(2, '0')}`;
      return ok
        ? { reply: `Alarm ${hhmm} için kuruldu efendim.`, badge: `⏰ ALARM ${hhmm}` }
        : { reply: 'Saat uygulamasına ulaşamadım; alarmı kuramadım.' };
    }

    case 'timer': {
      const ok = JarvisSystem.setTimer(intent.seconds, intent.label ?? 'JARVIS', true);
      const mins = Math.floor(intent.seconds / 60);
      const secs = intent.seconds % 60;
      const human = [mins ? `${mins} dakika` : '', secs ? `${secs} saniye` : ''].filter(Boolean).join(' ');
      return ok
        ? { reply: `${human} zamanlayıcı başladı.`, badge: `⏱ ${human.toUpperCase()}` }
        : { reply: 'Zamanlayıcıyı başlatamadım.' };
    }

    case 'reminder': {
      if (intent.at.getTime() <= now.getTime() + 5000) return { reply: 'Bu zaman geçmişte kalıyor, lütfen ileri bir zaman söyleyin.' };
      const allowed = await ensureNotificationPermission();
      let notificationId: string | null = null;
      if (allowed) {
        notificationId = await Notifications.scheduleNotificationAsync({
          content: { title: 'JARVIS · Hatırlatma', body: intent.text, sound: true, data: { kind: 'reminder' } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: intent.at, channelId: CHANNEL },
        });
      }
      await db.addReminder(intent.text, intent.at.getTime(), notificationId);
      const when = formatWhenTr(intent.at, now);
      return {
        reply: allowed
          ? `Tamam, ${when} için hatırlatacağım: ${intent.text}.`
          : `Hatırlatıcıyı kaydettim ama bildirim izni olmadığı için uyarı gösteremeyeceğim.`,
        badge: `🔔 ${when.toUpperCase()}`,
      };
    }

    case 'reminder_list': {
      const rows = await db.upcomingReminders();
      if (!rows.length) return { reply: 'Bekleyen hatırlatıcınız yok.' };
      const list = rows.slice(0, 5).map((r) => `${formatWhenTr(new Date(r.at), now)}: ${r.text}`);
      return { reply: `${rows.length} hatırlatıcınız var. ${list.join('. ')}.` };
    }

    case 'note_add':
      await db.addNote(intent.text);
      return { reply: 'Not alındı.', badge: '📝 NOT' };

    case 'note_list': {
      const notes = await db.listNotes();
      if (!notes.length) return { reply: 'Henüz notunuz yok.' };
      const last = notes.slice(0, 5).map((n, i) => `${i + 1}. ${n.text}`);
      return { reply: `${notes.length} notunuz var. Son notlar: ${last.join('. ')}.` };
    }

    case 'open_app': {
      const apps = await getApps();
      const app = matchApp(intent.name, apps);
      if (!app) return { reply: `"${intent.name}" adında bir uygulama bulamadım.` };
      const ok = JarvisSystem.openApp(app.packageName);
      return ok ? { reply: `${app.label} açılıyor.`, badge: `↗ ${app.label.toUpperCase()}` } : { reply: `${app.label} açılamadı.` };
    }

    case 'system': {
      const stats = JarvisSystem.getLiveStats();
      return { reply: describeSystem(intent.topic, stats), badge: '◉ SİSTEM' };
    }

    case 'remember':
      await db.addMemory(intent.fact);
      return { reply: 'Bunu hafızama kaydettim.', badge: '🧠 HAFIZA' };

    case 'forget_chat':
      await db.clearMessages();
      return { reply: 'Konuşma geçmişini temizledim. Kalıcı hafızadaki bilgiler duruyor.' };

    default:
      return null;
  }
}

export async function cancelReminder(id: number): Promise<void> {
  const row = await db.deleteReminder(id);
  if (row?.notification_id) await Notifications.cancelScheduledNotificationAsync(row.notification_id).catch(() => {});
}
