/**
 * LLM eylem protokolü. Küçük modeller için yerel "tool calling" yerine basit,
 * dayanıklı bir etiket biçimi kullanılır:
 *   <eylem>{"tur":"alarm","saat":7,"dakika":30}</eylem>
 * Model yanıtında bu etiket varsa ayrıştırılıp Intent'e çevrilir.
 */
import type { Intent, SettingsPanel, SystemAspect } from './intentParser';

export const ACTION_DOCS = `Telefonda işlem yapman gerekirse yanıtının SONUNA tek satır ekle:
<eylem>{"tur":"...", ...}</eylem>
Geçerli türler:
- {"tur":"alarm","saat":7,"dakika":30}
- {"tur":"zamanlayici","saniye":300}
- {"tur":"hatirlatici","dakika_sonra":20,"metin":"..."}  veya  {"tur":"hatirlatici","saat":18,"dakika":0,"metin":"..."}
- {"tur":"not","metin":"..."}
- {"tur":"uygulama","ad":"whatsapp"}
- {"tur":"ayarlar","panel":"wifi|bluetooth|display|sound|battery|location|general"}
- {"tur":"fener","acik":true}
- {"tur":"sistem","konu":"battery|ram|storage|cpu|temperature|all"}
- {"tur":"hatirla","bilgi":"kullanıcı hakkında kalıcı bilgi"}
İşlem gerekmiyorsa etiket ekleme.`;

const TAG_RE = /<eylem>\s*([\s\S]*?)\s*<\/eylem>/i;

export interface ParsedReply {
  /** Etiketten arındırılmış, kullanıcıya gösterilecek/okunacak metin */
  text: string;
  intent: Intent | null;
  rawAction?: unknown;
}

function num(v: unknown): number | null {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** Düşünme bloklarını ve sohbet şablonu kalıntılarını temizler */
export function stripModelArtifacts(s: string): string {
  return s
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/i, '')
    .replace(/<\|im_(start|end)\|>/g, '')
    .replace(/<\|endoftext\|>/g, '')
    .trim();
}

/** Akış sırasında kullanıcıya gösterilecek kısmı verir (yarım etiketi gizler) */
export function visiblePartial(s: string): string {
  let t = stripModelArtifacts(s);
  const i = t.search(/<eylem|<eyl|<ey|<e$|<$/i);
  if (i >= 0) t = t.slice(0, i);
  return t.trimEnd();
}

export function actionToIntent(a: Record<string, unknown>, now: Date): Intent | null {
  const tur = str(a.tur ?? a.type).toLowerCase();
  switch (tur) {
    case 'alarm': {
      const h = num(a.saat), m = num(a.dakika) ?? 0;
      if (h === null || h < 0 || h > 23 || m < 0 || m > 59) return null;
      return { kind: 'alarm', hour: Math.floor(h), minute: Math.floor(m), label: str(a.etiket) || 'JARVIS' };
    }
    case 'zamanlayici':
    case 'zamanlayıcı': {
      const s = num(a.saniye) ?? (num(a.dakika) !== null ? (num(a.dakika) as number) * 60 : null);
      return s && s > 0 ? { kind: 'timer', seconds: Math.round(s), label: 'JARVIS zamanlayıcı' } : null;
    }
    case 'hatirlatici':
    case 'hatırlatıcı': {
      const text = str(a.metin) || 'Hatırlatma';
      const after = num(a.dakika_sonra);
      if (after !== null && after > 0) return { kind: 'reminder', at: new Date(now.getTime() + after * 60000), text };
      const h = num(a.saat);
      if (h !== null) {
        const d = new Date(now);
        d.setSeconds(0, 0);
        d.setHours(Math.floor(h), Math.floor(num(a.dakika) ?? 0));
        if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
        return { kind: 'reminder', at: d, text };
      }
      return null;
    }
    case 'not': {
      const text = str(a.metin);
      return text ? { kind: 'note_add', text } : null;
    }
    case 'uygulama': {
      const q = str(a.ad);
      return q ? { kind: 'open_app', query: q } : null;
    }
    case 'ayarlar': {
      const p = str(a.panel) as SettingsPanel;
      const ok: SettingsPanel[] = ['wifi', 'bluetooth', 'display', 'sound', 'battery', 'location', 'general'];
      return { kind: 'open_settings', panel: ok.includes(p) ? p : 'general' };
    }
    case 'fener':
      return { kind: 'flashlight', on: a.acik !== false && a.acik !== 'false' };
    case 'sistem': {
      const k = str(a.konu) as SystemAspect;
      const ok: SystemAspect[] = ['battery', 'ram', 'storage', 'cpu', 'temperature', 'all'];
      return { kind: 'system', aspect: ok.includes(k) ? k : 'all' };
    }
    case 'hatirla':
    case 'hatırla': {
      const f = str(a.bilgi);
      return f ? { kind: 'memory_save', fact: f } : null;
    }
    default:
      return null;
  }
}

/** Küçük modellerin bozuk JSON'unu onarmayı dener */
function lenientJson(s: string): Record<string, unknown> | null {
  const body = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let j = body.slice(start, end + 1);
  try {
    return JSON.parse(j);
  } catch {
    j = j
      .replace(/'/g, '"')
      .replace(/([{,]\s*)([A-Za-z_çğıöşü]+)\s*:/g, '$1"$2":')
      .replace(/,\s*}/g, '}');
    try {
      return JSON.parse(j);
    } catch {
      return null;
    }
  }
}

export function parseModelReply(raw: string, now: Date = new Date()): ParsedReply {
  const clean = stripModelArtifacts(raw);
  const m = TAG_RE.exec(clean);
  if (!m) return { text: clean.replace(/<\/?eylem>?/gi, '').trim(), intent: null };
  const obj = lenientJson(m[1]);
  const text = clean.replace(TAG_RE, '').trim();
  return { text, intent: obj ? actionToIntent(obj, now) : null, rawAction: obj ?? m[1] };
}
