package expo.modules.jarvissystem

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.os.StatFs
import android.os.SystemClock
import android.provider.AlarmClock
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * JARVIS sistem köprüsü: donanım profili, canlı göstergeler, alarm/zamanlayıcı ve uygulama açma.
 * Yalnızca Android'in normal (çalışma zamanında onay gerektirmeyen) izinlerini kullanır.
 */
class JarvisSystemModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var lastCpuTimeMs = 0L
  private var lastWallTimeMs = 0L

  override fun definition() = ModuleDefinition {
    Name("JarvisSystem")

    Function("getDeviceProfile") {
      val mem = memoryInfo()
      mapOf(
        "totalRamBytes" to mem.totalMem.toDouble(),
        "availRamBytes" to mem.availMem.toDouble(),
        "cpuCores" to Runtime.getRuntime().availableProcessors(),
        "maxCpuFreqMhz" to maxCpuFreqMhz(),
        "abis" to Build.SUPPORTED_ABIS.toList(),
        "socManufacturer" to (if (Build.VERSION.SDK_INT >= 31) Build.SOC_MANUFACTURER else Build.HARDWARE),
        "socModel" to (if (Build.VERSION.SDK_INT >= 31) Build.SOC_MODEL else Build.BOARD),
        "freeStorageBytes" to StatFs(context.filesDir.absolutePath).availableBytes.toDouble(),
        "androidApi" to Build.VERSION.SDK_INT,
        "deviceName" to "${Build.MANUFACTURER} ${Build.MODEL}"
      )
    }

    Function("getLiveStats") {
      val mem = memoryInfo()
      val stat = StatFs(context.filesDir.absolutePath)
      val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
      val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
      val status = battery?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
      val temp = battery?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) ?: 0
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      val thermal = if (Build.VERSION.SDK_INT >= 29) power.currentThermalStatus else -1
      val rt = Runtime.getRuntime()

      mapOf(
        "totalRamBytes" to mem.totalMem.toDouble(),
        "availRamBytes" to mem.availMem.toDouble(),
        "lowMemory" to mem.lowMemory,
        "appNativeHeapBytes" to android.os.Debug.getNativeHeapAllocatedSize().toDouble(),
        "appJavaHeapBytes" to (rt.totalMemory() - rt.freeMemory()).toDouble(),
        "appCpuPercent" to appCpuPercent(),
        "cpuFreqsMhz" to currentCpuFreqsMhz(),
        "batteryPercent" to (if (level >= 0) level * 100 / scale else -1),
        "charging" to (status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL),
        "batteryTempC" to temp / 10.0,
        "thermalStatus" to thermal,
        "powerSave" to power.isPowerSaveMode,
        "freeStorageBytes" to stat.availableBytes.toDouble(),
        "totalStorageBytes" to stat.totalBytes.toDouble(),
        "uptimeMs" to SystemClock.elapsedRealtime().toDouble()
      )
    }

    Function("setAlarm") { hour: Int, minute: Int, message: String?, skipUi: Boolean ->
      val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
        putExtra(AlarmClock.EXTRA_HOUR, hour)
        putExtra(AlarmClock.EXTRA_MINUTES, minute)
        if (!message.isNullOrBlank()) putExtra(AlarmClock.EXTRA_MESSAGE, message)
        putExtra(AlarmClock.EXTRA_SKIP_UI, skipUi)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      startSafely(intent)
    }

    Function("setTimer") { seconds: Int, message: String?, skipUi: Boolean ->
      val intent = Intent(AlarmClock.ACTION_SET_TIMER).apply {
        putExtra(AlarmClock.EXTRA_LENGTH, seconds)
        if (!message.isNullOrBlank()) putExtra(AlarmClock.EXTRA_MESSAGE, message)
        putExtra(AlarmClock.EXTRA_SKIP_UI, skipUi)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      startSafely(intent)
    }

    Function("showAlarms") {
      startSafely(Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    AsyncFunction("listLaunchableApps") {
      val pm = context.packageManager
      val main = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val infos = if (Build.VERSION.SDK_INT >= 33) {
        pm.queryIntentActivities(main, PackageManager.ResolveInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        pm.queryIntentActivities(main, 0)
      }
      infos
        .map { mapOf("label" to it.loadLabel(pm).toString(), "packageName" to it.activityInfo.packageName) }
        .distinctBy { it["packageName"] }
        .sortedBy { it["label"]?.lowercase() }
    }

    Function("openApp") { packageName: String ->
      val launch = context.packageManager.getLaunchIntentForPackage(packageName)
      if (launch == null) {
        false
      } else {
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startSafely(launch)
      }
    }
  }

  private fun startSafely(intent: Intent): Boolean {
    return try {
      val activity = appContext.currentActivity
      if (activity != null) activity.startActivity(intent) else context.startActivity(intent)
      true
    } catch (e: Exception) {
      false
    }
  }

  private fun memoryInfo(): ActivityManager.MemoryInfo {
    val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    return ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
  }

  private fun readMhz(path: String): Int =
    try {
      File(path).readText().trim().toLong().div(1000).toInt()
    } catch (e: Exception) {
      0
    }

  private fun maxCpuFreqMhz(): Int {
    val cores = Runtime.getRuntime().availableProcessors()
    return (0 until cores).maxOfOrNull { readMhz("/sys/devices/system/cpu/cpu$it/cpufreq/cpuinfo_max_freq") } ?: 0
  }

  private fun currentCpuFreqsMhz(): List<Int> {
    val cores = Runtime.getRuntime().availableProcessors()
    return (0 until cores).map { readMhz("/sys/devices/system/cpu/cpu$it/cpufreq/scaling_cur_freq") }
  }

  /** Uygulamanın son çağrıdan bu yana tüm çekirdeklere oranla CPU kullanımı (%). */
  private fun appCpuPercent(): Double {
    val cpu = Process.getElapsedCpuTime()
    val wall = SystemClock.elapsedRealtime()
    val cores = Runtime.getRuntime().availableProcessors()
    val result = if (lastWallTimeMs > 0 && wall > lastWallTimeMs) {
      ((cpu - lastCpuTimeMs).toDouble() / ((wall - lastWallTimeMs) * cores)) * 100.0
    } else 0.0
    lastCpuTimeMs = cpu
    lastWallTimeMs = wall
    return result.coerceIn(0.0, 100.0)
  }
}
