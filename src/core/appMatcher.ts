/** Konuşmadaki uygulama adını ("vatsap", "kamerayı", "ayarlar") yüklü uygulamalarla eşleştirir. */
import { fold, levenshtein } from './turkishText';

export interface InstalledApp {
  label: string;
  packageName: string;
}

/** Türkçe/İngilizce takma adlar → etiket veya paket adında aranacak anahtarlar. */
const ALIASES: Record<string, string[]> = {
  kamera: ['camera', 'kamera'],
  ayarlar: ['settings', 'ayarlar'],
  ayar: ['settings', 'ayarlar'],
  mesajlar: ['messages', 'messaging', 'mesajlar', 'mms'],
  mesaj: ['messages', 'messaging', 'mesajlar'],
  telefon: ['dialer', 'phone', 'telefon', 'contacts'],
  rehber: ['contacts', 'kisiler', 'rehber'],
  kisiler: ['contacts', 'kisiler'],
  galeri: ['gallery', 'photos', 'galeri', 'fotograflar'],
  fotograflar: ['photos', 'gallery', 'fotograflar'],
  hesapmakinesi: ['calculator', 'hesapmakinesi'],
  saat: ['deskclock', 'clock', 'saat'],
  takvim: ['calendar', 'takvim'],
  harita: ['maps', 'haritalar'],
  haritalar: ['maps', 'haritalar'],
  tarayici: ['chrome', 'browser', 'internet', 'firefox'],
  internet: ['chrome', 'browser', 'internet'],
  muzik: ['music', 'muzik', 'spotify'],
  eposta: ['gmail', 'email', 'mail', 'outlook'],
  mail: ['gmail', 'email', 'mail'],
  vatsap: ['whatsapp'],
  vatsapp: ['whatsapp'],
  instagram: ['instagram'],
  insta: ['instagram'],
  youtube: ['youtube'],
  yutup: ['youtube'],
  dosyalar: ['files', 'documentsui', 'myfiles', 'dosyalar'],
  playstore: ['vending', 'playstore', 'googleplay'],
  magaza: ['vending', 'playstore'],
  notlar: ['notes', 'keep', 'notlar'],
  fener: ['flashlight', 'torch', 'fener'],
};

/** Türkçe belirtme/yönelme eklerini olası kök adaylarına dönüştürür: "kamerayı" → ["kamerayi","kamera"]. */
export function stemCandidates(name: string): string[] {
  const f = fold(name);
  const out = new Set<string>([f]);
  const suffixes = ['uygulamasini', 'uygulamasi', 'yi', 'yu', 'ni', 'nu', 'i', 'u', 'ya', 'ye', 'a', 'e'];
  for (const s of suffixes) {
    if (f.endsWith(s) && f.length - s.length >= 2) out.add(f.slice(0, -s.length));
  }
  return [...out];
}

function score(cand: string, app: InstalledApp): number {
  const label = fold(app.label);
  const pkg = app.packageName.toLowerCase().replace(/[^a-z0-9.]/g, '');
  const pkgParts = pkg.split('.');
  const keys = ALIASES[cand] ?? [cand];
  let best = 0;
  for (const key of keys) {
    if (!key) continue;
    if (label === key) best = Math.max(best, 100);
    else if (label.startsWith(key) || key.startsWith(label)) best = Math.max(best, label.length >= 3 ? 80 : 0);
    else if (label.includes(key)) best = Math.max(best, 70);
    if (pkgParts.includes(key)) best = Math.max(best, 75);
    else if (pkg.includes(key) && key.length >= 4) best = Math.max(best, 55);
    const d = levenshtein(label, key);
    const tol = key.length >= 7 ? 2 : key.length >= 4 ? 1 : 0;
    if (d <= tol) best = Math.max(best, 85 - d * 10);
  }
  return best;
}

export function matchApp(spoken: string, apps: InstalledApp[]): InstalledApp | null {
  const cands = stemCandidates(spoken);
  let best: { app: InstalledApp; s: number } | null = null;
  for (const app of apps) {
    for (const c of cands) {
      const s = score(c, app);
      if (s > 0 && (!best || s > best.s)) best = { app, s };
    }
  }
  return best && best.s >= 55 ? best.app : null;
}
