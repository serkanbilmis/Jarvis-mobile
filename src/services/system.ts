/** Donanım analizi ve canlı sistem göstergeleri */
import { AppState as RNAppState } from 'react-native';
import { JarvisSystem, isAvailable, isIOS, type LiveStats, type LaunchableApp } from '../../modules/jarvis-system';
import type { DeviceSnapshot } from '../core/deviceProfile';
import type { SystemAspect } from '../core/intentParser';
import { setState, getState } from '../state/store';

const GB = 1024 ** 3;

export async function readDeviceSnapshot(): Promise<{ snap: DeviceSnapshot; name: string }> {
  if (!isAvailable) {
    // Yerel modül yoksa (ör. web önizleme) güvenli varsayılanlar
    return {
      snap: { totalRamGB: 4, availRamGB: 2, cores: 8, maxFreqMHz: 2000, freeStorageGB: 8, isLowRamDevice: false, abis: ['arm64-v8a'], socVendor: '' },
      name: 'Bilinmeyen cihaz',
    };
  }
  const p = await JarvisSystem.getDeviceProfile();
  return {
    snap: {
      totalRamGB: p.totalRamBytes / GB,
      availRamGB: p.availRamBytes / GB,
      cores: p.cores,
      maxFreqMHz: p.maxFreqMHz,
      freeStorageGB: p.freeStorageBytes / GB,
      isLowRamDevice: p.isLowRamDevice,
      abis: p.abis,
      socVendor: p.socVendor,
      appMemoryLimitGB: p.appMemoryLimitBytes ? p.appMemoryLimitBytes / GB : undefined,
    },
    name: `${p.manufacturer} ${p.model} · ${isIOS ? 'iOS' : 'Android'} ${p.release}`,
  };
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Göstergeleri periyodik günceller; uygulama arka plandayken durur (pil tasarrufu) */
export function startStatsPolling(intervalMs = 1500): () => void {
  if (!isAvailable) return () => undefined;
  let inFlight = false;
  const tick = () => {
    if (inFlight) return;
    inFlight = true;
    JarvisSystem.getLiveStats()
      .then((stats) => setState({ stats }))
      .catch(() => undefined)
      .finally(() => { inFlight = false; });
  };
  const start = () => { if (!timer) { tick(); timer = setInterval(tick, intervalMs); } };
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
  start();
  const sub = RNAppState.addEventListener('change', (s) => (s === 'active' ? start() : stop()));
  return () => { stop(); sub.remove(); };
}

export function cpuLoadPercent(s: LiveStats): number {
  const valid = s.coreLoads.filter((x) => x >= 0);
  if (!valid.length) return -1;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100);
}

const THERMAL = ['normal', 'hafif', 'orta', 'yüksek', 'kritik', 'acil', 'kapanma'];

export function thermalLabel(n: number): string {
  return n >= 0 ? THERMAL[n] ?? 'bilinmiyor' : 'bilinmiyor';
}

function gb(n: number): string {
  return (n / GB).toFixed(1).replace('.', ',');
}

/** Sistem sorularına sesli okunacak kısa Türkçe yanıt */
export async function describeSystem(aspect: SystemAspect): Promise<string> {
  const s = getState().stats ?? (isAvailable ? await JarvisSystem.getLiveStats() : null);
  if (!s) return 'Sistem bilgilerine bu ortamda erişemiyorum efendim.';
  const usedRam = s.ramTotalBytes - s.ramAvailBytes;
  const ramPct = Math.round((usedRam / s.ramTotalBytes) * 100);
  const storPct = Math.round(((s.storageTotalBytes - s.storageFreeBytes) / s.storageTotalBytes) * 100);
  const cpu = cpuLoadPercent(s);
  const bat = Math.round(s.batteryPercent);
  const temp = s.batteryTempC > 0 ? ` Pil sıcaklığı ${s.batteryTempC.toFixed(0)} derece.` : '';
  const parts: Record<Exclude<SystemAspect, 'all'>, string> = {
    battery: `Pil yüzde ${bat}${s.charging ? ', şarj oluyor' : ''}.${s.powerSave ? ' Düşük güç modu açık.' : ''}${temp}`,
    ram: `Bellek kullanımı yüzde ${ramPct}: ${gb(usedRam)} / ${gb(s.ramTotalBytes)} gigabayt.${s.lowMemory ? ' Bellek kritik seviyede.' : ''}`,
    storage: `Depolamada ${gb(s.storageFreeBytes)} gigabayt boş alan var, doluluk yüzde ${storPct}.`,
    cpu: cpu >= 0 ? `İşlemci çekirdekleri ortalama yüzde ${cpu} hızda çalışıyor.` : 'Bu cihaz işlemci frekanslarını paylaşmıyor.',
    temperature: `${temp.trim() || 'Bu cihaz sıcaklık değeri paylaşmıyor.'} Termal durum ${thermalLabel(s.thermalStatus)}.`,
  };
  if (aspect === 'all') {
    return `Sistem raporu: ${parts.battery} ${parts.ram} ${parts.storage} Termal durum ${thermalLabel(s.thermalStatus)}.`;
  }
  return parts[aspect];
}

let appsCache: { at: number; apps: LaunchableApp[] } | null = null;

export async function launchableApps(): Promise<LaunchableApp[]> {
  if (!isAvailable) return [];
  if (appsCache && Date.now() - appsCache.at < 10 * 60 * 1000) return appsCache.apps;
  const apps = await JarvisSystem.listLaunchableApps();
  appsCache = { at: Date.now(), apps };
  return apps;
}
