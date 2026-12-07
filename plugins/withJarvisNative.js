/**
 * JARVIS yerel yapılandırma eklentisi (expo prebuild sırasında çalışır).
 * iOS: Piper sesini ios/models/piper-tr'ye kopyalar ve paket içine "models/piper-tr" olarak ekler.
 * Android:
 *  - Yüklü uygulamaları listeleyebilmek için <queries> (Android 11+ paket görünürlüğü)
 *  - OpenCL / Hexagon yerel kütüphaneleri (isteğe bağlı GPU/NPU hızlandırma)
 *  - largeHeap: büyük modeller için
 *  - Yalnızca arm64-v8a derleme (APK boyutunu ~%50 küçültür)
 *  - assets/piper-tr → android/app/src/main/assets/models/piper-tr kopyası
 *  - .onnx/.bin varlıklarını sıkıştırmama (daha hızlı yükleme)
 */
const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withGradleProperties,
  withAppBuildGradle,
  withDangerousMod,
  withXcodeProject,
  IOSConfig,
} = require('expo/config-plugins');

function withManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const m = cfg.modResults.manifest;

    // <queries>: başlatıcı uygulamalar + saat uygulaması
    m.queries = m.queries || [];
    const wanted = [
      { action: 'android.intent.action.MAIN', category: 'android.intent.category.LAUNCHER' },
      { action: 'android.intent.action.SET_ALARM' },
      { action: 'android.intent.action.SET_TIMER' },
    ];
    const q = { intent: wanted.map((w) => {
      const it = { action: [{ $: { 'android:name': w.action } }] };
      if (w.category) it.category = [{ $: { 'android:name': w.category } }];
      return it;
    }) };
    m.queries.push(q);

    const app = m.application && m.application[0];
    if (app) {
      app.$['android:largeHeap'] = 'true';
      app['uses-native-library'] = app['uses-native-library'] || [];
      for (const lib of ['libOpenCL.so', 'libcdsprpc.so']) {
        if (!app['uses-native-library'].some((x) => x.$['android:name'] === lib)) {
          app['uses-native-library'].push({ $: { 'android:name': lib, 'android:required': 'false' } });
        }
      }
    }
    return cfg;
  });
}

function withArm64Only(config) {
  return withGradleProperties(config, (cfg) => {
    const props = cfg.modResults.filter((p) => !(p.type === 'property' && p.key === 'reactNativeArchitectures'));
    props.push({ type: 'property', key: 'reactNativeArchitectures', value: 'arm64-v8a' });
    // Büyük model dosyalarıyla Gradle'ın bellek yetersizliğine düşmemesi için
    const jvm = props.find((p) => p.type === 'property' && p.key === 'org.gradle.jvmargs');
    if (jvm) jvm.value = '-Xmx4096m -XX:MaxMetaspaceSize=1024m';
    cfg.modResults = props;
    return cfg;
  });
}

function withNoCompress(config) {
  return withAppBuildGradle(config, (cfg) => {
    const marker = '// jarvis-no-compress';
    if (!cfg.modResults.contents.includes(marker)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /android\s*\{/,
        `android {\n    ${marker}\n    androidResources {\n        noCompress 'onnx', 'bin', 'gguf'\n    }\n`,
      );
    }
    return cfg;
  });
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function withPiperAssets(config) {
  return withDangerousMod(config, ['android', async (cfg) => {
    const root = cfg.modRequest.projectRoot;
    const src = path.join(root, 'assets', 'piper-tr');
    const dst = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'assets', 'models', 'piper-tr');
    if (fs.existsSync(src) && fs.readdirSync(src).some((f) => f.endsWith('.onnx'))) {
      copyDir(src, dst);
      console.log('[jarvis] Piper Türkçe sesi APK varlıklarına eklendi.');
    } else {
      console.warn('[jarvis] UYARI: assets/piper-tr bulunamadı. Önce "npm run voice" çalıştırın; aksi halde sistem TTS kullanılır.');
    }
    return cfg;
  }]);
}

// ---------------- iOS ----------------

function hasVoice(root) {
  const src = path.join(root, 'assets', 'piper-tr');
  return fs.existsSync(src) && fs.readdirSync(src).some((f) => f.endsWith('.onnx'));
}

/** assets/piper-tr → ios/<Uygulama>/models/piper-tr (uygulama paketine girer) */
function withPiperIosCopy(config) {
  return withDangerousMod(config, ['ios', async (cfg) => {
    const root = cfg.modRequest.projectRoot;
    if (!hasVoice(root)) {
      console.warn('[jarvis] UYARI: assets/piper-tr yok; iOS sistem sesine düşer. Önce "npm run voice".');
      return cfg;
    }
    // ios/models/piper-tr: Xcode referansı SOURCE_ROOT'a (ios/) göre çözülür
    copyDir(path.join(root, 'assets', 'piper-tr'), path.join(cfg.modRequest.platformProjectRoot, 'models', 'piper-tr'));
    console.log('[jarvis] Piper Türkçe sesi iOS paketine eklendi.');
    return cfg;
  }]);
}

/** "models" klasörünü Xcode'a klasör referansı (mavi klasör) olarak ekler: yapı korunur */
function withPiperIosResource(config) {
  return withXcodeProject(config, (cfg) => {
    const root = cfg.modRequest.projectRoot;
    if (!hasVoice(root)) return cfg;
    const project = cfg.modResults;
    const name = IOSConfig.XcodeUtils.getProjectName(root);
    const groupKey = project.findPBXGroupKey({ name }) || project.findPBXGroupKey({ path: name });
    const rel = 'models';
    if (groupKey && !project.hasFile(rel)) {
      // sourceTree SOURCE_ROOT: grubun kendi yolundan bağımsız olarak ios/models'ı gösterir
      project.addResourceFile(rel, { lastKnownFileType: 'folder', sourceTree: 'SOURCE_ROOT' }, groupKey);
    }
    return cfg;
  });
}

module.exports = function withJarvisNative(config) {
  // Android
  config = withManifest(config);
  config = withArm64Only(config);
  config = withNoCompress(config);
  config = withPiperAssets(config);
  // iOS
  config = withPiperIosCopy(config);
  config = withPiperIosResource(config);
  return config;
};
