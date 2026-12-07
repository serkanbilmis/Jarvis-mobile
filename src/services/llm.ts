/**
 * llama.rn üzerinden yerel Qwen 3.5 çıkarımı.
 * - Adreno 7xx+ cihazlarda OpenCL ile GPU'ya yükler, başarısız olursa otomatik CPU'ya düşer
 * - KV önbelleği q8_0 (bellek ~%50 azalır), flash attention otomatik
 * - Akışlı (token token) üretim ve araç çağırma (tool calling)
 */
import { initLlama, type LlamaContext } from 'llama.rn';
import type { ChatMessage } from '../core/prompt';
import { LLM_TOOLS } from '../core/prompt';
import { stripThinking } from '../core/speechText';

export interface LoadOptions {
  modelPath: string;
  ctx: number;
  threads: number;
  gpuLayers: number;
}

export interface ToolCall {
  name: string;
  arguments: unknown;
}

export interface ChatResult {
  text: string;
  toolCalls: ToolCall[];
  tokensPerSec: number;
  interrupted: boolean;
}

let context: LlamaContext | null = null;
let loaded: (LoadOptions & { gpu: boolean; device: string }) | null = null;

export function isLoaded(): boolean {
  return context != null;
}

export function loadedInfo() {
  return loaded;
}

export async function loadModel(opts: LoadOptions, onProgress?: (p: number) => void): Promise<{ gpu: boolean; device: string }> {
  if (context && loaded?.modelPath === opts.modelPath) return { gpu: loaded.gpu, device: loaded.device };
  await releaseModel();

  const base = {
    model: opts.modelPath,
    n_ctx: opts.ctx,
    n_batch: 512,
    n_ubatch: 512,
    n_threads: opts.threads,
    use_mlock: false,
    use_mmap: true,
    flash_attn_type: 'auto',
    cache_type_k: 'q8_0',
    cache_type_v: 'q8_0',
    ctx_shift: false,
  };

  const attempt = async (gpuLayers: number) =>
    initLlama({ ...base, n_gpu_layers: gpuLayers } as Parameters<typeof initLlama>[0], (p: number) =>
      onProgress?.(p / 100),
    );

  let ctx: LlamaContext;
  let usedGpu = false;
  try {
    ctx = await attempt(opts.gpuLayers);
    usedGpu = opts.gpuLayers > 0 && Boolean((ctx as unknown as { gpu?: boolean }).gpu);
  } catch (e) {
    if (opts.gpuLayers <= 0) throw e;
    // GPU sürücüsü uyumsuzsa CPU ile tekrar dene
    ctx = await attempt(0);
  }
  context = ctx;
  const device = usedGpu ? 'GPU (OpenCL)' : `CPU · ${opts.threads} iş parçacığı`;
  loaded = { ...opts, gpu: usedGpu, device };
  return { gpu: usedGpu, device };
}

export async function releaseModel(): Promise<void> {
  if (context) {
    try {
      await context.stopCompletion();
    } catch {}
    await context.release();
  }
  context = null;
  loaded = null;
}

export async function stopGeneration(): Promise<void> {
  if (context) await context.stopCompletion();
}

interface RawToolCall {
  function?: { name?: string; arguments?: unknown };
  name?: string;
  arguments?: unknown;
}

/**
 * Sohbet tamamlaması. `onText` her yeni görünür metin parçasında çağrılır
 * (araç çağrısı JSON'u ve <think> blokları kullanıcıya akıtılmaz).
 */
export async function chat(
  messages: ChatMessage[],
  opts: { onText?: (delta: string, full: string) => void; maxTokens?: number; useTools?: boolean } = {},
): Promise<ChatResult> {
  if (!context) throw new Error('Model yüklenmedi');
  let raw = '';
  let shown = '';
  let suppress = false;

  const result = await context.completion(
    {
      messages,
      n_predict: opts.maxTokens ?? 400,
      // Qwen 3.5 düşünmesiz mod için önerilen örnekleme ayarları
      temperature: 0.7,
      top_p: 0.8,
      top_k: 20,
      min_p: 0,
      penalty_present: 1.2,
      stop: ['<|im_end|>', '<|endoftext|>'],
      jinja: true,
      ...(opts.useTools ? { tools: LLM_TOOLS as unknown as object[], tool_choice: 'auto' } : {}),
      chat_template_kwargs: { enable_thinking: false },
    } as Parameters<LlamaContext['completion']>[0],
    (data: { token?: string }) => {
      if (!data.token) return;
      raw += data.token;
      const trimmed = raw.trimStart();
      // Araç çağrısı gibi görünen çıktıyı ekrana basma
      if (!suppress && (trimmed.startsWith('<tool_call') || trimmed.startsWith('{"name"'))) suppress = true;
      if (suppress) return;
      const visible = stripThinking(raw);
      if (visible.length > shown.length) {
        const delta = visible.slice(shown.length);
        shown = visible;
        opts.onText?.(delta, shown);
      }
    },
  );

  const r = result as unknown as {
    text?: string;
    content?: string;
    tool_calls?: RawToolCall[];
    interrupted?: boolean;
    timings?: { predicted_per_second?: number };
  };
  const toolCalls: ToolCall[] = (r.tool_calls ?? [])
    .map((t) => ({ name: t.function?.name ?? t.name ?? '', arguments: t.function?.arguments ?? t.arguments ?? {} }))
    .filter((t) => t.name);
  const text = stripThinking(r.content ?? r.text ?? raw)
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/g, '')
    .trim();

  return {
    text: toolCalls.length && suppress ? '' : text,
    toolCalls,
    tokensPerSec: r.timings?.predicted_per_second ?? 0,
    interrupted: Boolean(r.interrupted),
  };
}
