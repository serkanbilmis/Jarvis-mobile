/**
 * Model kataloğu: Qwen 3.5 (LLM) ve Whisper (STT) model dosyaları.
 * Boyutlar yaklaşık değerlerdir; indirici gerçek boyutu sunucudan okur.
 */

export type LlmTier = '0.8B' | '2B' | '4B' | '9B';

export interface LlmModelSpec {
  tier: LlmTier;
  /** Ekranda görünen ad */
  label: string;
  fileName: string;
  url: string;
  /** Yaklaşık dosya boyutu (GB) */
  sizeGB: number;
  /** Çalışırken gereken yaklaşık RAM (GB): ağırlıklar + KV önbelleği + ek yük */
  runtimeRamGB: number;
}

const HF = 'https://huggingface.co';

function qwen(tier: LlmTier, sizeGB: number, runtimeRamGB: number): LlmModelSpec {
  const fileName = `Qwen3.5-${tier}-Q4_K_M.gguf`;
  return {
    tier,
    label: `Qwen 3.5 ${tier} (Q4_K_M)`,
    fileName,
    url: `${HF}/unsloth/Qwen3.5-${tier}-GGUF/resolve/main/${fileName}?download=true`,
    sizeGB,
    runtimeRamGB,
  };
}

/** Küçükten büyüğe sıralı */
export const LLM_MODELS: LlmModelSpec[] = [
  qwen('0.8B', 0.55, 1.2),
  qwen('2B', 1.28, 2.2),
  qwen('4B', 2.75, 3.9),
  qwen('9B', 5.7, 7.2),
];

export type WhisperSize = 'tiny' | 'base' | 'small';

export interface WhisperModelSpec {
  size: WhisperSize;
  label: string;
  fileName: string;
  url: string;
  sizeGB: number;
}

function whisper(size: WhisperSize, sizeGB: number): WhisperModelSpec {
  // Türkçe için çok dilli (".en" olmayan) modeller gerekir.
  const fileName = `ggml-${size}-q5_1.bin`;
  return {
    size,
    label: `Whisper ${size} (q5_1, çok dilli)`,
    fileName,
    url: `${HF}/ggerganov/whisper.cpp/resolve/main/${fileName}?download=true`,
    sizeGB,
  };
}

export const WHISPER_MODELS: WhisperModelSpec[] = [
  whisper('tiny', 0.032),
  whisper('base', 0.06),
  whisper('small', 0.19),
];

export function llmByTier(tier: LlmTier): LlmModelSpec {
  const m = LLM_MODELS.find((x) => x.tier === tier);
  if (!m) throw new Error(`Bilinmeyen model: ${tier}`);
  return m;
}

export function whisperBySize(size: WhisperSize): WhisperModelSpec {
  const m = WHISPER_MODELS.find((x) => x.size === size);
  if (!m) throw new Error(`Bilinmeyen Whisper modeli: ${size}`);
  return m;
}

/** Piper sesi (uygulamaya derleme sırasında gömülür, bkz. scripts/fetch-voice) */
export const PIPER_VOICE_ASSET_DIR = 'models/piper-tr';
