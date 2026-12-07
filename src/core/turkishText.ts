/** Türkçe metin yardımcıları: küçük harfe çevirme, sadeleştirme, sayı kelimeleri. */

/** Yerel ayardan bağımsız Türkçe küçük harf (I → ı, İ → i). */
export function trLower(s: string): string {
  return s.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
}

export function trUpperFirst(s: string): string {
  if (!s) return s;
  const first = s[0] === 'i' ? 'İ' : s[0] === 'ı' ? 'I' : s[0].toUpperCase();
  return first + s.slice(1);
}

/** Aksanları kaldırır ve yalnız harf/rakam bırakır: "WhatsApp'ı" → "whatsappi". */
export function fold(s: string): string {
  return trLower(s)
    .replace(/ç/g, 'c')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/[^a-z0-9]/g, '');
}

/** Konuşma metnini komut ayrıştırma için sadeleştirir (noktalama, fazla boşluk). */
export function normalizeUtterance(s: string): string {
  return trLower(s)
    .replace(/[’`´]/g, "'")
    .replace(/[“”"!?,;]+/g, ' ')
    .replace(/\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const UNITS: Record<string, number> = {
  sıfır: 0,
  bir: 1,
  iki: 2,
  üç: 3,
  dört: 4,
  beş: 5,
  altı: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
};
const TENS: Record<string, number> = {
  on: 10,
  yirmi: 20,
  otuz: 30,
  kırk: 40,
  elli: 50,
  altmış: 60,
  yetmiş: 70,
  seksen: 80,
  doksan: 90,
};

/** Ekli sayı kelimesini köke indirir: "yediye" → "yedi", "üçte" → "üç", "onda" → "on". */
function numberStem(word: string): string | null {
  const all = [...Object.keys(UNITS), ...Object.keys(TENS)].sort((a, b) => b.length - a.length);
  for (const k of all) {
    if (word === k) return k;
    if (word.startsWith(k) && /^('?(?:y?[ıiuü]|y?[ae]|[dt][ae]|n?[ıiuü]n|[dt][ae]n|y?[ıiuü]?z))$/.test(word.slice(k.length))) {
      return k;
    }
  }
  return null;
}

/**
 * "yirmi beş" → 25, "on iki" → 12, "7" → 7. Tanınmazsa null döner.
 * Ayrıca kaç kelime tüketildiğini döndürür.
 */
export function parseNumberWords(words: string[], start = 0): { value: number; used: number } | null {
  const w0 = words[start];
  if (w0 === undefined) return null;
  const digit = /^(\d+)/.exec(w0);
  if (digit) return { value: parseInt(digit[1], 10), used: 1 };
  if (w0 === 'yarım') return { value: 0.5, used: 1 };
  const s0 = numberStem(w0);
  if (!s0) return null;
  if (s0 in TENS) {
    const s1 = words[start + 1] !== undefined ? numberStem(words[start + 1]) : null;
    if (s1 && s1 in UNITS && s1 !== 'sıfır' && w0 === s0) {
      return { value: TENS[s0] + UNITS[s1], used: 2 };
    }
    return { value: TENS[s0], used: 1 };
  }
  return { value: UNITS[s0], used: 1 };
}

/** Basit Levenshtein mesafesi (uygulama adı eşleştirme için). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
