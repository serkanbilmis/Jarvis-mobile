#!/usr/bin/env node
/**
 * Ücretsiz Apple ID (Personal Team) ile imzalama için app.json'dan ücretli
 * üyelik gerektiren yetkileri kaldırır:
 *   - com.apple.developer.kernel.increased-memory-limit
 *   - com.apple.developer.kernel.extended-virtual-addressing
 * Bunlar olmadan iOS uygulama bellek sınırı düşer; JARVIS bunu ölçer ve
 * otomatik olarak daha küçük bir Qwen modeli seçer.
 * Geri almak için:  node scripts/free-signing.mjs --geri
 */
import { readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const file = join(root, 'app.json');
const backup = join(root, 'app.paid.json');

if (process.argv.includes('--geri')) {
  if (!existsSync(backup)) { console.log('Yedek yok (app.paid.json); değişiklik yapılmadı.'); process.exit(0); }
  copyFileSync(backup, file);
  console.log('✓ Ücretli yetkiler geri yüklendi.');
  process.exit(0);
}

const app = JSON.parse(readFileSync(file, 'utf8'));
const ios = app.expo.ios ?? {};
if (!ios.entitlements || !Object.keys(ios.entitlements).length) {
  console.log('✓ Kaldırılacak ücretli yetki yok.');
  process.exit(0);
}
if (!existsSync(backup)) copyFileSync(file, backup);
delete ios.entitlements;
writeFileSync(file, JSON.stringify(app, null, 2) + '\n');
console.log('✓ Ücretli yetkiler kaldırıldı (yedek: app.paid.json). Ücretsiz Apple ID ile imzalanabilir.');
