import ExpoModulesCore
import UIKit
import AVFoundation
import Darwin
import SwiftUI
#if canImport(AlarmKit)
import AlarmKit
#endif

/// iOS'ta tek alarmda taşınan meta veri (AlarmKit bunu ister; içerik gerekmez)
#if canImport(AlarmKit)
@available(iOS 26.0, *)
struct JarvisAlarmMeta: AlarmMetadata {}
#endif

/**
 JARVIS sistem modülü (iOS). Android sürümüyle aynı JS arayüzünü sunar.
 iOS'un izin verdiği genel API'ler kullanılır:
  - Donanım/telemetri: ProcessInfo, os_proc_available_memory, host_processor_info, UIDevice
  - Alarm / zamanlayıcı: AlarmKit (iOS 26+). Daha eski iOS'ta false döner, JS bildirimle yedekler.
  - Uygulama açma: bilinen URL şemaları (iOS yüklü uygulamaları listelemeye izin vermez)
  - Fener: AVCaptureDevice torch
 */
public class JarvisSystemModule: Module {
  private var lastTicks: [[UInt32]] = []

  /// Söylenebilecek uygulamalar → URL şeması. Info.plist'te LSApplicationQueriesSchemes olarak da bildirilir.
  private static let knownApps: [(String, String)] = [
    ("WhatsApp", "whatsapp://"), ("Instagram", "instagram://"), ("YouTube", "youtube://"),
    ("Spotify", "spotify://"), ("Telegram", "tg://"), ("Google Haritalar", "comgooglemaps://"),
    ("Haritalar", "maps://"), ("Gmail", "googlegmail://"), ("Mail", "message://"),
    ("Mesajlar", "sms://"), ("FaceTime", "facetime://"), ("Fotoğraflar", "photos-redirect://"),
    ("Takvim", "calshow://"), ("Müzik", "music://"), ("Notlar", "mobilenotes://"),
    ("Kestirmeler", "shortcuts://"), ("App Store", "itms-apps://"), ("Podcastler", "podcasts://"),
    ("X", "twitter://"), ("TikTok", "snssdk1233://"), ("Netflix", "nflx://"),
    ("Chrome", "googlechrome://"), ("Facebook", "fb://"), ("Safari", "x-safari-https://www.google.com"),
    ("Ayarlar", UIApplication.openSettingsURLString)
  ]

  public func definition() -> ModuleDefinition {
    Name("JarvisSystem")

    OnCreate {
      DispatchQueue.main.async { UIDevice.current.isBatteryMonitoringEnabled = true }
    }

    // ---------- Donanım profili ----------
    AsyncFunction("getDeviceProfile") { () -> [String: Any] in
      let pi = ProcessInfo.processInfo
      let st = Self.storage()
      let avail = Double(os_proc_available_memory())
      return [
        "totalRamBytes": Double(pi.physicalMemory),
        "availRamBytes": avail,
        // iOS uygulama başına bellek sınırı: şu an kullanılan + hâlâ ayrılabilir olan
        "appMemoryLimitBytes": avail + Double(Self.appFootprint()),
        "cores": pi.activeProcessorCount,
        "maxFreqMHz": 0,
        "freeStorageBytes": st.free,
        "totalStorageBytes": st.total,
        "isLowRamDevice": pi.physicalMemory < UInt64(3) * 1024 * 1024 * 1024,
        "abis": ["arm64"],
        "socVendor": "Apple " + Self.machineId(),
        "manufacturer": "Apple",
        "model": Self.machineId(),
        "sdkInt": 0,
        "release": UIDevice.current.systemVersion
      ]
    }.runOnQueue(.main)

    // ---------- Canlı göstergeler ----------
    AsyncFunction("getLiveStats") { () -> [String: Any] in
      let pi = ProcessInfo.processInfo
      let st = Self.storage()
      let dev = UIDevice.current
      let level = dev.batteryLevel
      let charging = dev.batteryState == .charging || dev.batteryState == .full
      let thermal: Int
      switch pi.thermalState {
      case .nominal: thermal = 0
      case .fair: thermal = 1
      case .serious: thermal = 3
      case .critical: thermal = 4
      @unknown default: thermal = -1
      }
      let loads = self.coreLoads()
      let total = Double(pi.physicalMemory)
      let footprint = Double(Self.appFootprint())
      let avail = Double(os_proc_available_memory())
      return [
        "ramTotalBytes": total,
        // Sistem geneli boş + yeniden kullanılabilir (inactive) sayfalar
        "ramAvailBytes": min(total, Self.systemFreeBytes()),
        "lowMemory": avail < 200 * 1024 * 1024,
        "appNativeHeapBytes": footprint,
        "storageFreeBytes": st.free,
        "storageTotalBytes": st.total,
        "batteryPercent": level >= 0 ? Double(level) * 100 : -1,
        "charging": charging,
        "batteryTempC": -1,
        "batteryVoltageMv": 0,
        "batteryCurrentMa": 0,
        "thermalStatus": thermal,
        "thermalHeadroom": -1,
        "powerSave": pi.isLowPowerModeEnabled,
        "coreLoads": loads,
        "coreCurMHz": loads.map { _ in -1 }
      ]
    }.runOnQueue(.main)

    // ---------- Uygulamalar ----------
    AsyncFunction("listLaunchableApps") { () -> [[String: String]] in
      return Self.knownApps.compactMap { (label, scheme) in
        guard let url = URL(string: scheme) else { return nil }
        let builtIn = scheme == UIApplication.openSettingsURLString
        return (builtIn || UIApplication.shared.canOpenURL(url)) ? ["label": label, "packageName": scheme] : nil
      }
    }.runOnQueue(.main)

    AsyncFunction("openApp") { (target: String, promise: Promise) in
      guard let url = URL(string: target) else { promise.resolve(false); return }
      UIApplication.shared.open(url, options: [:]) { ok in promise.resolve(ok) }
    }.runOnQueue(.main)

    // ---------- Alarm / zamanlayıcı (AlarmKit, iOS 26+) ----------
    AsyncFunction("setAlarm") { (hour: Int, minute: Int, message: String, skipUi: Bool) async -> Bool in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let schedule = Alarm.Schedule.relative(.init(
          time: Alarm.Schedule.Relative.Time(hour: hour, minute: minute),
          repeats: .never))
        return await Self.scheduleAlarm(schedule, title: message)
      }
      #endif
      return false
    }

    AsyncFunction("setTimer") { (seconds: Int, message: String, skipUi: Bool) async -> Bool in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        // Geri sayım sunumu widget uzantısı gerektirir; bunun yerine sabit zamanlı alarm kurulur
        let schedule = Alarm.Schedule.fixed(Date().addingTimeInterval(TimeInterval(seconds)))
        return await Self.scheduleAlarm(schedule, title: message)
      }
      #endif
      return false
    }

    AsyncFunction("showAlarms") { () -> Bool in
      return false
    }

    AsyncFunction("alarmKitAvailable") { () -> Bool in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return true }
      #endif
      return false
    }

    // ---------- Ayarlar ----------
    // iOS yalnızca uygulamanın kendi ayar sayfasını açmaya izin verir.
    AsyncFunction("openSettings") { (panel: String, promise: Promise) in
      guard let url = URL(string: UIApplication.openSettingsURLString) else { promise.resolve(false); return }
      UIApplication.shared.open(url, options: [:]) { ok in promise.resolve(ok) }
    }.runOnQueue(.main)

    Function("canScheduleExactAlarms") { () -> Bool in true }
    Function("openExactAlarmSettings") { () -> Bool in true }

    // ---------- Fener ----------
    AsyncFunction("setTorch") { (on: Bool) -> Bool in
      guard let d = AVCaptureDevice.default(for: .video), d.hasTorch else { return false }
      do {
        try d.lockForConfiguration()
        if on { try d.setTorchModeOn(level: 1.0) } else { d.torchMode = .off }
        d.unlockForConfiguration()
        return true
      } catch {
        return false
      }
    }.runOnQueue(.main)
  }

  // MARK: - AlarmKit

  #if canImport(AlarmKit)
  @available(iOS 26.0, *)
  private static func scheduleAlarm(_ schedule: Alarm.Schedule, title: String) async -> Bool {
    let manager = AlarmManager.shared
    do {
      if manager.authorizationState == .notDetermined {
        _ = try await manager.requestAuthorization()
      }
      guard manager.authorizationState == .authorized else { return false }
      let stop = AlarmButton(text: "Durdur", textColor: .white, systemImageName: "stop.circle")
      let alert = AlarmPresentation.Alert(title: LocalizedStringResource(stringLiteral: title), stopButton: stop)
      let attributes = AlarmAttributes<JarvisAlarmMeta>(
        presentation: AlarmPresentation(alert: alert),
        metadata: JarvisAlarmMeta(),
        tintColor: Color.cyan)
      let config = AlarmManager.AlarmConfiguration<JarvisAlarmMeta>(
        countdownDuration: nil,
        schedule: schedule,
        attributes: attributes,
        stopIntent: nil,
        secondaryIntent: nil)
      _ = try await manager.schedule(id: UUID(), configuration: config)
      return true
    } catch {
      return false
    }
  }
  #endif

  // MARK: - Yardımcılar

  private static func machineId() -> String {
    var s = utsname()
    uname(&s)
    return withUnsafePointer(to: &s.machine) {
      $0.withMemoryRebound(to: CChar.self, capacity: 1) { String(cString: $0) }
    }
  }

  private static func storage() -> (free: Double, total: Double) {
    let url = URL(fileURLWithPath: NSHomeDirectory())
    let v = try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey, .volumeTotalCapacityKey])
    return (Double(v?.volumeAvailableCapacityForImportantUsage ?? 0), Double(v?.volumeTotalCapacity ?? 0))
  }

  /// Sistem geneli boş + etkin olmayan sayfa baytı (vm_statistics64)
  private static func systemFreeBytes() -> Double {
    var stats = vm_statistics64_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64_data_t>.size / MemoryLayout<integer_t>.size)
    let kr = withUnsafeMutablePointer(to: &stats) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        host_statistics64(mach_host_self(), HOST_VM_INFO64, $0, &count)
      }
    }
    guard kr == KERN_SUCCESS else { return 0 }
    var pageSize: vm_size_t = 0
    host_page_size(mach_host_self(), &pageSize)
    return Double(UInt64(stats.free_count) + UInt64(stats.inactive_count)) * Double(pageSize)
  }

  /// Uygulamanın fiziksel bellek ayak izi (Xcode'daki "Memory" ile aynı ölçü)
  private static func appFootprint() -> UInt64 {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let kr = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
      }
    }
    return kr == KERN_SUCCESS ? info.phys_footprint : 0
  }

  /// Çekirdek başına yük (0..1): iki çağrı arasındaki tik farkından hesaplanır
  private func coreLoads() -> [Double] {
    var cpuInfo: processor_info_array_t?
    var numInfo: mach_msg_type_number_t = 0
    var numCpus: natural_t = 0
    let kr = host_processor_info(mach_host_self(), PROCESSOR_CPU_LOAD_INFO, &numCpus, &cpuInfo, &numInfo)
    guard kr == KERN_SUCCESS, let info = cpuInfo else { return [] }
    defer {
      vm_deallocate(mach_task_self_, vm_address_t(UInt(bitPattern: info)),
                    vm_size_t(Int(numInfo) * MemoryLayout<integer_t>.stride))
    }
    var now: [[UInt32]] = []
    for i in 0..<Int(numCpus) {
      let b = Int(CPU_STATE_MAX) * i
      now.append([
        UInt32(bitPattern: info[b + Int(CPU_STATE_USER)]),
        UInt32(bitPattern: info[b + Int(CPU_STATE_SYSTEM)]),
        UInt32(bitPattern: info[b + Int(CPU_STATE_NICE)]),
        UInt32(bitPattern: info[b + Int(CPU_STATE_IDLE)])
      ])
    }
    let prev = lastTicks
    lastTicks = now
    guard prev.count == now.count else { return now.map { _ in -1 } }
    return zip(now, prev).map { cur, old in
      let busy = Double(cur[0] &- old[0]) + Double(cur[1] &- old[1]) + Double(cur[2] &- old[2])
      let idle = Double(cur[3] &- old[3])
      return busy + idle > 0 ? busy / (busy + idle) : 0
    }
  }
}
