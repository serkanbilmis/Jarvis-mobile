/**
 * Sohbet istemi kurucu: sistem istemi + kalıcı hafıza + bağlam bütçesine
 * sığan son mesajlar.
 */
import { ACTION_DOCS } from './actionProtocol';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface PromptContext {
  userName?: string;
  facts: string[];
  history: ChatMessage[];
  userText: string;
  now: Date;
  /** Model bağlam penceresi (token) */
  nCtx: number;
  /** Yanıt için ayrılan token */
  reserveTokens: number;
  deviceLine?: string;
}

/** Türkçe metin için kaba token tahmini (Qwen tokenizer'ı ~3 karakter/token) */
export function estimateTokens(s: string): number {
  return Math.ceil(s.length / 3) + 4;
}

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export function turkishDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${DAYS[d.getDay()]}`;
}

export function turkishTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function systemPrompt(ctx: Pick<PromptContext, 'userName' | 'facts' | 'now' | 'deviceLine'>): string {
  const who = ctx.userName ? `Kullanıcının adı ${ctx.userName}. Ona "efendim" diye hitap edebilirsin.` : 'Kullanıcıya "efendim" diye hitap et.';
  const facts = ctx.facts.length
    ? `\nKullanıcı hakkında bildiklerin:\n${ctx.facts.slice(0, 20).map((f) => `- ${f}`).join('\n')}`
    : '';
  return `Sen JARVIS'sin: telefonda tamamen çevrimdışı çalışan, kibar, esprili ve son derece yetkin bir yapay zekâ asistanısın.
Her zaman Türkçe yanıt ver. Yanıtların sesli okunacağı için kısa tut (en fazla 3 cümle), madde işareti ve emoji kullanma.
Bilmediğin güncel bilgileri uydurma; internet erişimin olmadığını söyle.
Şu an: ${turkishDate(ctx.now)}, saat ${turkishTime(ctx.now)}.${ctx.deviceLine ? `\nCihaz: ${ctx.deviceLine}` : ''}
${who}${facts}

${ACTION_DOCS}`;
}

/** Bütçeye sığacak şekilde en yeni mesajları korur */
export function buildMessages(ctx: PromptContext): ChatMessage[] {
  const sys: ChatMessage = { role: 'system', content: systemPrompt(ctx) };
  const user: ChatMessage = { role: 'user', content: ctx.userText };
  let budget = ctx.nCtx - ctx.reserveTokens - estimateTokens(sys.content) - estimateTokens(user.content);
  const kept: ChatMessage[] = [];
  for (let i = ctx.history.length - 1; i >= 0; i--) {
    const m = ctx.history[i];
    if (m.role === 'system') continue;
    const cost = estimateTokens(m.content);
    if (cost > budget) break;
    budget -= cost;
    kept.unshift(m);
  }
  // Sohbet kullanıcı mesajıyla başlamalı (bazı şablonlar için)
  while (kept.length && kept[0].role !== 'user') kept.shift();
  return [sys, ...kept, user];
}
