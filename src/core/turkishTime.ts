/**
 * Türkçe zaman ifadelerini ayrıştırır:
 *  - Süre: "10 dakika sonra", "bir buçuk saat sonra", "yarım saat", "1 saat 20 dakika"
 *  - Saat: "7'de", "saat 7", "07:30", "7.30'da", "yedi buçukta", "8'e çeyrek kala", "7'yi 10 geçe"
 *  - Gün: "bugün", "yarın", "yarından sonra", "öbür gün", "cuma", "pazartesiye"
 *  - Dilim: "sabah", "öğlen", "öğleden sonra", "akşam", "gece"
 * Tüm fonksiyonlar `now` parametresi alır; böylece test edilebilir.
 */
import { parseNumberWords } from './turkishText';

const UNIT_SECONDS: [string, number][] = [
  ['saniye', 1],
  ['sn', 1],
  ['dakika', 60],
  ['dk', 60],
  ['saat', 3600],
  ['gün', 86400],
  ['hafta', 604800],
];

function unitOf(word: string | undefined): number | null {
  if (!word) return null;
  for (const [stem, sec] of UNIT_SECONDS) {
    if (word === stem) return sec;
    // dakikalık, dakikaya, saatlik, günlük, dakikada, haftaya
    if (stem.length > 2 && word.startsWith(stem) && word.length - stem.length <= 4) return sec;
  }
  return null;
}

export interface DurationMatch {
  seconds: number;
  /** Kelime dizinleri [start, end) */
  start: number;
  end: number;
}

/** Metindeki ilk süre ifadesini bulur ("1 saat 30 dakika", "yarım saat", "iki buçuk dakika"). */
export function parseDuration(text: string): DurationMatch | null {
  const words = text.split(' ').filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    let j = i;
    let total = 0;
    let matched = false;
    while (j < words.length) {
      const num = parseNumberWords(words, j);
      let value: number;
      let k: number;
      if (num) {
        value = num.value;
        k = j + num.used;
      } else if (matched) {
        break;
      } else {
        break;
      }
      if (words[k] === 'buçuk') {
        value += 0.5;
        k += 1;
      }
      const unit = unitOf(words[k]);
      if (unit == null) {
        // "yarım saat" → number=0.5 then unit; "bir buçuk saat" handled above
        break;
      }
      total += value * unit;
      k += 1;
      // "1 saat buçuk" gibi kullanım
      if (words[k] === 'buçuk' && unit >= 60) {
        total += 0.5 * unit;
        k += 1;
      }
      matched = true;
      j = k;
      if (words[j] === 've') j += 1;
    }
    if (matched && total > 0) {
      return { seconds: Math.round(total), start: i, end: j };
    }
  }
  return null;
}

type Period = 'sabah' | 'öğle' | 'öğleden sonra' | 'akşam' | 'gece';

const PERIOD_DEFAULT_HOUR: Record<Period, number> = {
  sabah: 9,
  öğle: 12,
  'öğleden sonra': 15,
  akşam: 20,
  gece: 22,
};

function findPeriod(text: string): Period | null {
  if (/(?:^|\s)öğleden sonra(?=\s|$)/.test(text)) return 'öğleden sonra';
  if (/(?:^|\s)(öğle|öğlen|öğleyin)/.test(text)) return 'öğle';
  if (/(?:^|\s)sabah/.test(text)) return 'sabah';
  if (/(?:^|\s)(akşam|ikindi)/.test(text)) return 'akşam';
  if (/(?:^|\s)gece/.test(text)) return 'gece';
  return null;
}

const WEEKDAYS: [string, number][] = [
  ['pazartesi', 1],
  ['salı', 2],
  ['çarşamba', 3],
  ['perşembe', 4],
  ['cumartesi', 6],
  ['cuma', 5],
  ['pazar', 0],
];

interface DayMatch {
  offsetDays?: number;
  weekday?: number;
}

function findDay(text: string): DayMatch | null {
  if (/(?:^|\s)(yarından sonra|öbür gün|öbürgün)(?=\s|$)/.test(text)) return { offsetDays: 2 };
  if (/(?:^|\s)yarın/.test(text)) return { offsetDays: 1 };
  if (/(?:^|\s)bugün/.test(text) || /(?:^|\s)bu (akşam|sabah|gece)/.test(text)) return { offsetDays: 0 };
  for (const [name, wd] of WEEKDAYS) {
    const re = new RegExp(`(?:^|\\s)${name}(?:'?(?:y?[ae]|y?[ıi]|g[üu]n[üu]))?(?=\\s|$)`);
    if (re.test(text)) {
      // "cumartesi" içinde "cuma" eşleşmesini engelle
      if (name === 'cuma' && /(?:^|\s)cumartesi/.test(text)) continue;
      if (name === 'pazar' && /(?:^|\s)pazartesi/.test(text)) continue;
      return { weekday: wd };
    }
  }
  return null;
}

export interface ClockMatch {
  hour: number;
  minute: number;
}

const LOC = "(?:'?(?:d[ae]|t[ae]|y?[ae]|y?[ıiuü]|d[ae]n))?";

/** Metindeki saat ifadesini çıkarır. Saat 0-23, dakika 0-59. */
export function parseClock(text: string): ClockMatch | null {
  let m: RegExpExecArray | null;

  // 07:30, 7.30'da, 19:05
  m = new RegExp(`(?:^|\\s)(?:saat\\s+)?(\\d{1,2})[:.](\\d{2})${LOC}(?=\\s|$)`).exec(text);
  if (m) return valid(+m[1], +m[2]);

  // 8'e çeyrek kala / 8'e 10 kala
  m = /(?:^|\s)(?:saat\s+)?(\S+?)'?(?:y?[ae]) (çeyrek|\S+) kala/.exec(text);
  if (m) {
    const h = wordOrDigit(m[1]);
    const mins = m[2] === 'çeyrek' ? 15 : wordOrDigit(m[2]);
    if (h != null && mins != null && mins < 60) return valid(h === 0 ? 23 : h - 1, 60 - mins);
  }

  // 7'yi çeyrek geçe / 7'yi 10 geçe
  m = /(?:^|\s)(?:saat\s+)?(\S+?)'?(?:y?[ıiuü]) (çeyrek|\S+) geçe/.exec(text);
  if (m) {
    const h = wordOrDigit(m[1]);
    const mins = m[2] === 'çeyrek' ? 15 : wordOrDigit(m[2]);
    if (h != null && mins != null && mins < 60) return valid(h, mins);
  }

  // 7 buçukta / yedi buçukta / saat 7 buçuk
  m = /(?:^|\s)(?:saat\s+)?(\S+(?: \S+)?) buçu(?:k|ğ)\S*/.exec(text);
  if (m) {
    const parts = m[1].split(' ');
    // "on bir buçuk" veya "saat 7 buçuk": son 1-2 kelimeyi dene
    for (const cand of [parts.slice(-2), parts.slice(-1)]) {
      const n = parseNumberWords(cand, 0);
      if (n && n.used === cand.length && Number.isInteger(n.value) && n.value <= 24) {
        // "1 saat buçuk" bir süredir, saat değildir
        if (/(?:^|\s)saat buçuk/.test(text)) break;
        return valid(n.value, 30);
      }
    }
  }

  // saat 7 / saat yedide / saat on ikide
  m = /(?:^|\s)saat (\S+(?: \S+)?)/.exec(text);
  if (m) {
    const words = m[1].split(' ');
    const n = parseNumberWords(words, 0);
    if (n && Number.isInteger(n.value) && n.value <= 24) {
      // "saat 7 sonra" gibi süre ifadesini saatle karıştırma
      if (!/^\d+$/.test(words[0]) || !/(sonra|içinde)/.test(words[1] ?? '')) return valid(n.value, 0);
    }
  }

  // 7'de, 9da, 8'e, 10'a (yalnızca rakam + yer/yön eki)
  m = /(?:^|\s)(\d{1,2})'?(?:d[ae]|t[ae]|y[ae])(?=\s|$)/.exec(text);
  if (m) return valid(+m[1], 0);
  m = /(?:^|\s)(\d{1,2})'(?:[ae])(?=\s|$)/.exec(text);
  if (m) return valid(+m[1], 0);

  return null;
}

function wordOrDigit(w: string): number | null {
  const clean = w.replace(/'.*$/, '');
  if (/^\d+$/.test(clean)) return +clean;
  const n = parseNumberWords([w], 0);
  return n && Number.isInteger(n.value) ? n.value : null;
}

function valid(h: number, m: number): ClockMatch | null {
  if (h < 0 || h > 24 || m < 0 || m > 59) return null;
  return { hour: h === 24 ? 0 : h, minute: m };
}

function applyPeriod(hour: number, period: Period | null): number {
  if (!period) return hour;
  if (period === 'akşam' || period === 'öğleden sonra') return hour < 12 ? hour + 12 : hour;
  if (period === 'öğle') return hour >= 1 && hour <= 5 ? hour + 12 : hour;
  if (period === 'gece') {
    if (hour === 12) return 0;
    return hour >= 6 && hour < 12 ? hour + 12 : hour;
  }
  // sabah
  return hour === 12 ? 0 : hour;
}

export interface WhenResult {
  date: Date;
  kind: 'relative' | 'absolute';
  /** Kullanıcı saat söylemediyse true (ör. "yarın hatırlat"). */
  defaulted: boolean;
}

function atTime(base: Date, hour: number, minute: number): Date {
  const d = new Date(base.getTime());
  d.setHours(hour, minute, 0, 0);
  return d;
}

function addDays(d: Date, days: number): Date {
  const r = new Date(d.getTime());
  r.setDate(r.getDate() + days);
  return r;
}

/**
 * Bir hatırlatıcı/etkinlik için hedef zamanı hesaplar. Bulunamazsa null.
 */
export function parseWhen(text: string, now: Date): WhenResult | null {
  // 1) Göreli süre: "... sonra" / "... içinde"
  const dur = parseDuration(text);
  if (dur) {
    const after = text.split(' ').slice(dur.end, dur.end + 2).join(' ');
    if (/^(sonra|içinde|geçince)/.test(after)) {
      return { date: new Date(now.getTime() + dur.seconds * 1000), kind: 'relative', defaulted: false };
    }
  }

  const clock = parseClock(text);
  const period = findPeriod(text);
  const day = findDay(text);
  if (!clock && !period && !day) return null;

  let base = new Date(now.getTime());
  if (day?.offsetDays != null) base = addDays(now, day.offsetDays);
  if (day?.weekday != null) {
    let diff = (day.weekday - now.getDay() + 7) % 7;
    if (diff === 0) diff = 7; // "cuma" denince bugünse gelecek hafta
    base = addDays(now, diff);
  }

  let hour: number;
  let minute = 0;
  let defaulted = false;
  if (clock) {
    hour = applyPeriod(clock.hour, period);
    minute = clock.minute;
  } else {
    hour = PERIOD_DEFAULT_HOUR[period ?? 'sabah'];
    defaulted = true;
  }

  let date = atTime(base, hour, minute);
  const explicitDay = !!day && !(day.offsetDays === 0 && !clock);
  if (date.getTime() <= now.getTime()) {
    if (!explicitDay && clock && !period && clock.hour < 12 && atTime(base, clock.hour + 12, minute) > now) {
      // "7'de hatırlat" saat 15:00'te söylendiyse → 19:00
      date = atTime(base, clock.hour + 12, minute);
    } else if (!day || day.offsetDays === 0) {
      date = addDays(date, 1);
    }
  }
  return { date, kind: 'absolute', defaulted };
}

/** Alarm için saat:dakika (Android saat uygulaması 24 saat formatı ister). */
export function parseAlarmTime(text: string): ClockMatch | null {
  const clock = parseClock(text);
  if (!clock) return null;
  const period = findPeriod(text);
  return { hour: applyPeriod(clock.hour, period), minute: clock.minute };
}

/** Metinden zaman ifadelerini temizler (hatırlatıcı metnini çıkarmak için). */
export function stripTimePhrases(text: string): string {
  let t = ` ${text} `;
  const dur = parseDuration(text);
  if (dur) {
    const words = text.split(' ');
    const end = /^(sonra|içinde|geçince)$/.test(words[dur.end] ?? '') ? dur.end + 1 : dur.end;
    t = ` ${[...words.slice(0, dur.start), ...words.slice(end)].join(' ')} `;
  }
  const patterns = [
    /\s(?:saat\s+)?\d{1,2}[:.]\d{2}'?\S*/g,
    /\s(?:saat\s+)?\S+'?(?:y?[ae]) (?:çeyrek|\S+) kala/g,
    /\s(?:saat\s+)?\S+'?(?:y?[ıiuü]) (?:çeyrek|\S+) geçe/g,
    /\s(?:saat\s+)?(?:\S+ )?\S+ buçu(?:k|ğ)\S*/g,
    /\ssaat \S+(?=\s)/g,
    /\s\d{1,2}'?(?:d[ae]|t[ae]|y[ae]|[ae])(?=\s)/g,
    /\s(?:yarından sonra|öbür gün|öbürgün|yarın\S*|bugün\S*|bu)(?=\s)/g,
    /\s(?:sabah|öğleden sonra|öğle\S*|akşam\S*|gece\S*|ikindi\S*)(?=\s)/g,
    /\s(?:pazartesi|salı|çarşamba|perşembe|cumartesi|cuma|pazar)\S*(?: günü)?(?=\s)/g,
  ];
  for (const p of patterns) t = t.replace(p, ' ');
  return t.replace(/\s+/g, ' ').trim();
}
