/**
 * LLM çıktısını seslendirmeye hazırlar: <think> bloklarını ayıklar, markdown'ı temizler,
 * akış halindeki metni cümlelere böler (ilk cümle hazır olur olmaz seslendirme başlar).
 */

/**
 * Whisper'ın sessizlikte ürettiği bilinen "halüsinasyonları" ve etiketleri temizler
 * (ör. "[Müzik]", "Altyazı M.K.", "İzlediğiniz için teşekkürler").
 */
export function cleanTranscript(text: string): string {
  const t = text
    .replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ')
    .replace(/altyaz[ıi]\s*m\.?\s*k\.?/gi, ' ')
    .replace(/([İIi]zlediğiniz|[Dd]inlediğiniz) için teşekkür\S*/g, ' ')
    .replace(/abone ol\S*( ve beğen\S*)?/gi, ' ')
    .replace(/♪+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /^[\s.,!?…-]*$/.test(t) ? '' : t;
}

/** <think>…</think> akıl yürütme bloklarını kaldırır (kapanmamış blok dahil). */
export function stripThinking(text: string): string {
  let t = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const open = t.indexOf('<think>');
  if (open >= 0) t = t.slice(0, open);
  return t.replace(/^\s+/, '');
}

const ABBREVIATIONS = ['dr', 'prof', 'doç', 'sn', 'vb', 'vs', 'örn', 'bkz', 'yy', 'no', 'av', 'mr', 'st'];

/** Markdown ve konuşmada anlamsız kalan sembolleri temizler. */
export function toSpeakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' kod bloğu ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    .replace(/https?:\/\/\S+/g, 'bağlantı')
    .replace(/%(\d+)/g, 'yüzde $1')
    .replace(/(\d+)\s?°C/g, '$1 derece')
    .replace(/(\d+)\s?GB/g, '$1 gigabayt')
    .replace(/(\d+)\s?MB/g, '$1 megabayt')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Akış (stream) halinde gelen metinden tamamlanmış cümleleri çıkaran tampon.
 * `push` her yeni token parçasıyla çağrılır, tamamlanan cümleleri döndürür.
 */
export class SentenceStreamer {
  private buf = '';
  private minChars: number;

  constructor(minChars = 24) {
    this.minChars = minChars;
  }

  push(chunk: string): string[] {
    this.buf += chunk;
    const out: string[] = [];
    let idx: number;
    while ((idx = this.findBoundary(this.buf)) >= 0) {
      const sentence = this.buf.slice(0, idx + 1).trim();
      this.buf = this.buf.slice(idx + 1);
      if (sentence) out.push(sentence);
    }
    return out;
  }

  flush(): string[] {
    const rest = this.buf.trim();
    this.buf = '';
    return rest ? [rest] : [];
  }

  private findBoundary(s: string): number {
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      const next = s[i + 1];
      if (ch === '\n' && i >= this.minChars / 2) return i;
      if ((ch === '.' || ch === '!' || ch === '?' || ch === '…' || ch === ':' || ch === ';') && next !== undefined) {
        if (!/\s/.test(next)) continue;
        if (ch === '.') {
          // 3.5 gibi sayılar ve kısaltmalar cümle sonu değildir
          const before = s.slice(0, i).split(/\s/).pop() ?? '';
          if (/\d$/.test(before) && /\d/.test(s[i + 2] ?? '')) continue;
          if (ABBREVIATIONS.includes(before.toLowerCase())) continue;
        }
        if ((ch === ':' || ch === ';') && i < this.minChars) continue;
        if (i + 1 < this.minChars / 2 && ch !== '!' && ch !== '?') continue;
        return i;
      }
    }
    return -1;
  }
}
