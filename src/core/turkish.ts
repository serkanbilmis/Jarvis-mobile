/** Türkçe metin yardımcıları (Hermes'te Intl'e güvenmeden) */

export function trLower(s: string): string {
  return s.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
}

export function trUpperFirst(s: string): string {
  if (!s) return s;
  const c = s[0] === 'i' ? 'İ' : s[0] === 'ı' ? 'I' : s[0].toUpperCase();
  return c + s.slice(1);
}

/** Aksanları katlar: eşleştirme için (ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u) */
export function foldTr(s: string): string {
  return trLower(s)
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u');
}

/** Eşleştirme anahtarı: katlanmış, yalnızca harf/rakam/boşluk */
export function matchKey(s: string): string {
  return foldTr(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const UNITS: Record<string, number> = {
  bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9,
};
const TENS: Record<string, number> = {
  on: 10, yirmi: 20, otuz: 30, kırk: 40, elli: 50,
};

/**
 * Yazıyla sayıları rakama çevirir: "yedi buçuk" → "7 buçuk", "on beş dakika" → "15 dakika".
 * Ekleri korur: "yedide" → "7de", "sekize" → "8e".
 */
export function wordsToDigits(input: string): string {
  const unitAlt = Object.keys(UNITS).join('|');
  const tensAlt = Object.keys(TENS).join('|');
  // onlar + birler (ör. "yirmi beş"), ardından tek başına onlar / birler
  const re = new RegExp(
    `(^|[\\s'’])(?:(${tensAlt})\\s+(${unitAlt})|(${tensAlt})|(${unitAlt}))(?=$|[\\s'’.,!?]|(?:da|de|ta|te|a|e|ya|ye|dan|den|tan|ten|ar|er|şar|şer)(?=$|[\\s'’.,!?]))`,
    'g',
  );
  return input.replace(re, (_m, pre, t1, u1, t2, u2) => {
    let n = 0;
    if (t1) n = TENS[t1] + UNITS[u1];
    else if (t2) n = TENS[t2];
    else if (u2) n = UNITS[u2];
    return `${pre}${n}`;
  });
}

/** İki dizgi arasındaki Levenshtein uzaklığı */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Türkçe ünlü uyumuna göre "-(y)ı/i/u/ü" belirtme ekini atar: "kamerayı" → "kamera" */
export function stripAccusative(word: string): string {
  let w = word.replace(/['’](y?[ıiuü]|n[ıiuü]|y?[ae]|n[ae])$/i, '');
  if (w !== word) return w;
  // İyelik + belirtme: "makinesini" → "makine", "telefonunu" → "telefon"
  if (/s[ıiuü]n[ıiuü]$/.test(w) && w.length > 6) return w.slice(0, -4);
  if (/[^aeıioöuü][ıiuü]n[ıiuü]$/.test(w) && w.length > 6) return w.slice(0, -3);
  // Kesme işaretsiz: "kamerayı", "galeriyi", "müziği" (ğ→k), "haritayı"
  if (/[aeıioöuü]y[ıiuü]$/.test(w) && w.length > 4) return w.slice(0, -2);
  if (/ğ[ıiuü]$/.test(w) && w.length > 4) return w.slice(0, -2) + 'k';
  if (/[^aeıioöuü][ıiuü]$/.test(w) && w.length > 5) return w.slice(0, -1);
  return w;
}
