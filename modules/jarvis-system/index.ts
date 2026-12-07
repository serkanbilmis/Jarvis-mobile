import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface DeviceProfileRaw {
  totalRamBytes: number;
  availRamBytes: number;
  cores: number;
  maxFreqMHz: number;
  freeStorageBytes: number;
  totalStorageBytes: number;
  isLowRamDevice: boolean;
  abis: string[];
  socVendor: string;
  manufacturer: string;
  model: string;
  sdkInt: number;
  release: string;
  /** Yalnızca iOS: uygulamanın kullanabileceği azami bellek (bayt) */
  appMemoryLimitBytes?: number;
}

export interface LiveStats {
  ramTotalBytes: number;
  ramAvailBytes: number;
  lowMemory: boolean;
  appNativeHeapBytes: number;
  storageFreeBytes: number;
  storageTotalBytes: number;
  batteryPercent: number;
  charging: boolean;
  batteryTempC: number;
  batteryVoltageMv: number;
  batteryCurrentMa: number;
  /** 0 yok … 6 kapanma (PowerManager.THERMAL_STATUS_*), -1 bilinmiyor */
  thermalStatus: number;
  thermalHeadroom: number;
  powerSave: boolean;
  coreLoads: number[];
  coreCurMHz: number[];
}

export interface LaunchableApp {
  label: string;
  packageName: string;
}

/** Android çoğu çağrıyı eşzamanlı, iOS eşzamansız (Promise) döndürür; JS her ikisini de await eder. */
type MaybeAsync<T> = T | Promise<T>;

interface JarvisSystemNative {
  getDeviceProfile(): MaybeAsync<DeviceProfileRaw>;
  getLiveStats(): MaybeAsync<LiveStats>;
  listLaunchableApps(): Promise<LaunchableApp[]>;
  /** Android: paket adı · iOS: URL şeması */
  openApp(target: string): MaybeAsync<boolean>;
  setAlarm(hour: number, minute: number, message: string, skipUi: boolean): MaybeAsync<boolean>;
  setTimer(seconds: number, message: string, skipUi: boolean): MaybeAsync<boolean>;
  showAlarms(): MaybeAsync<boolean>;
  openSettings(panel: string): MaybeAsync<boolean>;
  canScheduleExactAlarms(): boolean;
  openExactAlarmSettings(): boolean;
  setTorch(on: boolean): MaybeAsync<boolean>;
  alarmKitAvailable?(): Promise<boolean>;
}

const native =
  Platform.OS === 'android' || Platform.OS === 'ios'
    ? requireOptionalNativeModule<JarvisSystemNative>('JarvisSystem')
    : null;

export const isAvailable = native != null;
export const isIOS = Platform.OS === 'ios';

function need(): JarvisSystemNative {
  if (!native) throw new Error('JarvisSystem yerel modülü bulunamadı (geliştirme derlemesi gerekli, Expo Go desteklenmez).');
  return native;
}

export const JarvisSystem = {
  getDeviceProfile: async () => need().getDeviceProfile(),
  getLiveStats: async () => need().getLiveStats(),
  listLaunchableApps: () => need().listLaunchableApps(),
  openApp: async (target: string) => need().openApp(target),
  setAlarm: async (h: number, m: number, msg: string, skipUi = true) => need().setAlarm(h, m, msg, skipUi),
  setTimer: async (s: number, msg: string, skipUi = true) => need().setTimer(s, msg, skipUi),
  showAlarms: async () => need().showAlarms(),
  openSettings: async (panel: string) => need().openSettings(panel),
  canScheduleExactAlarms: () => need().canScheduleExactAlarms(),
  openExactAlarmSettings: () => need().openExactAlarmSettings(),
  setTorch: async (on: boolean) => need().setTorch(on),
  alarmKitAvailable: async () => (native?.alarmKitAvailable ? native.alarmKitAvailable() : Platform.OS === 'android'),
};
