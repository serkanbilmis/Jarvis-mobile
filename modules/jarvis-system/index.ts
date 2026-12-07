import { requireOptionalNativeModule } from 'expo-modules-core';
import type { DeviceProfile } from '../../src/core/deviceAnalyzer';
import type { InstalledApp } from '../../src/core/appMatcher';

export interface LiveStats {
  totalRamBytes: number;
  availRamBytes: number;
  lowMemory: boolean;
  appNativeHeapBytes: number;
  appJavaHeapBytes: number;
  appCpuPercent: number;
  cpuFreqsMhz: number[];
  batteryPercent: number;
  charging: boolean;
  batteryTempC: number;
  /** PowerManager.THERMAL_STATUS_*: 0 yok … 6 kapanma; -1 bilinmiyor */
  thermalStatus: number;
  powerSave: boolean;
  freeStorageBytes: number;
  totalStorageBytes: number;
  uptimeMs: number;
}

interface JarvisSystemNative {
  getDeviceProfile(): DeviceProfile;
  getLiveStats(): LiveStats;
  setAlarm(hour: number, minute: number, message: string | null, skipUi: boolean): boolean;
  setTimer(seconds: number, message: string | null, skipUi: boolean): boolean;
  showAlarms(): boolean;
  listLaunchableApps(): Promise<InstalledApp[]>;
  openApp(packageName: string): boolean;
}

const native = requireOptionalNativeModule<JarvisSystemNative>('JarvisSystem');

export const isAvailable = native != null;

/**
 * Yerel modül derlemeye dahil edilmediyse uygulama açılışta kapanmasın:
 * her çağrı anlaşılır bir hata fırlatır, arayüz bunu gösterir.
 */
const JarvisSystem: JarvisSystemNative =
  native ??
  (new Proxy({} as JarvisSystemNative, {
    get(_t, prop) {
      return () => {
        throw new Error(`JarvisSystem yerel modülü bulunamadı (${String(prop)}). APK yeniden derlenmeli.`);
      };
    },
  }) as JarvisSystemNative);

export default JarvisSystem;
