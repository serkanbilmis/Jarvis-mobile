/**
 * JARVIS Android yapılandırma eklentisi (expo prebuild sırasında çalışır):
 *  1. Android 11+ paket görünürlüğü: başlatılabilir uygulamaları listeleyebilmek için <queries>
 *  2. Büyük model belleği için largeHeap
 *  3. Yerel kütüphane çakışmalarını (libc++_shared, onnxruntime) çözer, .onnx dosyalarını sıkıştırmaz
 *  4. assets-native/models içindeki Piper sesini APK'ya kopyalar (çevrimdışı TTS)
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');

function withLauncherQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.queries = manifest.queries || [];
    const already = JSON.stringify(manifest.queries).includes('android.intent.category.LAUNCHER');
    if (!already) {
      manifest.queries.push({
        intent: [
          {
            action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
            category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
          },
        ],
      });
    }
    const app = manifest.application?.[0];
    if (app) {
      app.$['android:largeHeap'] = 'true';
      // Model dosyaları uygulama verisinde; yedeklemeye dahil edilmesin (GB'larca veri)
      app.$['android:allowBackup'] = 'false';
    }
    return cfg;
  });
}

const GRADLE_MARKER = '// jarvis-native-packaging';
const GRADLE_SNIPPET = `
    ${GRADLE_MARKER}
    packagingOptions {
        jniLibs {
            pickFirsts += ['**/libc++_shared.so', '**/libonnxruntime.so', '**/libfbjni.so']
        }
    }
    androidResources {
        noCompress += ['onnx', 'bin', 'gguf']
    }
`;

function withNativePackaging(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(GRADLE_MARKER)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(/android\s*\{/, (m) => `${m}${GRADLE_SNIPPET}`);
    }
    return cfg;
  });
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function withBundledVoice(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const src = path.join(cfg.modRequest.projectRoot, 'assets-native', 'models');
      const dst = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'assets', 'models');
      if (fs.existsSync(src)) {
        copyDir(src, dst);
        console.log('[jarvis] Piper ses modeli APK varlıklarına kopyalandı.');
      } else {
        console.warn('[jarvis] assets-native/models bulunamadı. "npm run fetch-voice" çalıştırın; aksi halde sistem TTS kullanılır.');
      }
      return cfg;
    },
  ]);
}

module.exports = function withJarvisAndroid(config) {
  config = withLauncherQueries(config);
  config = withNativePackaging(config);
  config = withBundledVoice(config);
  return config;
};
