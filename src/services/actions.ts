/**
 * Ayrıştırılmış komutları (Intent) işletim sistemi eylemlerine dönüştürür ve
 * sesli okunacak kısa yanıtı döndürür.
 */
import { JarvisSystem, isAvailable, isIOS } from '../../modules/jarvis-system';
import { formatClock, formatDuration, type Intent } from '../core/intentParser';
import { matchApp } from '../core/appMatcher';
import { turkishDate, turkishTime } from '../core/prompt';
import * as db from './db';
import { scheduleReminder, setupNotifications, ensureExactAlarms } from './notifications';
import { describeSystem, launchableApps } from './system';
import { stopSpeaking } from './tts';

function relDay(d: Date, now: Date): string {
  const a = new Date(now); a.setHours(0, 0, 0, 0);
  const b = new Date(d); b.setHours(0, 0, 0, 0);
  const diff = Math.round((b.getTime() - a.getTime()) / 86400000);
  return diff === 0 ? 'bugün' : diff === 1 ? 'yarın' : turkishDate(d);
}

const PANEL_TR: Record<string, string> = {
  wifi: 'Wi-Fi', bluetooth: 'Bluetooth', display: 'Ekran', sound: 'Ses', battery: 'Pil', location: 'Konum', general: 'Genel',
};

/** Alarm/zamanlayıcı kurulamadığında (iOS 26 öncesi veya izin yok) yerel bildirimle yedekle */
async function notificationFallback(at: Date, text: string): Promise<boolean> {
  if (!(await setupNotifications())) return false;
  await scheduleReminder(text, at);
  await db.addReminder(text, at.getTime(), null);
  return true;
}

function nextOccurrence(h: number, m: number, now: Date): Date {
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setHours(h, m);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d;
}

export async function executeIntent(intent: Intent, now: Date = new Date()): Promise<string> {
  const need = async (fn: () => Promise<boolean>, ok: string, fail: string) => {
    if (!isAvailable) return 'Bu işlem için uygulamanın telefon derlemesi gerekiyor efendim.';
    try { return (await fn()) ? ok : fail; } catch { return fail; }
  };

  switch (intent.kind) {
    case 'alarm': {
      const clock = formatClock(intent.hour, intent.minute);
      if (isAvailable && (await JarvisSystem.setAlarm(intent.hour, intent.minute, intent.label, true).catch(() => false))) {
        return `Alarm saat ${clock} için kuruldu efendim.`;
      }
      if (isIOS && (await notificationFallback(nextOccurrence(intent.hour, intent.minute, now), `Alarm: ${clock}`))) {
        return `Saat ${clock} için sesli bildirim kurdum. Gerçek alarm için iOS 26 ve alarm izni gerekir.`;
      }
      return 'Saat uygulamasına ulaşamadım; alarm kurulamadı.';
    }

    case 'timer': {
      const dur = formatDuration(intent.seconds);
      if (isAvailable && (await JarvisSystem.setTimer(intent.seconds, intent.label, true).catch(() => false))) {
        return `${dur} zamanlayıcı başlatıldı.`;
      }
      if (isIOS && (await notificationFallback(new Date(now.getTime() + intent.seconds * 1000), `${dur} doldu`))) {
        return `${dur} sonra bildirimle haber vereceğim.`;
      }
      return 'Zamanlayıcıyı başlatamadım.';
    }

    case 'reminder': {
      const granted = await setupNotifications();
      if (!granted) return 'Hatırlatıcı için bildirim iznine ihtiyacım var efendim. Lütfen izin verin.';
      ensureExactAlarms();
      const nid = await scheduleReminder(intent.text, intent.at);
      await db.addReminder(intent.text, intent.at.getTime(), nid);
      return `Tamamdır. "${intent.text}" konusunu ${relDay(intent.at, now)}, saat ${turkishTime(intent.at)} olduğunda hatırlatacağım.`;
    }

    case 'reminder_list': {
      const list = await db.upcomingReminders();
      if (!list.length) return 'Bekleyen hatırlatıcınız yok efendim.';
      const items = list.slice(0, 5).map((r) => `${relDay(new Date(r.at), now)} ${turkishTime(new Date(r.at))}: ${r.text}`);
      return `${list.length} hatırlatıcınız var. ${items.join('. ')}.`;
    }

    case 'note_add':
      await db.addNote(intent.text);
      return 'Not alındı efendim.';

    case 'note_list': {
      const notes = await db.listNotes(5);
      if (!notes.length) return 'Henüz kayıtlı notunuz yok.';
      return `Son notlarınız: ${notes.map((n, i) => `${i + 1}. ${n.content}`).join('. ')}.`;
    }

    case 'open_app': {
      if (isIOS && /^(kamera|camera|hesap makine|hesap makinesi|saat)$/.test(intent.query)) {
        return 'iOS, bu sistem uygulamasının başka bir uygulama tarafından açılmasına izin vermiyor efendim.';
      }
      const apps = await launchableApps();
      const m = matchApp(intent.query, apps);
      if (!m) return `"${intent.query}" adında ${isIOS ? 'açabileceğim ' : ''}bir uygulama bulamadım efendim.`;
      return need(() => JarvisSystem.openApp(m.app.packageName), `${m.app.label} açılıyor.`, `${m.app.label} açılamadı.`);
    }

    case 'open_settings':
      if (isIOS) {
        await JarvisSystem.openSettings('app').catch(() => false);
        return intent.panel === 'general'
          ? 'Ayarlar açılıyor.'
          : `iOS, ${PANEL_TR[intent.panel]} ayarlarını doğrudan açmaya izin vermiyor; JARVIS ayarlarını açtım. ${PANEL_TR[intent.panel]} için Denetim Merkezi'ni kullanabilirsiniz.`;
      }
      return need(
        () => JarvisSystem.openSettings(intent.panel),
        `${PANEL_TR[intent.panel]} ayarları açılıyor.`,
        'Ayarlar ekranını açamadım.',
      );

    case 'flashlight':
      return need(
        () => JarvisSystem.setTorch(intent.on),
        intent.on ? 'Fener açıldı.' : 'Fener kapatıldı.',
        'Feneri kontrol edemedim; kamera başka bir uygulama tarafından kullanılıyor olabilir.',
      );

    case 'system':
      return describeSystem(intent.aspect);

    case 'memory_save':
      await db.saveFact(intent.fact);
      return 'Bunu hafızama kaydettim efendim.';

    case 'memory_list': {
      const facts = await db.listFacts(8);
      if (!facts.length) return 'Henüz sizin hakkınızda kaydettiğim bir bilgi yok.';
      return `Hatırladıklarım: ${facts.map((f) => f.content).join('. ')}.`;
    }

    case 'time':
      return `Saat ${turkishTime(now)}.`;

    case 'date':
      return `Bugün ${turkishDate(now)}.`;

    case 'stop':
      stopSpeaking();
      return '';
  }
}
