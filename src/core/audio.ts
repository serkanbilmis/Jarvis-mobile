/** Ses yardımcıları: base64 ↔ bayt, PCM16 → WAV, ses seviyesi (RMS). Saf JS, test edilebilir. */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = (() => {
  const t = new Int16Array(256).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  t['-'.charCodeAt(0)] = 62;
  t['_'.charCodeAt(0)] = 63;
  return t;
})();

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/\-_]/g, '');
  const len = Math.floor((clean.length * 3) / 4);
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64_LOOKUP[clean.charCodeAt(i)];
    const b = B64_LOOKUP[clean.charCodeAt(i + 1)];
    const c = i + 2 < clean.length ? B64_LOOKUP[clean.charCodeAt(i + 2)] : -1;
    const d = i + 3 < clean.length ? B64_LOOKUP[clean.charCodeAt(i + 3)] : -1;
    const n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    if (o < len) out[o++] = (n >> 16) & 0xff;
    if (c >= 0 && o < len) out[o++] = (n >> 8) & 0xff;
    if (d >= 0 && o < len) out[o++] = n & 0xff;
  }
  return out.subarray(0, o);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '==';
  } else if (rem === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
  }
  return out;
}

/** Küçük-endian 16 bit PCM baytlarını Int16 örneklere çevirir. */
export function bytesToInt16(bytes: Uint8Array): Int16Array {
  const n = Math.floor(bytes.length / 2);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const v = bytes[2 * i] | (bytes[2 * i + 1] << 8);
    out[i] = v >= 0x8000 ? v - 0x10000 : v;
  }
  return out;
}

export function floatToInt16(samples: ArrayLike<number>): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

/** Mono PCM16 örneklerinden tam bir WAV dosyası (başlık dahil) üretir. */
export function encodeWav(samples: Int16Array, sampleRate: number): Uint8Array {
  const dataLen = samples.length * 2;
  const buf = new Uint8Array(44 + dataLen);
  const view = new DataView(buf.buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM alt blok boyutu
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bayt/sn
  view.setUint16(32, 2, true); // blok hizalama
  view.setUint16(34, 16, true); // bit derinliği
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i], true);
  return buf;
}

/** Parçaları tek bir Int16Array'de birleştirir. */
export function concatInt16(chunks: Int16Array[]): Int16Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Int16Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** 0..1 arası algısal ses seviyesi (animasyonlar için). */
export function levelFromInt16(samples: Int16Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / samples.length) / 32768;
  // dB ölçeğine dönüştür: -50 dB → 0, 0 dB → 1
  const db = 20 * Math.log10(rms + 1e-9);
  return Math.max(0, Math.min(1, (db + 50) / 50));
}

/** TTS çıktısının zaman içindeki seviye zarfı (reaktörün konuşurken nabız atması için). */
export function envelope(samples: ArrayLike<number>, sampleRate: number, fps = 30): number[] {
  const step = Math.max(1, Math.floor(sampleRate / fps));
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += step) {
    let sum = 0;
    const end = Math.min(samples.length, i + step);
    for (let j = i; j < end; j++) sum += samples[j] * samples[j];
    const rms = Math.sqrt(sum / (end - i));
    const db = 20 * Math.log10(rms + 1e-9);
    out.push(Math.max(0, Math.min(1, (db + 45) / 45)));
  }
  return out;
}

/** Basit enerji tabanlı sessizlik algılayıcı: konuşma bittiğinde kaydı otomatik durdurmak için. */
export class SilenceDetector {
  private speechMs = 0;
  private silenceMs = 0;
  private threshold: number;
  private minSpeechMs: number;
  private endSilenceMs: number;

  constructor(threshold = 0.32, minSpeechMs = 300, endSilenceMs = 1200) {
    this.threshold = threshold;
    this.minSpeechMs = minSpeechMs;
    this.endSilenceMs = endSilenceMs;
  }

  /** Konuşma bittiyse true döner. */
  push(level: number, chunkMs: number): boolean {
    if (level >= this.threshold) {
      this.speechMs += chunkMs;
      this.silenceMs = 0;
    } else if (this.speechMs >= this.minSpeechMs) {
      this.silenceMs += chunkMs;
    }
    return this.speechMs >= this.minSpeechMs && this.silenceMs >= this.endSilenceMs;
  }

  get heardSpeech(): boolean {
    return this.speechMs >= this.minSpeechMs;
  }
}
