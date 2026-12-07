# J.A.R.V.I.S — Çevrimdışı Mobil Yapay Zekâ (Android + iOS)

React Native (Expo, yeni mimari) ile yazılmış, **tamamen cihaz üzerinde çalışan** Türkçe sesli asistan.
Kurulumdan sonra internet ya da ücretli API gerekmez.

| Katman | Teknoloji | Görev |
|---|---|---|
| Dil modeli | **Qwen 3.5** (0.8B / 2B / 4B / 9B, GGUF Q4_K_M) + **llama.rn** | Sohbet, akıl yürütme, eylem seçimi |
| Ses tanıma | **whisper.cpp** (whisper.rn), çok dilli q5_1 modeller | Çevrimdışı Türkçe konuşma → metin |
| Seslendirme | **Piper** Türkçe sesi (`tr_TR-fahrettin-medium`), sherpa-onnx motoru | Metin → doğal Türkçe ses |
| Hafıza | **SQLite** (expo-sqlite) | Konuşmalar, kullanıcı bilgileri, notlar, hatırlatıcılar |
| Sistem | Yerel modül (`modules/jarvis-system`): Android Kotlin, iOS Swift | RAM/CPU/pil/termal, alarm, zamanlayıcı, uygulama açma, fener |
| Arayüz | react-native-svg + Reanimated | Arc reactor, sese tepki veren enerji halkaları, canlı göstergeler |

---

## 1. Özellikler

- **Otomatik model seçimi:** Uygulama ilk açılışta RAM, çekirdek sayısı, en yüksek CPU frekansı, boş depolama,
  "düşük RAM cihazı" bayrağı ve yonga üreticisini okur; en uygun Qwen 3.5 modelini, bağlam penceresini,
  iş parçacığı sayısını ve GPU kullanımını seçer (`src/core/deviceProfile.ts`).

  | Telefonun bildirdiği RAM | Seçilen model | Dosya | Whisper |
  |---|---|---|---|
  | < 5 GB (3–4 GB'lık telefonlar) | Qwen 3.5 0.8B | ~0,55 GB | base / tiny |
  | 5–7 GB (6 GB'lık) | Qwen 3.5 2B | ~1,3 GB | base |
  | 7–11 GB (8 GB'lık) | Qwen 3.5 4B | ~2,8 GB | small |
  | ≥ 11 GB (12 GB+) | Qwen 3.5 9B | ~5,7 GB | small |

  Zayıf işlemcide (6'dan az çekirdek veya < 2 GHz) bir kademe küçültülür; yer yetmezse yine küçültülür.
  Qualcomm Snapdragon'da OpenCL ile GPU hızlandırma denenir, başarısız olursa CPU'ya düşer.
  KURULUM sekmesinden kademe elle de seçilebilir.

- **Hibrit komut motoru:** Sık kullanılan komutlar kural tabanlı Türkçe ayrıştırıcıyla milisaniyeler içinde
  ve LLM'e gitmeden işlenir; geri kalan her şey Qwen'e gider. Qwen de `<eylem>{…}</eylem>` etiketiyle işlem
  isteyebilir (küçük modellerde güvenilir olsun diye JSON onarımı yapılır).
- **Sesli komut örnekleri**
  - "Yarın sabah 6:45 için alarm kur" · "Beni yedi buçukta uyandır" · "5 dakikalık zamanlayıcı kur"
  - "10 dakika sonra bana su içmeyi hatırlat" · "Yarın saat 9'da toplantıyı hatırlat" · "Hatırlatıcılarımı göster"
  - "Not al: kapı kodu 4512" · "Notlarımı oku"
  - "WhatsApp'ı aç" · "Kamerayı aç" · "Wi-Fi ayarlarını aç" · "Feneri aç"
  - "Pil durumu nedir" · "Ne kadar RAM kullanılıyor" · "Sistem durumu" · "Saat kaç"
  - "Hatırla: en sevdiğim renk mavi" · "Benim adım Ali" · "Hakkımda neler biliyorsun"
  - "Sus" (konuşmayı keser) — çekirdeğe **basılı tutmak** da her şeyi durdurur.
- **Kalıcı hafıza:** Her mesaj SQLite'a yazılır; JARVIS önceki konuşmaları ve öğrendiği bilgileri
  bağlam bütçesine sığacak şekilde isteme ekler.
- **Fütüristik arayüz:** 4 sekme — ÇEKİRDEK (reaktör + sohbet), SİSTEM (canlı göstergeler, çekirdek
  başına frekans), ARŞİV (notlar, hatırlatıcılar, hafıza), KURULUM (analiz, modeller, tercihler).
  Halkalar mikrofona konuşurken sesinize, JARVIS konuşurken kendi sesinin zarfına göre titreşir.

## 2. Performans için yapılanlar

- Ses seviyesi React'i yeniden çizmeden doğrudan Reanimated paylaşılan değerine aktarılır; spektrum tek bir
  SVG `Path` olarak UI iş parçacığında hesaplanır (60 fps).
- LLM çıktısı **cümle cümle** seslendirilir; ilk cümle bitince konuşma başlar. Bir cümle çalarken sonraki
  sentezlenir (boru hattı).
- KV önbelleği 8 bit (`q8_0`) → bağlam belleği ~%45 azalır; `mmap` ile model RAM'e kopyalanmadan okunur;
  `mlock` yalnızca bol RAM'de açılır. Açılışta model "ısıtılır" (ilk yanıt gecikmesi düşer).
- İş parçacığı sayısı büyük çekirdek sayısına göre ayarlanır (8 çekirdekte 4).
- Göstergeler uygulama arka plandayken durur; APK yalnızca `arm64-v8a` içerir; model dosyaları sıkıştırılmaz.
- Whisper'a Türkçe dil zorlaması + komut sözlüğü istemi verilir; sessizlik halüsinasyonları temizlenir.

## 3. Kurulum (Windows bilgisayar + Android telefon)

### Ön koşullar
1. **Node.js 20 LTS veya üstü** — https://nodejs.org
2. Yerel derleme için **Android Studio** (içinde JDK 17 ve Android SDK gelir). Kurulumdan sonra
   SDK Manager'dan *Android SDK Platform 35/36* ve *NDK* bileşenlerini kurun.
   (İstemiyorsanız 3B'deki bulut derlemesini kullanın.)
3. Telefon: Android 8.0+ ve **64-bit (arm64)** işlemci. Önerilen: 6 GB+ RAM, 4 GB+ boş alan.

### 3A. Bilgisayarda APK derleme (önerilen)
```powershell
cd jarvis-mobile
powershell -ExecutionPolicy Bypass -File scripts\kurulum-windows.ps1 -Kur
```
Betik sırasıyla: bağımlılıkları kurar, Expo sürümlerini hizalar, birim testlerini çalıştırır,
Türkçe Piper sesini indirip APK'ya gömer, `dist\JARVIS.apk` dosyasını üretir ve (`-Kur` ile) USB'deki
telefona yükler. Telefonda *Geliştirici seçenekleri → USB hata ayıklama* açık olmalı.

Elle yapmak isterseniz:
```powershell
npm install
npx expo install --fix
npm test
npm run voice
npm run apk          # → dist\JARVIS.apk
adb install -r dist\JARVIS.apk
```

### 3B. Android SDK olmadan bulutta derleme
```powershell
powershell -ExecutionPolicy Bypass -File scripts\kurulum-windows.ps1 -Bulut
```
Ücretsiz bir Expo hesabıyla EAS sunucularında APK üretilir; verilen bağlantıyı telefonda açıp kurun
(*Bilinmeyen uygulamaları yükle* iznini verin).

### İlk açılış (tek seferlik)
1. Uygulama donanımı analiz eder ve **KURULUM** sekmesini açar.
2. Önerilen Qwen modelini ve Whisper modelini **İNDİR** ile indirin (Wi-Fi önerilir).
   *İnternetsiz yol:* dosyaları bilgisayarda indirip telefona kopyalayın, **DOSYADAN İÇE AKTAR** ile seçin:
   - `https://huggingface.co/unsloth/Qwen3.5-<KADEME>-GGUF` → `Qwen3.5-<KADEME>-Q4_K_M.gguf`
   - `https://huggingface.co/ggerganov/whisper.cpp` → `ggml-base-q5_1.bin` veya `ggml-small-q5_1.bin`
3. **SİSTEMLERİ BAŞLAT** → izinleri (mikrofon, bildirim, gerekirse "tam zamanlı alarm") onaylayın.
4. Bundan sonra uçak modunda bile çalışır.

## 3C. iPhone (iOS) kurulumu

Aynı kod iPhone'da da çalışır. Fark, Apple'ın kuralları:

| | Seçenek | Gerekenler |
|---|---|---|
| **Önerilen** | Windows'tan bulutta derleme (EAS) + Ad Hoc kurulum | Ücretsiz Expo hesabı + **ücretli Apple Developer Program** üyeliği |
| | TestFlight | Aynısı + App Store Connect'te uygulama kaydı |
| | Ücretsiz (Apple ID) | Bkz. §3D: GitHub Actions + Sideloadly/SideStore ya da Mac + Xcode; 7 günde bir yenileme |

Windows'tan:
```powershell
powershell -ExecutionPolicy Bypass -File scripts\kurulum-ios.ps1            # Ad Hoc (bağlantıyla kurulum)
powershell -ExecutionPolicy Bypass -File scripts\kurulum-ios.ps1 -TestFlight
```
Mac'ten: `npm install && npm run voice && npx expo prebuild -p ios && npm run ios`

**iPhone'da model seçimi:** iOS her uygulamaya ayrı bir bellek sınırı koyar ve aşan uygulamayı kapatır.
Uygulama bu sınırı (`os_proc_available_memory`) da okur ve modeli buna göre seçer. Uygulama,
sınırı yükselten `increased-memory-limit` yetkisini ister.

| iPhone | RAM | Beklenen model |
|---|---|---|
| iPhone 12 / 13 / 14 | 4 GB | Qwen 3.5 0.8B |
| iPhone 13 Pro / 14 Pro / 15 / 15 Plus | 6 GB | Qwen 3.5 2B |
| iPhone 15 Pro, 16 serisi, 17 | 8 GB | Qwen 3.5 4B |
| iPhone 17 Pro | 12 GB | Qwen 3.5 4B–9B (bellek sınırına göre) |

Dil modeli ve Whisper iPhone'da **Metal (GPU)** ile hızlandırılır.

**iOS'taki farklar (Apple'ın izin verdikleri):**
- **Alarm/zamanlayıcı:** iOS 26+'da **AlarmKit** ile gerçek alarm kurulur (sessiz modu ve odak modunu deler;
  ilk seferde izin sorulur). iOS 16.4–18'de yerine sesli bildirim kurulur.
- **Uygulama açma:** iOS yüklü uygulamaları listelemeye izin vermez; JARVIS bilinen uygulamaları URL şemasıyla
  açar (WhatsApp, Instagram, YouTube, Spotify, Telegram, Haritalar, Mesajlar, Fotoğraflar, Takvim, Müzik,
  Notlar, Kestirmeler, Chrome, Netflix…). Kamera ve Hesap Makinesi dışarıdan açılamaz. Liste
  `modules/jarvis-system/ios/JarvisSystemModule.swift` içinde genişletilebilir (yeni şema `app.json` →
  `LSApplicationQueriesSchemes`'e de eklenmeli).
- **Ayarlar:** iOS yalnızca uygulamanın kendi ayar sayfasını açmaya izin verir (Wi-Fi/Bluetooth paneli açılamaz).
- **Telemetri:** Pil sıcaklığı, gerilimi ve çekirdek frekansı iOS'ta yoktur. Çekirdek yükü, bellek, termal
  durum ve düşük güç modu gösterilir.
- **Fener, notlar, hatırlatıcılar, hafıza, sesli sohbet:** Android ile aynı.

## 3D. iPhone'a ücretsiz kurulum (ücretli Apple üyeliği olmadan)

Ücretsiz Apple ID ile kurulan uygulamaların imzası **7 günde bir yenilenmeli** ve aynı anda en fazla
3 uygulama kurulabilir. Büyük modeller için gereken "artırılmış bellek sınırı" yetkisi de yok; JARVIS bunu
ölçüp otomatik olarak daha küçük model seçer (8 GB'lık iPhone'da genelde 2B).

**Mac yoksa (Windows):**
1. Projeyi GitHub'a yükleyin. Depo **herkese açık (public)** ise macOS derlemesi ücretsiz ve sınırsızdır.
   Gizli (private) depoda ayda 2.000 ücretsiz dakika vardır ama macOS 10 kat sayılır; bu da ayda yaklaşık
   200 dakika, yani 4–6 derleme eder.
2. GitHub → **Actions** → **iOS IPA (ücretsiz kurulum)** → **Run workflow**. 25–40 dk sonra işlem
   sayfasının altındaki *Artifacts*'tan `JARVIS-ios-imzasiz` dosyasını indirip zip'ten çıkarın.
3. IPA'yı telefona kurun (ikisi de ücretsiz):
   - **Sideloadly** (en kolay): Apple'ın sitesinden iTunes ve iCloud'u kurun (Microsoft Store sürümünü değil),
     iPhone'u kabloyla bağlayın, Sideloadly'de Apple ID'nizi girin, IPA'yı sürükleyip *Start*'a basın.
     7 günde bir aynı işlemi tekrarlayın (uygulamayı silmeyin, verileriniz kalır).
   - **iloader + SideStore**: Bilgisayar yalnızca ilk kurulumda gerekir; sonrasında SideStore imzayı
     telefonda, internet üzerinden kendisi yeniler.
4. iPhone'da: **Ayarlar → Genel → VPN ve Cihaz Yönetimi** → Apple ID'nize güvenin.
   iOS 16+: **Ayarlar → Gizlilik ve Güvenlik → Geliştirici Modu**'nu açın (telefon yeniden başlar).

**Mac varsa:** `node scripts/free-signing.mjs` → `npx expo prebuild -p ios` → Xcode'da *Signing &
Capabilities*'te Team olarak "Personal Team" seçin → `npm run ios`. Ücretli üyeliğe geçerseniz
`node scripts/free-signing.mjs --geri` ile yetkileri geri alın.

## 4. Testler
```powershell
npm test          # 37 birim testi (iOS model seçimi dahil): model seçimi, Türkçe komutlar, saat/süre ayrıştırma,
                  # eylem protokolü, istem bütçesi, ses (base64/PCM/WAV/VAD), cümle akışı, uygulama eşleme
npm run typecheck # TypeScript denetimi
npm run doctor    # Expo bağımlılık uyumu
```
Cihaz üzerinde elle doğrulama listesi: `docs/TEST-PLANI.md`.

## 5. Proje yapısı
```
App.tsx                      Kök bileşen, sekmeler, açılış ekranı
src/core/                    Saf mantık (testli): deviceProfile, intentParser, actionProtocol,
                             prompt, audio, sentences, appMatcher, turkish, models
src/services/                assistant (orkestratör), llm, stt, tts, db, actions,
                             notifications, system, modelManager
src/ui/                      theme, components (ArcReactor, Gauge, Hud), screens (4 sekme)
modules/jarvis-system/       Yerel modül: android/ (Kotlin) + ios/ (Swift), Expo Modules API
plugins/withJarvisNative.js  Android manifest/OpenCL/arm64 + iOS ve Android'e Piper sesi gömme
scripts/                     fetch-voice, build-apk, kurulum-windows.ps1, kurulum-ios.ps1
tests/core.test.ts           Birim testleri (node:test + tsx)
```

## 6. Bilinmesi gerekenler
- **Piper hakkında:** Piper'ın kendi motoru (piper1-gpl) masaüstü/Python içindir ve Android'e doğrudan
  gömülemez. Aynı Piper ses modelleri burada **sherpa-onnx** motoruyla çalıştırılır (Android için
  yaygın ve resmî olarak desteklenen yol). Piper sesi yüklenemezse JARVIS Android'in yerleşik Türkçe
  TTS'ine düşer.
- **Alarm/zamanlayıcı**, Android'in standart `AlarmClock` arayüzüyle telefonun saat uygulamasına kurulur.
  **Hatırlatıcılar** yerel bildirimdir; Android 12+ için "Alarmlar ve hatırlatıcılar" izni istenebilir.
- **Uygulama açma** yalnızca başlatıcıda görünen uygulamalar içindir (Android 11+ paket görünürlüğü).
- iOS Swift modülü ve AlarmKit kodu Xcode ile derlenmedi (bu ortamda Mac yok); AlarmKit API'si iOS 26.x
  sürümlerinde değiştiyse derleme hatası `docs/SORUN-GIDERME.md`'deki iOS satırlarıyla çözülür.
- Proje bu ortamda derlenip gerçek cihazda çalıştırılmadı: saf mantık birim testleriyle ve TypeScript
  denetimiyle doğrulandı. Yerel kütüphanelerin (llama.rn, whisper.rn, react-native-sherpa-onnx) API'leri
  sürümden sürüme değişebildiği için ilk derlemede hata alırsanız `docs/SORUN-GIDERME.md`'ye bakın;
  her kütüphane tek bir dosyada sarmalandı (`src/services/llm.ts`, `stt.ts`, `tts.ts`).
- Lisanslar: Qwen 3.5 Apache-2.0, whisper.cpp / llama.rn / whisper.rn MIT, sherpa-onnx Apache-2.0.
  Piper ses modellerinin kendi lisansları vardır (her sesin `MODEL_CARD` dosyasına bakın).
