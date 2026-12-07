package expo.modules.jarvissystem

import android.app.ActivityManager
import android.app.AlarmManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Debug
import android.os.PowerManager
import android.os.StatFs
import android.provider.AlarmClock
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * JARVIS sistem modülü: donanım analizi, canlı göstergeler ve işletim
 * sistemi eylemleri (alarm, zamanlayıcı, uygulama açma, ayarlar, fener).
 * Tüm eylemler Android'in standart, izin gerektiren/gerektirmeyen genel
 * API'leri üzerinden yapılır; root veya gizli API kullanılmaz.
 */
class JarvisSystemModule : Module() {

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var torchCameraId: String? = null

  override fun definition() = ModuleDefinition {
    Name("JarvisSystem")

    // ---------- Donanım profili (model seçimi için) ----------
    Function("getDeviceProfile") {
      val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val mi = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
      val stat = StatFs(context.filesDir.path)
      val socVendor = buildString {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          append(Build.SOC_MANUFACTURER).append(' ').append(Build.SOC_MODEL).append(' ')
        }
        append(Build.HARDWARE).append(' ').append(Build.BOARD)
      }
      mapOf(
        "totalRamBytes" to mi.totalMem.toDouble(),
        "availRamBytes" to mi.availMem.toDouble(),
        "cores" to Runtime.getRuntime().availableProcessors(),
        "maxFreqMHz" to maxCpuFreqMHz(),
        "freeStorageBytes" to stat.availableBytes.toDouble(),
        "totalStorageBytes" to stat.totalBytes.toDouble(),
        "isLowRamDevice" to am.isLowRamDevice,
        "abis" to Build.SUPPORTED_ABIS.toList(),
        "socVendor" to socVendor.trim(),
        "manufacturer" to Build.MANUFACTURER,
        "model" to Build.MODEL,
        "sdkInt" to Build.VERSION.SDK_INT,
        "release" to Build.VERSION.RELEASE
      )
    }

    // ---------- Canlı göstergeler ----------
    Function("getLiveStats") {
      val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val mi = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
      val stat = StatFs(context.filesDir.path)
      val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
      val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
      val status = battery?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
      val tempTenths = battery?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) ?: 0
      val voltage = battery?.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) ?: 0
      val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
      val currentUa = try { bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW) } catch (e: Exception) { 0 }
      val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      val thermal = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) pm.currentThermalStatus else -1
      val headroom = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        try { pm.getThermalHeadroom(10).toDouble() } catch (e: Exception) { -1.0 }
      } else -1.0
      val freqs = coreFrequencies()

      mapOf(
        "ramTotalBytes" to mi.totalMem.toDouble(),
        "ramAvailBytes" to mi.availMem.toDouble(),
        "lowMemory" to mi.lowMemory,
        "appNativeHeapBytes" to Debug.getNativeHeapAllocatedSize().toDouble(),
        "storageFreeBytes" to stat.availableBytes.toDouble(),
        "storageTotalBytes" to stat.totalBytes.toDouble(),
        "batteryPercent" to if (level >= 0 && scale > 0) level * 100.0 / scale else -1.0,
        "charging" to (status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL),
        "batteryTempC" to tempTenths / 10.0,
        "batteryVoltageMv" to voltage,
        "batteryCurrentMa" to currentUa / 1000.0,
        "thermalStatus" to thermal,
        "thermalHeadroom" to headroom,
        "powerSave" to pm.isPowerSaveMode,
        // Çekirdek başına anlık/azami frekans oranı (0..1): yük göstergesi
        "coreLoads" to freqs.map { it.first },
        "coreCurMHz" to freqs.map { it.second }
      )
    }

    // ---------- Uygulamalar ----------
    AsyncFunction("listLaunchableApps") {
      val pm = context.packageManager
      val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      @Suppress("DEPRECATION")
      val list = pm.queryIntentActivities(intent, 0)
      list.map {
        mapOf(
          "label" to it.loadLabel(pm).toString(),
          "packageName" to it.activityInfo.packageName
        )
      }.distinctBy { it["packageName"] }.sortedBy { (it["label"] as String).lowercase() }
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

    // ---------- Saat uygulaması: alarm / zamanlayıcı ----------
    Function("setAlarm") { hour: Int, minute: Int, message: String, skipUi: Boolean ->
      val i = Intent(AlarmClock.ACTION_SET_ALARM)
        .putExtra(AlarmClock.EXTRA_HOUR, hour)
        .putExtra(AlarmClock.EXTRA_MINUTES, minute)
        .putExtra(AlarmClock.EXTRA_MESSAGE, message)
        .putExtra(AlarmClock.EXTRA_SKIP_UI, skipUi)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      startSafely(i)
    }

    Function("setTimer") { seconds: Int, message: String, skipUi: Boolean ->
      val i = Intent(AlarmClock.ACTION_SET_TIMER)
        .putExtra(AlarmClock.EXTRA_LENGTH, seconds)
        .putExtra(AlarmClock.EXTRA_MESSAGE, message)
        .putExtra(AlarmClock.EXTRA_SKIP_UI, skipUi)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      startSafely(i)
    }

    Function("showAlarms") {
      startSafely(Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    // ---------- Ayarlar ----------
    Function("openSettings") { panel: String ->
      val action = when (panel) {
        "wifi" -> Settings.ACTION_WIFI_SETTINGS
        "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
        "display" -> Settings.ACTION_DISPLAY_SETTINGS
        "sound" -> Settings.ACTION_SOUND_SETTINGS
        "battery" -> Intent.ACTION_POWER_USAGE_SUMMARY
        "location" -> Settings.ACTION_LOCATION_SOURCE_SETTINGS
        "app" -> Settings.ACTION_APPLICATION_DETAILS_SETTINGS
        else -> Settings.ACTION_SETTINGS
      }
      val i = Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (panel == "app") i.data = Uri.parse("package:" + context.packageName)
      startSafely(i)
    }

    Function("canScheduleExactAlarms") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.canScheduleExactAlarms()
      } else true
    }

    Function("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val i = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
          .setData(Uri.parse("package:" + context.packageName))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startSafely(i)
      } else true
    }

    // ---------- Fener (izin gerektirmez) ----------
    Function("setTorch") { on: Boolean ->
      try {
        val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val id = torchCameraId ?: cm.cameraIdList.firstOrNull {
          cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
        }?.also { torchCameraId = it }
        if (id == null) false else { cm.setTorchMode(id, on); true }
      } catch (e: Exception) {
        false
      }
    }
  }

  private fun startSafely(intent: Intent): Boolean {
    return try {
      val activity = appContext.currentActivity
      if (activity != null) activity.startActivity(intent) else context.startActivity(intent)
      true
    } catch (e: ActivityNotFoundException) {
      false
    } catch (e: SecurityException) {
      false
    }
  }

  private fun readLong(path: String): Long =
    try { File(path).readText().trim().toLong() } catch (e: Exception) { -1L }

  private fun maxCpuFreqMHz(): Int {
    val n = Runtime.getRuntime().availableProcessors()
    var best = -1L
    for (i in 0 until n) {
      val v = readLong("/sys/devices/system/cpu/cpu$i/cpufreq/cpuinfo_max_freq")
      if (v > best) best = v
    }
    return if (best > 0) (best / 1000).toInt() else 0
  }

  /** (anlık/azami oranı, anlık MHz) çiftleri; okunamazsa -1 */
  private fun coreFrequencies(): List<Pair<Double, Int>> {
    val n = Runtime.getRuntime().availableProcessors()
    return (0 until n).map { i ->
      val cur = readLong("/sys/devices/system/cpu/cpu$i/cpufreq/scaling_cur_freq")
      val max = readLong("/sys/devices/system/cpu/cpu$i/cpufreq/cpuinfo_max_freq")
      if (cur > 0 && max > 0) Pair(cur.toDouble() / max, (cur / 1000).toInt()) else Pair(-1.0, -1)
    }
  }
}
