/** JARVIS kişiliği, sohbet geçmişi kırpma ve LLM araç (tool) tanımları. */
import type { Intent, SystemTopic } from './intentParser';
import { trUpperFirst } from './turkishText';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export function formatDateTr(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${DAYS[d.getDay()]}`;
}

export function formatTimeTr(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "bugün 19:00", "yarın 08:30", "12 Aralık Cuma 09:00" */
export function formatWhenTr(d: Date, now: Date): string {
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(now)) / 86400000);
  const time = formatTimeTr(d);
  if (days === 0) return `bugün ${time}`;
  if (days === 1) return `yarın ${time}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${DAYS[d.getDay()]} ${time}`;
}

export function buildSystemPrompt(opts: { now: Date; userName?: string; memories: string[]; deviceSummary?: string }): string {
  const lines = [
    'Sen JARVIS\'sin: kullanıcının telefonunda tamamen çevrimdışı çalışan, zeki, nazik ve esprili bir kişisel yapay zekâ asistanısın.',
    'Kurallar:',
    '- Her zaman Türkçe yanıt ver. Yanıtların sesli okunacağı için kısa ve doğal ol (genellikle 1-3 cümle).',
    '- Kullanıcı ayrıntı isterse daha uzun ve yapılandırılmış yanıt verebilirsin.',
    '- Emin olmadığın bilgileri uydurma; internet erişimin olmadığını gerektiğinde belirt.',
    '- Alarm, zamanlayıcı, hatırlatıcı, not, uygulama açma veya sistem bilgisi gerektiğinde ilgili aracı çağır.',
    '- Kullanıcıya "efendim" diye hitap edebilirsin ama abartma.',
    `Şu an: ${formatDateTr(opts.now)}, saat ${formatTimeTr(opts.now)}.`,
  ];
  if (opts.userName) lines.push(`Kullanıcının adı: ${opts.userName}.`);
  if (opts.deviceSummary) lines.push(`Cihaz durumu: ${opts.deviceSummary}`);
  if (opts.memories.length) {
    lines.push('Kullanıcı hakkında hatırladıkların:');
    for (const m of opts.memories.slice(0, 12)) lines.push(`- ${m}`);
  }
  return lines.join('\n');
}

/** Türkçe metin için kaba token tahmini (Qwen tokenizer'ında ~3.2 karakter/token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.2) + 4;
}

/**
 * Bağlam penceresine sığacak şekilde en yeni mesajları tutar.
 * Yanıt için `reserve` token boş bırakılır.
 */
export function trimHistory(
  system: string,
  history: ChatMessage[],
  user: string,
  ctx: number,
  reserve = 512,
): ChatMessage[] {
  const budget = ctx - reserve - estimateTokens(system) - estimateTokens(user);
  const kept: ChatMessage[] = [];
  let used = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const t = estimateTokens(history[i].content);
    if (used + t > budget) break;
    kept.unshift(history[i]);
    used += t;
  }
  // Geçmiş asistan mesajıyla başlamasın (bazı sohbet şablonları user ile başlamayı bekler)
  while (kept.length && kept[0].role === 'assistant') kept.shift();
  return [{ role: 'system', content: system }, ...kept, { role: 'user', content: user }];
}

/** llama.rn `tools` parametresi için OpenAI biçiminde araç tanımları. */
export const LLM_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'set_alarm',
      description: 'Telefonun saat uygulamasında alarm kurar.',
      parameters: {
        type: 'object',
        properties: {
          hour: { type: 'integer', description: '0-23 arası saat' },
          minute: { type: 'integer', description: '0-59 arası dakika' },
          label: { type: 'string', description: 'Alarm etiketi' },
        },
        required: ['hour', 'minute'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_timer',
      description: 'Geri sayım zamanlayıcısı kurar.',
      parameters: {
        type: 'object',
        properties: { seconds: { type: 'integer' }, label: { type: 'string' } },
        required: ['seconds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_reminder',
      description: 'Belirtilen zamanda bildirimle hatırlatır. Zaman yerel saatle ISO 8601 biçimindedir.',
      parameters: {
        type: 'object',
        properties: {
          datetime: { type: 'string', description: 'Örn. 2026-12-08T09:00' },
          text: { type: 'string' },
        },
        required: ['datetime', 'text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_note',
      description: 'Kullanıcı için not kaydeder.',
      parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_app',
      description: 'Yüklü bir uygulamayı adıyla açar.',
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_system_status',
      description: 'Pil, bellek, depolama, işlemci veya sıcaklık bilgisini getirir.',
      parameters: {
        type: 'object',
        properties: {
          topic: { type: 'string', enum: ['genel', 'pil', 'bellek', 'depolama', 'islemci', 'sicaklik', 'model'] },
        },
        required: ['topic'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remember_fact',
      description: 'Kullanıcı hakkında kalıcı olarak hatırlanması gereken bir bilgiyi kaydeder.',
      parameters: { type: 'object', properties: { fact: { type: 'string' } }, required: ['fact'] },
    },
  },
] as const;

const TOPICS: SystemTopic[] = ['genel', 'pil', 'bellek', 'depolama', 'islemci', 'sicaklik', 'model'];

function int(v: unknown): number | null {
  const n = typeof v === 'string' ? parseInt(v, 10) : typeof v === 'number' ? Math.round(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Yerel saatle "YYYY-MM-DDTHH:mm" ayrıştırır (saat dilimi eki varsa onu da kabul eder). */
export function parseLocalIso(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** LLM'in araç çağrısını uygulamanın Intent yapısına çevirir; geçersizse null. */
export function toolCallToIntent(name: string, rawArgs: unknown): Intent | null {
  let args: Record<string, unknown> = {};
  try {
    args = typeof rawArgs === 'string' ? JSON.parse(rawArgs) : ((rawArgs ?? {}) as Record<string, unknown>);
  } catch {
    return null;
  }
  const str = (k: string) => (typeof args[k] === 'string' ? (args[k] as string).trim() : '');
  switch (name) {
    case 'set_alarm': {
      const h = int(args.hour);
      const m = int(args.minute) ?? 0;
      if (h == null || h < 0 || h > 23 || m < 0 || m > 59) return null;
      return { type: 'alarm', hour: h, minute: m, label: str('label') || undefined };
    }
    case 'set_timer': {
      const s = int(args.seconds);
      return s && s > 0 ? { type: 'timer', seconds: s, label: str('label') || undefined } : null;
    }
    case 'create_reminder': {
      const at = parseLocalIso(str('datetime'));
      const text = str('text');
      return at && text ? { type: 'reminder', at, text: trUpperFirst(text), defaulted: false } : null;
    }
    case 'add_note':
      return str('text') ? { type: 'note_add', text: str('text') } : null;
    case 'open_app':
      return str('name') ? { type: 'open_app', name: str('name') } : null;
    case 'get_system_status': {
      const t = str('topic') as SystemTopic;
      return { type: 'system', topic: TOPICS.includes(t) ? t : 'genel' };
    }
    case 'remember_fact':
      return str('fact') ? { type: 'remember', fact: str('fact') } : null;
    default:
      return null;
  }
}
