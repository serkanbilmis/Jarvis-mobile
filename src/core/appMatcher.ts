/** Söylenen uygulama adını yüklü uygulamalarla eşleştirir */
import { levenshtein, matchKey } from './turkish';

export interface AppInfo {
  label: string;
  packageName: string;
}

/** Türkçe takma adlar → olası etiket/paket anahtar sözcükleri */
const ALIASES: Record<string, string[]> = {
  kamera: ['camera', 'kamera'],
  galeri: ['gallery', 'galeri', 'photos', 'fotograflar', 'google photos'],
  fotograflar: ['photos', 'gallery', 'galeri'],
  ayarlar: ['settings', 'ayarlar'],
  takvim: ['calendar', 'takvim'],
  'hesap makinesi': ['calculator', 'hesap makinesi'],
  saat: ['clock', 'saat', 'deskclock'],
  harita: ['maps', 'haritalar', 'harita'],
  haritalar: ['maps', 'haritalar'],
  muzik: ['music', 'muzik', 'spotify', 'youtube music'],
  telefon: ['phone', 'dialer', 'telefon'],
  rehber: ['contacts', 'kisiler', 'rehber'],
  kisiler: ['contacts', 'kisiler'],
  mesajlar: ['messages', 'mesajlar', 'messaging', 'mms'],
  mesaj: ['messages', 'mesajlar'],
  tarayici: ['chrome', 'browser', 'internet', 'firefox', 'tarayici'],
  internet: ['chrome', 'browser', 'internet'],
  posta: ['gmail', 'email', 'mail', 'e-posta'],
  'e posta': ['gmail', 'email', 'mail'],
  magaza: ['play store', 'play magaza', 'vending'],
  'play store': ['play store', 'play magaza', 'vending'],
  dosyalar: ['files', 'dosyalar', 'my files', 'dosyalarim'],
  notlar: ['notes', 'notlar', 'keep', 'samsung notes'],
  youtube: ['youtube'],
  whatsapp: ['whatsapp'],
  vatsap: ['whatsapp'],
  instagram: ['instagram'],
  insta: ['instagram'],
  twitter: ['x', 'twitter'],
  x: ['x', 'twitter'],
};

export interface AppMatch {
  app: AppInfo;
  score: number;
}

function scoreName(q: string, label: string, pkg: string): number {
  const l = matchKey(label);
  const p = pkg.toLowerCase();
  if (l === q) return 1;
  if (l.startsWith(q) || q.startsWith(l)) return 0.92;
  if (l.split(' ').includes(q)) return 0.9;
  if (p.split('.').includes(q.replace(/ /g, ''))) return 0.88;
  if (l.includes(q)) return 0.8;
  if (p.includes(q.replace(/ /g, ''))) return 0.75;
  const d = levenshtein(q, l);
  const sim = 1 - d / Math.max(q.length, l.length);
  return sim >= 0.7 ? sim * 0.85 : 0;
}

export function matchApp(query: string, apps: AppInfo[]): AppMatch | null {
  const q = matchKey(query).replace(/\b(uygulamasi|uygulama|app)\b/g, '').trim();
  if (!q) return null;
  const candidates = [q, ...(ALIASES[q] ?? []).map(matchKey)];
  let best: AppMatch | null = null;
  for (const app of apps) {
    for (const c of candidates) {
      const s = scoreName(c, app.label, app.packageName) * (c === q ? 1 : 0.97);
      if (!best || s > best.score) best = { app, score: s };
    }
  }
  return best && best.score >= 0.6 ? best : null;
}
