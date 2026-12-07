#!/usr/bin/env node
/**
 * Yerel APK derlemesi: prebuild → gradle assembleRelease → dist/JARVIS.apk
 * Gerekenler: JDK 17, Android SDK (ANDROID_HOME), Node 20+
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const win = process.platform === 'win32';

function run(cmd, args, cwd = root) {
  console.log(`\n▶ ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: win });
  if (r.status !== 0) {
    console.error(`✗ Komut başarısız: ${cmd} ${args.join(' ')}`);
    process.exit(r.status ?? 1);
  }
}

if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT) {
  console.error('ANDROID_HOME tanımlı değil. Android Studio kurup SDK yolunu ayarlayın (README → Kurulum).');
  process.exit(1);
}

if (!existsSync(join(root, 'assets', 'piper-tr'))) run('node', ['scripts/fetch-voice.mjs']);
run('npx', ['expo', 'prebuild', '-p', 'android', '--clean', '--no-install']);
run(win ? 'gradlew.bat' : './gradlew', ['assembleRelease', '--no-daemon'], join(root, 'android'));

const apk = join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(apk)) { console.error('APK bulunamadı: ' + apk); process.exit(1); }
mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', 'JARVIS.apk');
copyFileSync(apk, out);
console.log(`\n✓ APK hazır: ${out}\n  Telefona kurmak için:  adb install -r "${out}"`);
