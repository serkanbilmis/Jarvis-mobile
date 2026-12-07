/**
 * Qwen 3.5 küçük model ailesi (0.8B / 2B / 4B / 9B) ve Whisper / Piper katalogları.
 * GGUF dosyaları: https://huggingface.co/unsloth/Qwen3.5-<boyut>-GGUF
 * Boyutlar yaklaşık değerlerdir; gerçek boyut indirme başlarken sunucudan okunur.
 */

export type LlmSize = '0.8B' | '2B' | '4B' | '9B';
/** Q4_K_M: CPU için en iyi denge. Q4_0: Adreno OpenCL (GPU) arka ucunun en hızlı çalıştığı format. */
export type Quant = 'Q4_K_M' | 'Q4_0';

export interface LlmSpec {
  size: LlmSize;
  /** Q4_K_M dosya boyutu (GB, yaklaşık). */
  q4kmGb: number;
  /** Q8_0 KV önbelleğinde token başına yaklaşık bayt (hibrit DeltaNet mimarisi sayesinde küçük). */
  kvBytesPerToken: number;
  ctx: number;
  label: string;
}

export interface LlmVariant {
  id: string;
  size: LlmSize;
  quant: Quant;
  fileName: string;
  url: string;
  approxBytes: number;
  /** Ağırlıklar + KV önbelleği + çalışma alanı için yaklaşık RAM ihtiyacı. */
  ramBytes: number;
  ctx: number;
  label: string;
}

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const KB = 1024;
const HF = 'https://huggingface.co';

/** Küçükten büyüğe sıralı. Seçici bu sırayı kullanır. */
export const LLM_SPECS: LlmSpec[] = [
  { size: '0.8B', q4kmGb: 0.53, kvBytesPerToken: 6 * KB, ctx: 2048, label: 'Qwen 3.5 0.8B · Hızlı' },
  { size: '2B', q4kmGb: 1.28, kvBytesPerToken: 10 * KB, ctx: 4096, label: 'Qwen 3.5 2B · Dengeli' },
  { size: '4B', q4kmGb: 2.74, kvBytesPerToken: 16 * KB, ctx: 4096, label: 'Qwen 3.5 4B · Akıllı' },
  { size: '9B', q4kmGb: 5.68, kvBytesPerToken: 24 * KB, ctx: 4096, label: 'Qwen 3.5 9B · Maksimum' },
];

export const LLM_SIZES: LlmSize[] = LLM_SPECS.map((s) => s.size);

export function llmSpec(size: LlmSize): LlmSpec {
  const spec = LLM_SPECS.find((s) => s.size === size);
  if (!spec) throw new Error(`Bilinmeyen model boyutu: ${size}`);
  return spec;
}

export function llmVariant(size: LlmSize, quant: Quant = 'Q4_K_M', ctxOverride?: number): LlmVariant {
  const spec = llmSpec(size);
  const fileName = `Qwen3.5-${size}-${quant}.gguf`;
  const gb = quant === 'Q4_0' ? spec.q4kmGb * 0.94 : spec.q4kmGb;
  const ctx = ctxOverride ?? spec.ctx;
  const approxBytes = Math.round(gb * GB);
  return {
    id: `qwen3.5-${size.toLowerCase()}-${quant.toLowerCase()}`,
    size,
    quant,
    fileName,
    url: `${HF}/unsloth/Qwen3.5-${size}-GGUF/resolve/main/${fileName}?download=true`,
    approxBytes,
    ramBytes: Math.round(approxBytes * 1.1 + spec.kvBytesPerToken * ctx + 150 * MB),
    ctx,
    label: `${spec.label} (${quant})`,
  };
}

export function parseLlmId(id: string): { size: LlmSize; quant: Quant } | null {
  const m = /^qwen3\.5-(0\.8b|2b|4b|9b)-(q4_k_m|q4_0)$/.exec(id);
  if (!m) return null;
  return { size: m[1].toUpperCase() as LlmSize, quant: m[2].toUpperCase() as Quant };
}

export interface WhisperVariant {
  id: string;
  fileName: string;
  url: string;
  approxBytes: number;
  label: string;
}

function whisper(name: string, approxMb: number, label: string): WhisperVariant {
  const fileName = `ggml-${name}.bin`;
  return {
    id: `whisper-${name}`,
    fileName,
    url: `${HF}/ggerganov/whisper.cpp/resolve/main/${fileName}?download=true`,
    approxBytes: Math.round(approxMb * MB),
    label,
  };
}

/** Türkçede "tiny" zayıf kalır; yalnızca çok düşük RAM'li cihazlarda seçilir. */
export const WHISPER_CATALOG: WhisperVariant[] = [
  whisper('tiny-q5_1', 31, 'Whisper Tiny · Çok düşük RAM'),
  whisper('base-q5_1', 57, 'Whisper Base · Önerilen'),
  whisper('small-q5_1', 181, 'Whisper Small · Yüksek doğruluk'),
];

export function findWhisper(id: string): WhisperVariant | undefined {
  return WHISPER_CATALOG.find((m) => m.id === id);
}

/** Piper Türkçe ses (sherpa-onnx paketi). Derleme sırasında APK'ya gömülür, internet gerektirmez. */
export const PIPER_VOICE = {
  id: 'vits-piper-tr_TR-fahrettin-medium',
  assetDir: 'models/vits-piper-tr_TR-fahrettin-medium',
  archiveUrl:
    'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-tr_TR-fahrettin-medium.tar.bz2',
  label: 'Piper · Fahrettin (Türkçe)',
};
