#!/usr/bin/env node
/**
 * Türkçe Piper sesini (sherpa-onnx biçiminde: .onnx + tokens.txt + espeak-ng-data)
 * indirir ve assets/piper-tr klasörüne açar. Derleme sırasında APK'ya gömülür,
 * böylece seslendirme kurulumdan sonra internetsiz çalışır.
 *
 * Kullanım:  node scripts/fetch-voice.mjs [fahrettin|dfki|fettah]
 * Gereken:  Node 18+, "tar" (Windows 10/11, macOS ve Linux'ta yerleşik)
 */
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const outDir = join(root, 'assets', 'piper-tr');
const tmp = join(root, 'assets', '.voice-tmp');
const BASE = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models';

const preferred = process.argv[2];
const voices = [...new Set([preferred, 'fahrettin', 'dfki', 'fettah'].filter(Boolean))];

if (existsSync(outDir) && readdirSync(outDir).some((f) => f.endsWith('.onnx'))) {
  console.log('✓ Piper sesi zaten mevcut:', outDir);
  process.exit(0);
}

async function download(url, file) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length') || 0);
  let got = 0;
  let last = 0;
  const body = Readable.fromWeb(res.body);
  body.on('data', (c) => {
    got += c.length;
    const now = Date.now();
    if (now - last > 500) {
      last = now;
      process.stdout.write(`\r  ${(got / 1048576).toFixed(1)} MB${total ? ` / ${(total / 1048576).toFixed(1)} MB` : ''}   `);
    }
  });
  await pipeline(body, createWriteStream(file));
  process.stdout.write('\n');
}

rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });

let ok = false;
for (const v of voices) {
  const name = `vits-piper-tr_TR-${v}-medium`;
  const url = `${BASE}/${name}.tar.bz2`;
  const archive = join(tmp, `${name}.tar.bz2`);
  try {
    console.log(`↓ ${name} indiriliyor…`);
    await download(url, archive);
    console.log('  arşiv açılıyor…');
    const r = spawnSync('tar', ['-xjf', archive, '-C', tmp], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('tar başarısız (bzip2 desteği gerekli)');
    const extracted = join(tmp, name);
    if (!existsSync(extracted)) throw new Error('beklenen klasör yok: ' + name);
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(join(root, 'assets'), { recursive: true });
    renameSync(extracted, outDir);
    ok = true;
    break;
  } catch (e) {
    console.warn(`  ✗ ${name}: ${e.message}`);
  }
}
rmSync(tmp, { recursive: true, force: true });

if (!ok) {
  console.error('\nPiper sesi indirilemedi. Uygulama yine de Android sistem sesiyle çalışır.');
  console.error('Elle kurulum: https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/ adresinden');
  console.error('"vits-piper-tr_TR-…-medium" arşivini indirip içeriğini assets/piper-tr klasörüne açın.');
  process.exit(1);
}

const size = (d) => readdirSync(d).reduce((a, f) => {
  const p = join(d, f);
  const s = statSync(p);
  return a + (s.isDirectory() ? size(p) : s.size);
}, 0);
console.log(`✓ Piper Türkçe sesi hazır: ${outDir} (${(size(outDir) / 1048576).toFixed(0)} MB)`);
