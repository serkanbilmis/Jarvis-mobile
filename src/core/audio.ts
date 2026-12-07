/**
 * Ses yardımcıları: base64 PCM çözme, seviye (RMS) ölçümü, enerji tabanlı
 * konuşma sonu algılama ve WAV kodlama. Saf TypeScript, testlerle doğrulanır.
 */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = (() => {
  const t = new Uint8Array(256).fill(255);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64_LOOKUP[clean.charCodeAt(i)];
    const b = B64_LOOKUP[clean.charCodeAt(i + 1)];
    const c = i + 2 < clean.length ? B64_LOOKUP[clean.charCodeAt(i + 2)] : 0;
    const d = i + 3 < clean.length ? B64_LOOKUP[clean.charCodeAt(i + 3)] : 0;
    const n = (a << 18) | (b << 12) | ((c & 63) << 6) | (d & 63);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length && i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (o < out.length && i + 3 < clean.length) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] << 16;
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '==';
  } else if (rem === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
  }
  return s;
}

/** 16-bit little-endian PCM baytlarından Int16Array */
export function bytesToInt16(bytes: Uint8Array): Int16Array {
  const n = bytes.length >> 1;
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const v = bytes[2 * i] | (bytes[2 * i + 1] << 8);
    out[i] = v >= 0x8000 ? v - 0x10000 : v;
  }
  return out;
}

/** 0..1 arası seviye (RMS, hafif logaritmik ölçek: animasyon için) */
export function levelFromInt16(samples: Int16Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / samples.length) / 32768;
  return rmsToLevel(rms);
}

export function levelFromFloat(samples: ArrayLike<number>, start = 0, end = samples.length): number {
  const n = Math.max(0, end - start);
  if (!n) return 0;
  let sum = 0;
  for (let i = start; i < end; i++) sum += samples[i] * samples[i];
  return rmsToLevel(Math.sqrt(sum / n));
}

export function rmsToLevel(rms: number): number {
  if (rms <= 0.0005) return 0;
  const db = 20 * Math.log10(rms); // -66 .. 0
  return Math.max(0, Math.min(1, (db + 55) / 50));
}

/** Konuşma eğrisi: TTS çalarken halkaları sese göre oynatmak için (ör. 30 fps) */
export function envelope(samples: ArrayLike<number>, sampleRate: number, fps = 30): number[] {
  const step = Math.max(1, Math.floor(sampleRate / fps));
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += step) {
    out.push(levelFromFloat(samples, i, Math.min(samples.length, i + step)));
  }
  return out;
}

export interface EndpointerOptions {
  /** Konuşma sayılacak seviye eşiği (0..1) */
  speechLevel: number;
  /** Bu kadar ms sessizlikten sonra konuşma bitti sayılır */
  silenceMs: number;
  /** Hiç konuşma yoksa bu kadar ms sonra vazgeç */
  noSpeechTimeoutMs: number;
  /** Azami kayıt süresi */
  maxMs: number;
}

export const DEFAULT_ENDPOINTER: EndpointerOptions = {
  speechLevel: 0.28,
  silenceMs: 1100,
  noSpeechTimeoutMs: 6000,
  maxMs: 30000,
};

export type EndpointState = 'waiting' | 'speaking' | 'done' | 'timeout';

/**
 * Basit enerji tabanlı konuşma sonu algılayıcı. Gürültü tabanını uyarlamalı
 * izler; böylece sessiz ve gürültülü ortamlarda da çalışır.
 */
export class Endpointer {
  private elapsed = 0;
  private lastSpeech = -1;
  private heardSpeech = false;
  private noiseFloor = 0.12;
  constructor(private o: EndpointerOptions = DEFAULT_ENDPOINTER) {}

  get speechDetected(): boolean {
    return this.heardSpeech;
  }

  push(level: number, chunkMs: number): EndpointState {
    this.elapsed += chunkMs;
    const threshold = Math.max(this.o.speechLevel, this.noiseFloor + 0.12);
    if (level >= threshold) {
      this.heardSpeech = true;
      this.lastSpeech = this.elapsed;
    } else {
      // gürültü tabanını yavaşça izle
      this.noiseFloor = this.noiseFloor * 0.95 + level * 0.05;
    }
    if (this.elapsed >= this.o.maxMs) return this.heardSpeech ? 'done' : 'timeout';
    if (!this.heardSpeech) return this.elapsed >= this.o.noSpeechTimeoutMs ? 'timeout' : 'waiting';
    return this.elapsed - this.lastSpeech >= this.o.silenceMs ? 'done' : 'speaking';
  }
}

/** Float32 [-1,1] örneklerinden 16-bit mono WAV dosyası baytları */
export function encodeWav(samples: ArrayLike<number>, sampleRate: number): Uint8Array {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const wr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  wr(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  wr(8, 'WAVE');
  wr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  wr(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

/** PCM parçalarını birleştirir */
export function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
