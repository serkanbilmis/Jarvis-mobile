import { requireNativeModule } from 'expo-modules-core';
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

export default requireNativeModule<JarvisSystemNative>('JarvisSystem');
