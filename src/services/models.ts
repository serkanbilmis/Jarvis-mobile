/**
 * Model dosyası yöneticisi: Qwen 3.5 GGUF ve Whisper modellerini bir kez indirir,
 * uygulamanın özel dizininde saklar. Kurulumdan sonra internet gerekmez.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { findWhisper, llmVariant, parseLlmId } from '../core/modelCatalog';
import { getState, setState, type DownloadState } from '../state/store';
import { errorText } from '../core/errors';

const modelsDir = new Directory(Paths.document, 'models');

function ensureDir() {
  if (!modelsDir.exists) modelsDir.create({ intermediates: true, idempotent: true });
}

export interface ModelRef {
  id: string;
  fileName: string;
  url: string;
  label: string;
  approxBytes: number;
}

export function resolveModel(id: string): ModelRef | null {
  const llm = parseLlmId(id);
  if (llm) {
    const v = llmVariant(llm.size, llm.quant);
    return { id: v.id, fileName: v.fileName, url: v.url, label: v.label, approxBytes: v.approxBytes };
  }
  const w = findWhisper(id);
  return w ? { id: w.id, fileName: w.fileName, url: w.url, label: w.label, approxBytes: w.approxBytes } : null;
}

export function modelFile(ref: ModelRef): File {
  ensureDir();
  return new File(modelsDir, ref.fileName);
}

/** Tamamlanmış (yarım kalmamış) model dosyasının yolu, yoksa null. */
export function installedPath(id: string): string | null {
  const ref = resolveModel(id);
  if (!ref) return null;
  const f = modelFile(ref);
  // Dosya yalnızca indirme tamamen bitince .part'tan son adına taşınır; bu yüzden var olması yeterli.
  // Yine de bozuk/boş dosyaya karşı kaba bir alt sınır uygula.
  return f.exists && f.size > ref.approxBytes * 0.5 ? f.uri : null;
}

export function scanInstalled(): Record<string, number> {
  ensureDir();
  const out: Record<string, number> = {};
  for (const item of modelsDir.list()) {
    if (item instanceof File && !item.name.endsWith('.part')) out[item.name] = item.size;
  }
  setState({ installed: out });
  return out;
}

export function freeDiskBytes(): number {
  return Paths.availableDiskSpace;
}

const tasks = new Map<string, ReturnType<typeof File.createDownloadTask>>();

function patchDownload(id: string, patch: Partial<DownloadState>) {
  setState((s) => {
    const prev: DownloadState = s.downloads[id] ?? {
      id,
      label: id,
      bytesWritten: 0,
      totalBytes: 0,
      status: 'idle',
    };
    return { downloads: { ...s.downloads, [id]: { ...prev, ...patch } } };
  });
}

/** Modeli indirir; ilerleme durumu store.downloads altında yayınlanır. */
export async function downloadModel(id: string): Promise<string> {
  const ref = resolveModel(id);
  if (!ref) throw new Error(`Bilinmeyen model: ${id}`);
  const existing = installedPath(id);
  if (existing) return existing;

  if (freeDiskBytes() < ref.approxBytes + 300 * 1024 * 1024) {
    patchDownload(id, { status: 'error', label: ref.label, error: 'Yetersiz depolama alanı' });
    throw new Error('Yetersiz depolama alanı');
  }

  ensureDir();
  const part = new File(modelsDir, `${ref.fileName}.part`);
  if (part.exists) part.delete();
  const finalFile = new File(modelsDir, ref.fileName);

  patchDownload(id, { label: ref.label, status: 'downloading', bytesWritten: 0, totalBytes: ref.approxBytes, error: undefined });
  let lastEmit = 0;
  const task = File.createDownloadTask(ref.url, part, {
    onProgress: ({ bytesWritten, totalBytes }: { bytesWritten: number; totalBytes: number }) => {
      const now = Date.now();
      if (now - lastEmit < 250) return; // arayüzü yormamak için 4 Hz
      lastEmit = now;
      patchDownload(id, { bytesWritten, totalBytes: totalBytes > 0 ? totalBytes : ref.approxBytes });
    },
  });
  tasks.set(id, task);
  try {
    await task.downloadAsync();
    if (finalFile.exists) finalFile.delete();
    part.move(finalFile);
    patchDownload(id, { status: 'done', bytesWritten: finalFile.size, totalBytes: finalFile.size });
    scanInstalled();
    return finalFile.uri;
  } catch (e) {
    const paused = getState().downloads[id]?.status === 'paused';
    if (!paused) patchDownload(id, { status: 'error', error: errorText(e) });
    throw e;
  } finally {
    tasks.delete(id);
  }
}

export async function pauseDownload(id: string): Promise<void> {
  const t = tasks.get(id);
  if (t) {
    patchDownload(id, { status: 'paused' });
    await t.pauseAsync();
  }
}

export async function resumeDownload(id: string): Promise<void> {
  const t = tasks.get(id);
  if (t) {
    patchDownload(id, { status: 'downloading' });
    await t.resumeAsync();
  } else {
    await downloadModel(id);
  }
}

export function deleteModel(id: string): void {
  const ref = resolveModel(id);
  if (!ref) return;
  const f = modelFile(ref);
  if (f.exists) f.delete();
  scanInstalled();
}

/** Geçici ses dosyaları için önbellek dizini. */
export function cacheFile(name: string): File {
  return new File(Paths.cache, name);
}
