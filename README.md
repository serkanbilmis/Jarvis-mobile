# J.A.R.V.I.S — Çevrimdışı Mobil Yapay Zekâ (Android)

Telefonunuzda **internet ve ücretli API olmadan** çalışan Türkçe sesli asistan.

| Katman | Açık kaynak bileşen | Görev |
|---|---|---|
| Dil modeli | **Qwen 3.5** (0.8B / 2B / 4B / 9B, GGUF) + **llama.rn** (llama.cpp) | Sohbet, araç çağırma |
| Ses tanıma | **whisper.cpp** (whisper.rn) | Çevrimdışı Türkçe konuşma → metin |
| Seslendirme | **Piper** `tr_TR-fahrettin-medium` (sherpa-onnx) | Çevrimdışı Türkçe metin → ses |
| Hafıza | **SQLite** (expo-sqlite) | Konuşmalar, notlar, hatırlatıcılar, kalıcı bilgiler |
| Arayüz | **React Native** (Expo SDK 58, New Architecture) | Fütüristik HUD |

---

## Özellikler

- **Otomatik model seçimi:** Uygulama ilk açılışta RAM, işlemci (çekirdek sayısı, frekans, SoC) ve boş depolamayı ölçer; en uygun Qwen 3.5 boyutunu, Whisper modelini, iş parçacığı sayısını, bağlam uzunluğunu ve GPU kullanımını seçer.

  | Cihaz RAM'i | Dil modeli | Ses tanıma |
  |---|---|---|
  | ≤ 3 GB | Qwen 3.5 0.8B | Whisper Tiny |
  | 4–6 GB | Qwen 3.5 2B | Whisper Base |
  | 8–10 GB | Qwen 3.5 4B | Whisper Small |
  | 12 GB + amiral gemisi işlemci, ya da 16 GB+ | Qwen 3.5 9B | Whisper Small |

  Boş RAM veya depolama yetmezse bir alt modele iner. Snapdragon 8 Gen 1 ve üstü (Adreno 7xx/8xx) cihazlarda **OpenCL GPU hızlandırma** ve GPU'ya uygun Q4_0 formatı seçilir; GPU başlatılamazsa otomatik olarak CPU'ya döner.
- **Sesli komutlar (Türkçe):**
  - Alarm: *"Sabah 7'de alarm kur"*, *"Yarın 6.30'da beni uyandır"*
  - Zamanlayıcı: *"5 dakikalık zamanlayıcı kur"*
  - Hatırlatıcı: *"10 dakika sonra ilacımı içmemi hatırlat"*, *"Cuma saat 10'da dişçiyi hatırlat"*
  - Not: *"Not al: süt ve ekmek"*, *"Notlarımı göster"*
  - Uygulama: *"WhatsApp'ı aç"*, *"Kamerayı aç"* (yazım hatalarına toleranslı eşleştirme)
  - Sistem: *"Sistem durumu"*, *"Pil durumu"*, *"Ne kadar RAM boş"*, *"Telefon ısındı mı"*
  - Hafıza: *"Hatırla: kahveyi şekersiz içerim"*, *"Konuşmayı sıfırla"*
  - Bunların dışındaki her şey Qwen 3.5'e gider. Model gerekirse aynı araçları kendisi de çağırabilir.
- **Arayüz:** Sese tepki veren enerji çekirdeği, dönen enerji halkaları, ses dalgası, canlı CPU çekirdek frekansları, RAM, pil ve sıcaklık göstergeleri, model hızı (token/sn) ve 4 sekmeli kontrol paneli (JARVIS · PANEL · HAFIZA · ÇEKİRDEK).
- **Performans:** Model yanıtı yazarken ilk cümle hazır olur olmaz konuşmaya başlar. Bir cümle çalınırken bir sonraki sentezlenir. KV önbelleği q8_0 kullanır, flash attention açıktır. Komutlar LLM'e gitmeden milisaniyede çalışır. Cihaz ısınınca yanıtlar kısalır. Uygulama 10 dakika arka planda kalınca model bellekten çıkarılır. Telemetri yalnız Panel ekranı açıkken 1 saniyede bir güncellenir.

---

## Kurulum (önerilen yol: bilgisayar gerekmez)

GitHub'ın ücretsiz bulut derleyicisi APK'yı sizin için üretir.

1. GitHub'da yeni bir depo oluşturun ve bu klasörün içeriğini yükleyin.
2. Depoda **Actions** sekmesine gidin. **JARVIS Android APK** iş akışını seçip **Run workflow** düğmesine basın. Derleme yaklaşık 25–40 dakika sürer.
3. Bitince çalıştırmanın sayfasında **Artifacts → JARVIS-apk** dosyasını indirin ve zip'i açın.
4. APK'yı telefona aktarıp açın. Android "bilinmeyen kaynaklar" izni isterse bu dosya için izin verin.
5. JARVIS'i açın. **ÇEKİRDEK** sekmesinde cihaz analizini ve önerilen modeli görürsünüz. **ÇEKİRDEĞİ KUR VE BAŞLAT** düğmesine basın.
   - Bu adım modelleri **bir kez** indirir: 0,6–6 GB arası. Wi-Fi kullanın.
   - Bitince JARVIS **uçak modunda bile** çalışır.
6. İlk sesli komutta mikrofon izni, ilk hatırlatıcıda bildirim izni istenir.

> Android 14 ve üstünde hatırlatıcıların tam dakikasında çalması için: *Ayarlar → Uygulamalar → JARVIS → Alarmlar ve hatırlatıcılar* iznini açın. Bu izin kapalıyken hatırlatıcılar birkaç dakika gecikebilir.

## Kurulum (alternatif: kendi bilgisayarınızda derleme)

Gereksinimler: Node.js 22, JDK 17 ve Android Studio (SDK ile NDK).

```bash
bash scripts/bootstrap.sh        # bağımlılıklar (Expo SDK 58 uyumlu)
npm test                         # birim testleri
bash scripts/fetch-voice.sh      # Piper Türkçe sesi
npx expo prebuild -p android --clean
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
adb install app/build/outputs/apk/release/app-release.apk   # USB hata ayıklama açık telefona
```

Geliştirme modu için `npx expo run:android` komutunu kullanın. Expo Go bu uygulamayı **çalıştıramaz**, çünkü yerel C++ modülleri var.

---

## Cihaz gereksinimleri

- Android 8.0 (API 26) ve üstü, **64 bit ARM (arm64-v8a)**
- En az 3 GB RAM. Akıcı bir deneyim için 6 GB+ önerilir.
- Seçilen modele göre 1–7 GB boş alan

## İzinler

Tümü işletim sisteminin standart izin çerçevesindedir:

| İzin | Neden |
|---|---|
| `RECORD_AUDIO` | Sesli komut (ses cihazdan çıkmaz) |
| `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED` | Hatırlatıcılar |
| `SET_ALARM` | Saat uygulamasında alarm ve zamanlayıcı kurma |
| `<queries>` başlatıcı filtresi | Yüklü uygulamaları adıyla bulup açma. Tüm paketleri görme izni (`QUERY_ALL_PACKAGES`) **kullanılmaz**. |
| `INTERNET` | Yalnızca ilk model indirmesi |

## Proje yapısı

```
App.tsx                         Sekmeler + arka plan
src/core/                       Saf mantık (birim testli)
  deviceAnalyzer.ts             RAM/CPU/depolama → model ve parametre seçimi
  modelCatalog.ts               Qwen 3.5 / Whisper / Piper kataloğu
  intentParser.ts, turkishTime.ts, turkishText.ts   Türkçe komut ve zaman ayrıştırma
  appMatcher.ts                 Konuşulan uygulama adı → paket eşleştirme
  prompt.ts                     JARVIS kişiliği, geçmiş kırpma, LLM araç tanımları
  speechText.ts, audio.ts       Cümle akışı, WAV/PCM, ses seviyesi, sessizlik algılama
src/services/                   llm (llama.rn), stt (whisper.rn), tts (Piper), db (SQLite),
                                models (indirme), actions (alarm/not/uygulama), assistant (orkestratör)
src/ui/                         ArcReactor, göstergeler, ekranlar
modules/jarvis-system/          Kotlin yerel modülü: donanım profili, canlı telemetri, alarm, uygulama açma
plugins/withJarvisAndroid.js    Manifest/gradle ayarları, Piper sesini APK'ya gömme
.github/workflows/android-apk.yml   Bulutta APK derleme
```

## Testler

```bash
npm test
```

Testler Türkçe zaman ve komut ayrıştırmayı (alarm, hatırlatıcı, "çeyrek kala", "buçukta", gün adları), cihaz analizine göre model seçimini, uygulama adı eşleştirmeyi, WAV kodlamayı, sessizlik algılamayı, cümle akışını, geçmiş kırpmayı ve araç çağrısı dönüşümünü kapsar.

## Sorun giderme

- **Model yüklenmiyor / uygulama kapanıyor:** ÇEKİRDEK sekmesinden bir alt boyut seçin. 2B, 4 GB'lık cihazlarda sınırda kalır.
- **Ses tanıma zayıf:** Whisper Small'a geçin ve telefonu ağzınıza 20–30 cm yakın tutun.
- **Ses robotik ya da yok:** Piper sesi APK'ya gömülemediyse Android'in kendi Türkçe TTS motoru kullanılır. Panelde "SESLENDİRME" satırını kontrol edin. Sistem TTS için *Ayarlar → Metin okuma* bölümünden Türkçe ses paketini indirin.
- **Derleme hatası (sürüm uyuşmazlığı):** `npx expo install --fix` çalıştırın. Başarılı bir derlemeden sonra `package-lock.json` dosyasını depoya ekleyin; böylece sonraki derlemeler aynı sürümleri kullanır.

## Lisanslar

Qwen 3.5 (Apache 2.0), llama.cpp, whisper.cpp ve sherpa-onnx (MIT / Apache 2.0), Piper sesleri (MIT, ses modeli kartlarına bakın). **Not:** Piper'ın yeni motoru `piper1-gpl` GPL-3.0 lisanslıdır. Bu proje Piper ses modellerini MIT/Apache lisanslı sherpa-onnx motoruyla çalıştırır, dolayısıyla GPL motorunu uygulamaya dahil etmez.
