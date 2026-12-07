/**
 * Model dosyası yönetimi: ilk kurulumda tek seferlik indirme (Wi-Fi önerilir)
 * veya bilgisayardan kopyalanan dosyayı içe aktarma. Sonrasında her şey
 * çevrimdışı çalışır.
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { setState, getState } from '../state/store';

export const MODELS_DIR = `${FileSystem.documentDirectory}models/`;

export function modelUri(fileName: string): string {
  return MODELS_DIR + fileName;
}

/** "file://" önekisiz yerel yol (bazı yerel kütüphaneler bunu ister) */
export function plainPath(uri: string): string {
  return uri.replace(/^file:\/\//, '');
}

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(MODELS_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(MODELS_DIR, { intermediates: true });
}

export async function hasModel(fileName: string, minBytes = 1_000_000): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(modelUri(fileName));
  return info.exists && !info.isDirectory && (info.size ?? 0) >= minBytes;
}

export async function listModelFiles(): Promise<{ name: string; bytes: number }[]> {
  await ensureDir();
  const names = await FileSystem.readDirectoryAsync(MODELS_DIR);
  const out: { name: string; bytes: number }[] = [];
  for (const name of names) {
    if (name.endsWith('.part')) continue;
    const i = await FileSystem.getInfoAsync(MODELS_DIR + name);
    if (i.exists && !i.isDirectory) out.push({ name, bytes: i.size ?? 0 });
  }
  return out;
}

export async function deleteModel(fileName: string): Promise<void> {
  await FileSystem.deleteAsync(modelUri(fileName), { idempotent: true });
}

const active = new Map<string, FileSystem.DownloadResumable>();

function setDl(key: string, patch: Partial<import('../state/store').DownloadState>) {
  setState((s) => {
    const prev = s.downloads[key] ?? { key, label: key, received: 0, total: 0, done: false };
    return { downloads: { ...s.downloads, [key]: { ...prev, ...patch } } };
  });
}

/**
 * Model indirir. İlerleme durum deposuna yazılır (arayüz otomatik günceller).
 * Önce .part dosyasına iner, tamamlanınca adı değiştirilir.
 */
export async function downloadModel(fileName: string, url: string, label: string): Promise<void> {
  await ensureDir();
  if (await hasModel(fileName)) { setDl(fileName, { label, done: true }); return; }
  if (active.has(fileName)) return;

  const free = await FileSystem.getFreeDiskStorageAsync();
  const partUri = modelUri(fileName) + '.part';
  setDl(fileName, { label, received: 0, total: 0, done: false, error: undefined });

  let lastUpdate = 0;
  const dl = FileSystem.createDownloadResumable(url, partUri, {}, (p) => {
    const now = Date.now();
    if (now - lastUpdate < 250 && p.totalBytesWritten < p.totalBytesExpectedToWrite) return;
    lastUpdate = now;
    if (p.totalBytesExpectedToWrite > 0 && p.totalBytesExpectedToWrite > free - 200_000_000) {
      dl.pauseAsync().catch(() => undefined);
      setDl(fileName, { error: 'Yetersiz depolama alanı' });
      return;
    }
    setDl(fileName, { received: p.totalBytesWritten, total: p.totalBytesExpectedToWrite });
  });
  active.set(fileName, dl);
  try {
    const res = await dl.downloadAsync();
    if (!res || res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res?.status ?? '?'}`);
    await FileSystem.moveAsync({ from: partUri, to: modelUri(fileName) });
    setDl(fileName, { done: true });
  } catch (e) {
    await FileSystem.deleteAsync(partUri, { idempotent: true });
    const msg = e instanceof Error ? e.message : String(e);
    if (!getState().downloads[fileName]?.error) setDl(fileName, { error: msg });
    throw e;
  } finally {
    active.delete(fileName);
  }
}

export async function cancelDownload(fileName: string): Promise<void> {
  const dl = active.get(fileName);
  if (dl) await dl.cancelAsync().catch(() => undefined);
  active.delete(fileName);
  await FileSystem.deleteAsync(modelUri(fileName) + '.part', { idempotent: true });
  setDl(fileName, { error: 'İptal edildi' });
}

/**
 * Bilgisayardan telefona kopyalanmış bir .gguf / .bin dosyasını içe aktarır
 * (internetsiz kurulum yolu). Hedef adı katalogdaki adla aynı olmalıdır.
 */
export async function importModelFromPicker(targetFileName: string): Promise<boolean> {
  const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: false, multiple: false, type: '*/*' });
  if (r.canceled || !r.assets?.length) return false;
  await ensureDir();
  setDl(targetFileName, { label: `İçe aktarılıyor: ${r.assets[0].name}`, received: 0, total: r.assets[0].size ?? 0, done: false });
  await FileSystem.copyAsync({ from: r.assets[0].uri, to: modelUri(targetFileName) });
  setDl(targetFileName, { done: true, received: r.assets[0].size ?? 0 });
  return true;
}
