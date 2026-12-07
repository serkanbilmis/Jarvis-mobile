/**
 * Akış halindeki LLM çıktısını cümlelere böler; böylece JARVIS ilk cümle
 * hazır olur olmaz konuşmaya başlar (algılanan gecikme düşer).
 */
export class SentenceStream {
  private buf = '';

  /** Yeni metin ekler, tamamlanmış cümleleri döndürür */
  push(text: string): string[] {
    this.buf += text;
    const out: string[] = [];
    // Cümle sonu: . ! ? … veya satır sonu; ardından boşluk. "Dr." "vb." gibi kısaltmaları atla
    const re = /([\s\S]*?[.!?…]+|[\s\S]*?\n)(?=\s|$)/g;
    let consumed = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(this.buf))) {
      if (!m[0]) { re.lastIndex++; continue; }
      const end = m.index + m[0].length;
      if (end >= this.buf.length) break; // sonrası henüz gelmedi
      const piece = this.buf.slice(consumed, end).trim();
      if (/\b(dr|prof|vb|vs|bkz|sn|no|örn)\.$/i.test(piece) || /\d\.$/.test(piece)) continue;
      if (piece.length >= 2) out.push(piece);
      consumed = end;
    }
    this.buf = this.buf.slice(consumed);
    return out;
  }

  /** Kalan metni verir */
  flush(): string | null {
    const rest = this.buf.trim();
    this.buf = '';
    return rest.length ? rest : null;
  }
}

/** TTS için metni temizler: markdown, emoji ve kod bloklarını kaldırır */
export function cleanForSpeech(s: string): string {
  return s
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_#`>|~]/g, '')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}
