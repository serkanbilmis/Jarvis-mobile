# JARVIS Mobile — Claude Code için proje notları

- Hedef: Android (arm64-v8a) ve iOS 16.4+ (AlarmKit için iOS 26+), Expo SDK 57 / React Native yeni mimari, Expo Go DEĞİL (yerel modüller var).
- Komutlar: `npm test` (node:test + tsx), `npm run typecheck`, `npm run voice`, `npm run apk`, `npx expo run:android`.
- Saf mantık `src/core/` altında ve React Native'e bağımlı değildir; yeni komut/ayrıştırma davranışı eklerken önce `tests/core.test.ts`'e test yazın.
- Yerel kütüphaneler tek dosyada sarmalanır: llama.rn → `src/services/llm.ts`, whisper.rn → `stt.ts`, sherpa-onnx (Piper) → `tts.ts`. API değişikliği yalnızca bu dosyaları etkilemeli.
- Durum: `src/state/store.ts` (useSyncExternalStore). Yüksek frekanslı ses seviyesi `levelBus` ile React dışından akar; bunu setState'e taşımayın.
- İşletim sistemi eylemleri `modules/jarvis-system` üzerinden: Android Kotlin, iOS Swift (aynı JS arayüzü; iOS çağrıları Promise döner, JS her zaman await eder). Yeni izin: `app.json` (`android.permissions`, `ios.infoPlist`) ve `plugins/withJarvisNative.js`.
- iOS sınırları: yüklü uygulamalar listelenemez (URL şemaları `JarvisSystemModule.swift` + `LSApplicationQueriesSchemes`), sistem ayar panelleri açılamaz, alarm yalnızca AlarmKit (iOS 26+) ile; daha eski iOS'ta `actions.ts` bildirimle yedekler.
- Arayüz dili Türkçe; JS düzenli ifadelerinde `\b` Türkçe harflerde çalışmaz, boşluk tabanlı sınır kullanın.
