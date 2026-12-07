/**
 * Kural tabanlı Türkçe komut ayrıştırıcı.
 * Sık kullanılan komutları (alarm, hatırlatıcı, not, uygulama açma, sistem
 * bilgisi) LLM'e gitmeden milisaniyeler içinde ve güvenilir şekilde yakalar.
 * Eşleşme yoksa null döner ve istek yerel Qwen modeline gider.
 */
import { stripAccusative, trLower, wordsToDigits } from './turkish';

export type SettingsPanel = 'wifi' | 'bluetooth' | 'display' | 'sound' | 'battery' | 'location' | 'general';
export type SystemAspect = 'battery' | 'ram' | 'storage' | 'cpu' | 'temperature' | 'all';

export type Intent =
  | { kind: 'alarm'; hour: number; minute: number; label: string }
  | { kind: 'timer'; seconds: number; label: string }
  | { kind: 'reminder'; at: Date; text: string }
  | { kind: 'reminder_list' }
  | { kind: 'note_add'; text: string }
  | { kind: 'note_list' }
  | { kind: 'open_app'; query: string }
  | { kind: 'open_settings'; panel: SettingsPanel }
  | { kind: 'flashlight'; on: boolean }
  | { kind: 'system'; aspect: SystemAspect }
  | { kind: 'memory_save'; fact: string }
  | { kind: 'memory_list' }
  | { kind: 'time' }
  | { kind: 'date' }
  | { kind: 'stop' };

export interface ClockSpec {
  hour: number;
  minute: number;
  dayOffset: number;
  /** "7'de" gibi sabah/akşam belirtilmemiş saat */
  ambiguous: boolean;
}

const SUFFIX = `(?:['’]?\\s?(?:y?[ae]|d[ae]|t[ae]|[dt][ae]n|y?[ıiuü]))?`;

/** Metinden süre (saniye) çıkarır: "1 saat 30 dakika", "yarım saat", "2 buçuk saat", "90 sn" */
export function parseDuration(text: string): number | null {
  const t = wordsToDigits(trLower(text));
  let total = 0;
  let found = false;
  if (/yarım\s+saat/.test(t)) { total += 1800; found = true; }
  if (/çeyrek\s+saat/.test(t)) { total += 900; found = true; }
  const re = /(\d+(?:[.,]\d+)?)\s*(buçuk\s*)?(saat|sa\b|dakika|dakka|dk|saniye|sn)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    let n = parseFloat(m[1].replace(',', '.'));
    if (m[2]) n += 0.5;
    const unit = m[3];
    const mult = unit.startsWith('sa') && unit !== 'saniye' ? 3600 : unit === 'saniye' || unit === 'sn' ? 1 : 60;
    total += Math.round(n * mult);
    found = true;
  }
  return found && total > 0 ? total : null;
}

/** Metinden saat çıkarır: "07:30", "7.30", "yedi buçukta", "akşam 8'de", "9'u çeyrek geçe", "6'ya 10 kala" */
export function parseClock(text: string): ClockSpec | null {
  const t = wordsToDigits(trLower(text));

  let dayOffset = 0;
  if (/(?:^|\s)(öbür|ertesi)\s*gün/.test(t)) dayOffset = 2;
  else if (/(?:^|\s)yarın/.test(t)) dayOffset = 1;

  let part: 'sabah' | 'öğle' | 'akşam' | 'gece' | null = null;
  if (/öğleden\s+sonra|ikindi/.test(t)) part = 'akşam';
  else if (/(?:^|\s)sabah/.test(t)) part = 'sabah';
  else if (/(?:^|\s)öğle/.test(t)) part = 'öğle';
  else if (/(?:^|\s)akşam/.test(t)) part = 'akşam';
  else if (/(?:^|\s)gece/.test(t)) part = 'gece';

  let hour = -1;
  let minute = 0;
  let explicit24 = false;
  let m: RegExpExecArray | null;

  if ((m = /\b(\d{1,2})[:.](\d{2})\b/.exec(t))) {
    hour = +m[1];
    minute = +m[2];
    explicit24 = m[1].length === 2 && (m[1].startsWith('0') || hour >= 13);
  } else if ((m = new RegExp(`\\b(\\d{1,2})${SUFFIX}\\s+çeyrek\\s+geçe`).exec(t))) {
    hour = +m[1]; minute = 15;
  } else if ((m = new RegExp(`\\b(\\d{1,2})${SUFFIX}\\s+çeyrek\\s+kala`).exec(t))) {
    hour = +m[1] - 1; minute = 45;
  } else if ((m = new RegExp(`\\b(\\d{1,2})${SUFFIX}\\s+(\\d{1,2})\\s+geçe`).exec(t))) {
    hour = +m[1]; minute = +m[2];
  } else if ((m = new RegExp(`\\b(\\d{1,2})${SUFFIX}\\s+(\\d{1,2})\\s+kala`).exec(t))) {
    hour = +m[1] - 1; minute = 60 - +m[2];
  } else if ((m = /\b(\d{1,2})\s*buçuk/.exec(t))) {
    hour = +m[1]; minute = 30;
  } else if ((m = /\bsaat\s+(\d{1,2})\b/.exec(t))) {
    hour = +m[1];
  } else if ((m = /\b(\d{1,2})\s*['’]?\s*(?:d[ae]|t[ae]|y?[ae])\b/.exec(t))) {
    hour = +m[1];
  } else if (part && (m = new RegExp(`(?:^|\\s)(?:sabah|öğle[n]?|akşam|gece)\\s+(\\d{1,2})\\b`).exec(t))) {
    hour = +m[1];
  }

  if (hour < 0) return null;
    if (hour < 0) hour += 24;
  if (hour > 24 || minute > 59) return null;
  if (hour === 24) hour = 0;

  if (part === 'akşam' && hour < 12) hour += 12;
  else if (part === 'öğle' && hour <= 6) hour += 12;
  else if (part === 'gece') {
    if (hour === 12) hour = 0;
    else if (hour >= 6 && hour < 12) hour += 12;
  } else if (part === 'sabah' && hour === 12) hour = 0;

  const ambiguous = !part && !explicit24 && hour >= 1 && hour <= 12;
  return { hour, minute, dayOffset, ambiguous };
}

/** Saat tanımından bir sonraki gerçek zamanı hesaplar */
export function resolveClock(c: ClockSpec, now: Date): Date {
  const mk = (h: number) => {
    const d = new Date(now);
    d.setSeconds(0, 0);
    d.setDate(d.getDate() + c.dayOffset);
    d.setHours(h, c.minute);
    return d;
  };
  if (c.dayOffset > 0) return mk(c.hour);
  const candidates = c.ambiguous && c.hour < 12 ? [mk(c.hour), mk(c.hour + 12)] : [mk(c.hour)];
  const future = candidates.filter((d) => d.getTime() > now.getTime());
  if (future.length) return future.sort((a, b) => a.getTime() - b.getTime())[0];
  const d = mk(c.hour);
  d.setDate(d.getDate() + 1);
  return d;
}

function hasRelative(t: string): boolean {
  return /(sonra|içinde)(?=$|[\s,.!?])/.test(t);
}

/** Hatırlatma metnini zaman ifadelerinden arındırır */
export function cleanReminderText(raw: string): string {
  let t = ' ' + trLower(raw) + ' ';
  // JS'de \b yalnızca ASCII harfleri tanır; Türkçe için boşluk tabanlı sınır kullanılır.
  const W = "[\\wçğıöşüâîû'’:.]";
  const E = '(?=\\s)';
  const rx = (body: string) => new RegExp(`\\s(?:${body})${E}`, 'g');
  const patterns: RegExp[] = [
    rx('lütfen|jarvis|bana|beni|bize'),
    rx('yarın|bugün|öbür\\s*gün|ertesi\\s*gün'),
    rx('sabah|öğleden\\s+sonra|öğlen?|akşam|gece|ikindi'),
    rx(`saat\\s+${W}+(?:\\s+(?:buçuk${W}*|çeyrek\\s+${W}+))?`),
    rx(`(?:\\d+|yarım|çeyrek|bir|iki|üç|beş|on|yirmi|otuz|kırk|elli)\\s*(?:buçuk\\s*)?(?:saat|dakika|dk|saniye|sn)`),
    rx('sonra|içinde'),
    rx(`\\d{1,2}[:.]\\d{2}${W}*`),
    rx(`\\d{1,2}\\s*['’]?\\s*(?:de|da|te|ta|e|a|ye|ya)`),
    rx(`\\d{1,2}\\s*buçuk${W}*`),
    rx(`hatırlat${W}*|kur|ekle|için|diye`),
  ];
  for (const p of patterns) t = t.replace(p, ' ').replace(p, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  t = t.replace(/^(ve|da|de|,|:)\s+/, '').replace(/[,:]\s*$/, '');
  // "su içmeyi" → "su içmek"
  t = t.replace(/(m[ae])(y[ıi])$/, (_, a) => (a === 'ma' ? 'mak' : 'mek'));
  return t;
}

export function parseIntent(input: string, now: Date = new Date()): Intent | null {
  const raw = input.trim();
  if (!raw) return null;
  const t = trLower(raw).replace(/[.!?]+$/, '').trim();

  if (/^(sus|dur|kes|yeter|sessiz ol|tamam yeter|sus artık)$/.test(t)) return { kind: 'stop' };

  // --- Hatırlatıcı listesi / yeni hatırlatıcı (hatırla'dan önce) ---
  if (/hatırlatıcılar(ı|ım)/.test(t) && /(göster|listele|neler|oku|var)/.test(t)) return { kind: 'reminder_list' };
  if (/hatırlat/.test(t)) {
    const text = cleanReminderText(raw) || 'Hatırlatma';
    if (hasRelative(t)) {
      const s = parseDuration(t);
      if (s) return { kind: 'reminder', at: new Date(now.getTime() + s * 1000), text };
    }
    const c = parseClock(t);
    if (c) return { kind: 'reminder', at: resolveClock(c, now), text };
    const s = parseDuration(t);
    if (s) return { kind: 'reminder', at: new Date(now.getTime() + s * 1000), text };
    // zamanı yoksa LLM'e bırak
  }

  // --- Zamanlayıcı ---
  if (/(zamanlayıcı|sayaç|geri\s*sayım|kronometre)/.test(t) || (/(kur|başlat)$/.test(t) && /dakikalık|saniyelik|saatlik/.test(t))) {
    const s = parseDuration(t.replace(/(dakika|saniye|saat)lık/g, '$1'));
    if (s) return { kind: 'timer', seconds: s, label: 'JARVIS zamanlayıcı' };
  }

  // --- Alarm ---
  if (/(?:^|\s)alarm|uyandır/.test(t)) {
    if (hasRelative(t)) {
      const s = parseDuration(t);
      if (s) {
        const d = new Date(now.getTime() + s * 1000);
        return { kind: 'alarm', hour: d.getHours(), minute: d.getMinutes(), label: 'JARVIS' };
      }
    }
    const c = parseClock(t);
    if (c) {
      const d = resolveClock(c, now);
      return { kind: 'alarm', hour: d.getHours(), minute: d.getMinutes(), label: 'JARVIS' };
    }
  }

  // --- Notlar ---
  if (/notlar(ı|ım|ımı)?(?=$|[\s,.!?])/.test(t) && /(göster|listele|oku|neler|nelerdi|var mı)/.test(t)) return { kind: 'note_list' };
  let m: RegExpExecArray | null;
  if ((m = /^(?:(?:bir|şunu|bunu)\s+)?not\s+(?:al|et|ekle|yaz|kaydet)\s*[:,\-–]?\s*(.+)$/i.exec(raw.trim()))) {
    return { kind: 'note_add', text: m[1].trim() };
  }
  if ((m = /^(.+?)\s*[,:]?\s+(?:diye\s+)?not\s+(?:al|et|ekle|yaz)$/i.exec(raw.trim().replace(/[.!]+$/, '')))) {
    return { kind: 'note_add', text: m[1].replace(/^(şunu|bunu)\s+/i, '').trim() };
  }

  // --- Hafıza ---
  if (/(hakkımda|benim hakkımda)\s+ne(ler)?\s+(biliyorsun|hatırlıyorsun)|neleri\s+hatırlıyorsun|hafızanda\s+ne/.test(t)) {
    return { kind: 'memory_list' };
  }
  if ((m = /^(?:bunu\s+|şunu\s+)?(?:hatırla|aklında\s+tut|unutma)\s*[:,\-–]\s*(.+)$/i.exec(raw.trim()))) {
    return { kind: 'memory_save', fact: m[1].trim() };
  }
  if ((m = /^(.+?)\s+(?:olduğunu\s+)?(?:hatırla|unutma|aklında\s+tut)$/i.exec(raw.trim().replace(/[.!]+$/, '')))) {
    return { kind: 'memory_save', fact: m[1].trim() };
  }

  // --- Fener ---
  if (/(el\s+)?fener|flaş/.test(t) && /(aç|yak|kapat|söndür)/.test(t)) {
    return { kind: 'flashlight', on: !/(kapat|söndür)/.test(t) };
  }

  // --- Ayarlar ---
  if (/ayarlar/.test(t) && /(aç|göster|git)/.test(t)) {
    const panel: SettingsPanel = /wi-?fi|kablosuz|internet/.test(t)
      ? 'wifi'
      : /bluetooth|blutut/.test(t)
        ? 'bluetooth'
        : /ekran|parlaklık/.test(t)
          ? 'display'
          : /(?:^|\s)ses/.test(t)
            ? 'sound'
            : /pil|batarya/.test(t)
              ? 'battery'
              : /konum|gps/.test(t)
                ? 'location'
                : 'general';
    return { kind: 'open_settings', panel };
  }

  // --- Saat / tarih ---
  if (/saat\s+kaç|saati\s+söyle/.test(t)) return { kind: 'time' };
  if (/ayın\s+kaçı|bugün\s+(günlerden\s+)?ne|tarih\s+(ne|kaç)|bugünün\s+tarihi|hangi\s+gündeyiz/.test(t)) return { kind: 'date' };

  // --- Sistem bilgisi ---
  const askLike = /(durum|ne kadar|kaç|yüzde|göster|nedir|söyle|rapor|bilgi|kontrol|ne\s*durumda|\?)/.test(t) || t.split(' ').length <= 3;
  if (/sistem\s+(durumu|raporu|bilgi)|tanılama|durum\s+raporu|cihaz\s+durumu/.test(t)) return { kind: 'system', aspect: 'all' };
  if (askLike) {
    if (/(?:^|\s)(pil|batarya|şarj)/.test(t)) return { kind: 'system', aspect: 'battery' };
    if (/(?:^|\s)(ram|bellek)/.test(t)) return { kind: 'system', aspect: 'ram' };
    if (/depolama|boş\s+alan|disk|hafıza\s+alanı/.test(t)) return { kind: 'system', aspect: 'storage' };
    if (/işlemci|\bcpu/.test(t)) return { kind: 'system', aspect: 'cpu' };
    if (/sıcaklık|(?:^|\s)ısı/.test(t)) return { kind: 'system', aspect: 'temperature' };
  }

  // --- Uygulama aç ---
  if ((m = /^(?:jarvis[, ]+)?(.+?)\s+(?:uygulamasını\s+|uygulaması\s+)?(?:aç|başlat|çalıştır)(?:\s+lütfen)?$/.exec(t))) {
    const words = m[1].replace(/^(bana\s+|lütfen\s+)/, '').trim().split(/\s+/);
    if (words.length <= 4) {
      words[words.length - 1] = stripAccusative(words[words.length - 1]);
      return { kind: 'open_app', query: words.join(' ') };
    }
  }

  return null;
}

export function formatClock(h: number, m: number): string {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} saat`);
  if (m) parts.push(`${m} dakika`);
  if (s) parts.push(`${s} saniye`);
  return parts.join(' ') || '0 saniye';
}
