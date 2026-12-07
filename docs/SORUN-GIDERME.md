# Sorun Giderme

| Belirti | Olası neden / çözüm |
|---|---|
| `npm install` sırasında llama.rn / whisper.rn indirme hatası | Bu paketler kurulumda önceden derlenmiş yerel dosyaları indirir; vekil sunucu/antivirüs engelliyor olabilir. Tekrar deneyin veya `node node_modules/llama.rn/install/download-native-artifacts.js` çalıştırın. |
| `expo-module-gradle-plugin` bulunamadı | Eski Expo sürümü. `npx expo install --fix` çalıştırın veya yerel modülü `npx create-expo-module@latest --local` ile yeniden oluşturup `JarvisSystemModule.kt` dosyasını içine kopyalayın. |
| Gradle "OutOfMemoryError" | `android/gradle.properties` içinde `org.gradle.jvmargs=-Xmx4096m` olduğundan emin olun (eklenti bunu ayarlar). |
| Model yüklenirken uygulama kapanıyor | Model RAM için büyük. KURULUM → kademeyi bir küçültün. Diğer uygulamaları kapatın. |
| "GPU ile yükleme başarısız" uyarısı | Normal; Adreno 700 altı veya OpenCL'siz cihazlarda CPU'ya düşer. |
| Ses tanıma boş dönüyor | Mikrofon izni verilmemiş ya da çok sessiz ortam. Ayarlar → Uygulamalar → JARVIS → İzinler. |
| Türkçe tanıma zayıf | KURULUM'da daha büyük kademe seçin (Whisper "small"a geçer) ya da yazılı komut kullanın. |
| JARVIS sistem sesiyle konuşuyor | Piper sesi APK'ya gömülmemiş. `npm run voice` sonra yeniden derleyin. |
| `createTTS` hata veriyor | react-native-sherpa-onnx sürüm farkı: `src/services/tts.ts` içindeki `createTTS` seçeneklerini paketin README'sine göre düzenleyin (`modelPath.type: 'asset'`). |
| `transcribeData` bulunamadı | Eski whisper.rn. `npm i whisper.rn@latest` veya kaydı WAV dosyasına yazıp `transcribe(path, …)` kullanın (`src/services/stt.ts`). |
| Hatırlatıcı zamanında gelmiyor | Android 12+: Ayarlar → Uygulamalar → JARVIS → "Alarmlar ve hatırlatıcılar" iznini açın; pil optimizasyonundan muaf tutun. |
| "X adında bir uygulama bulamadım" | Uygulamanın başlatıcıdaki adını söyleyin; takma adlar `src/core/appMatcher.ts` içinde genişletilebilir. |
| **iOS:** `AlarmPresentation.Alert` / `AlarmConfiguration` derleme hatası | AlarmKit imzası iOS sürümüyle değişmiş olabilir. `JarvisSystemModule.swift` → `scheduleAlarm` içinde Xcode'un önerdiği imzayı kullanın; gerekirse `#if canImport(AlarmKit)` bloğunu kaldırın, JS bildirimle yedekler. |
| **iOS:** "Provisioning profile doesn't include the increased-memory-limit entitlement" | Apple Developer → Identifiers → com.jarvis.mobile → *Increased Memory Limit* ve *Extended Virtual Addressing* yeteneklerini açın; EAS bunu genelde otomatik yapar. Ücretsiz Apple ID'de bu yetkileri `app.json` → `ios.entitlements`'tan silin ve 0.8B/2B kullanın. |
| **iOS:** Model yüklenince uygulama kapanıyor | iOS bellek sınırı aşıldı. KURULUM'da bir küçük kademe seçin. |
| **iOS:** JARVIS'in sesi çok kısık / ahizeden geliyor | Kayıt sonrası ses oturumu değişmedi; uygulamayı yeniden başlatın. Sorun sürerse `stt.ts` → `setRecordingMode` kontrol edin. |
| **iOS:** Piper yerine sistem sesi | `npm run voice` sonra `npx expo prebuild -p ios --clean`; Xcode'da `models` mavi klasörünün "Copy Bundle Resources"ta olduğunu doğrulayın. |
| **iOS:** "X adında açabileceğim bir uygulama bulamadım" | Uygulama yüklü değil ya da şeması listede yok (bkz. README §3C). |
| **Ücretsiz kurulum:** Sideloadly "entitlement" / "maximum App ID" hatası | IPA'yı `free-signing.mjs` adımı olan iş akışından üretin. App ID sınırında (7 günde 10) aynı uygulamayı yeniden imzalayın, silip yeni ad vermeyin. |
| **Ücretsiz kurulum:** 7 gün sonra uygulama açılmıyor | İmza süresi doldu. Sideloadly'de aynı IPA ile yeniden kurun veya SideStore'da *Refresh* yapın; veriler korunur. |
| **GitHub Actions:** `pod install` / sherpa XCFramework indirme hatası | İşi yeniden çalıştırın (geçici ağ hatası). Sürerse `react-native-sherpa-onnx` sürümünü sabitleyin. |
| **iOS:** `Unrecognized generic type 'ArrayBuffer' in NativeModule spec` (Codegen) | `@dr.pogodin/react-native-fs` 2.39+ React Native 0.87 ister. Proje RN 0.86 (SDK 57) kullandığı için 2.38.1'e sabitlendi; SDK 58'e geçerken bu sabitlemeyi kaldırın. |
