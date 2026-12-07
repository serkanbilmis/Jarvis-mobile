/**
 * Yerel LLM (Qwen 3.5, GGUF) — llama.rn sarmalayıcısı.
 */
import { initLlama, type LlamaContext } from 'llama.rn';
import type { ModelPlan } from '../core/deviceProfile';
import type { ChatMessage } from '../core/prompt';
import { modelUri } from './modelManager';

let ctx: LlamaContext | null = null;
let loadedFile: string | null = null;
let gpuActive = false;
let busy = false;

// Qwen ChatML + genel bitiş belirteçleri
const STOP = ['<|im_end|>', '<|endoftext|>', '<|im_start|>', '</s>', '<|eot_id|>', '<|end|>'];

export function isLoaded(): boolean {
  return ctx !== null;
}

export function gpuEnabled(): boolean {
  return gpuActive;
}

export async function loadLlm(plan: ModelPlan, onProgress?: (pct: number) => void): Promise<void> {
  if (ctx && loadedFile === plan.llm.fileName) return;
  await releaseLlm();

  const base = {
    model: modelUri(plan.llm.fileName),
    n_ctx: plan.nCtx,
    n_threads: plan.nThreads,
    n_batch: plan.nBatch,
    use_mlock: plan.useMlock,
    use_mmap: true,
    // KV önbelleğini 8-bit tutarak RAM'den ~%45 tasarruf
    cache_type_k: 'q8_0',
    cache_type_v: 'q8_0',
    flash_attn_type: 'auto',
    ctx_shift: true,
  } as const;

  const progress = (p: number) => onProgress?.(Math.round(p));

  if (plan.nGpuLayers > 0) {
    try {
      ctx = await initLlama({ ...base, n_gpu_layers: plan.nGpuLayers } as any, progress);
      gpuActive = true;
    } catch (e) {
      console.warn('[llm] GPU ile yükleme başarısız, CPU ile deneniyor', e);
      ctx = null;
    }
  }
  if (!ctx) {
    try {
      ctx = await initLlama({ ...base, n_gpu_layers: 0 } as any, progress);
    } catch (e) {
      // Bazı cihazlarda q8_0 KV + flash attention desteklenmez → en sade ayarlar
      console.warn('[llm] varsayılan ayarlarla yeniden deneniyor', e);
      ctx = await initLlama({ model: base.model, n_ctx: base.n_ctx, n_threads: base.n_threads, n_gpu_layers: 0, use_mlock: false } as any, progress);
    }
    gpuActive = false;
  }
  loadedFile = plan.llm.fileName;
}

export async function releaseLlm(): Promise<void> {
  if (ctx) {
    try { await ctx.stopCompletion(); } catch { /* yok say */ }
    try { await ctx.release(); } catch { /* yok say */ }
  }
  ctx = null;
  loadedFile = null;
  gpuActive = false;
}

export interface GenerateResult {
  text: string;
  tokensPerSec: number;
  stopped: boolean;
}

/**
 * Akışlı yanıt üretir. onToken her yeni parçada tüm birikmiş metinle çağrılır.
 */
export async function generate(
  messages: ChatMessage[],
  opts: { maxTokens: number; temperature: number },
  onToken: (accumulated: string, piece: string) => void,
): Promise<GenerateResult> {
  if (!ctx) throw new Error('Model yüklü değil');
  if (busy) await stop();
  busy = true;
  let acc = '';
  try {
    const res = await ctx.completion(
      {
        messages,
        n_predict: opts.maxTokens,
        temperature: opts.temperature,
        top_p: 0.9,
        top_k: 40,
        min_p: 0.05,
        penalty_repeat: 1.08,
        stop: STOP,
        jinja: true,
        enable_thinking: false,
        chat_template_kwargs: { enable_thinking: false },
      } as any,
      (data: { token: string }) => {
        acc += data.token;
        onToken(acc, data.token);
      },
    );
    const timings = (res as any)?.timings;
    return {
      text: (res as any)?.text ?? acc,
      tokensPerSec: timings?.predicted_per_second ?? 0,
      stopped: Boolean((res as any)?.stopped_word || (res as any)?.interrupted),
    };
  } finally {
    busy = false;
  }
}

export async function stop(): Promise<void> {
  if (ctx) {
    try { await ctx.stopCompletion(); } catch { /* yok say */ }
  }
}

/** Modeli ısıtır: ilk yanıt gecikmesini azaltır (sistem istemini önbelleğe alır) */
export async function warmup(systemPrompt: string): Promise<void> {
  if (!ctx) return;
  try {
    await ctx.completion({
      messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: 'Merhaba' }],
      n_predict: 1,
      jinja: true,
      enable_thinking: false,
    } as any);
  } catch { /* ısınma başarısız olabilir, önemli değil */ }
}
