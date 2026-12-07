/**
 * JARVIS orkestratörü: açılış, model yükleme, ses → metin → komut/LLM →
 * ses akışı ve kalıcı hafıza.
 */
import { AppState as RNAppState } from 'react-native';
import { planForTier, planModel, type ModelPlan } from '../core/deviceProfile';
import { whisperBySize, type LlmTier } from '../core/models';
import { parseIntent } from '../core/intentParser';
import { parseModelReply, visiblePartial } from '../core/actionProtocol';
import { buildMessages, systemPrompt } from '../core/prompt';
import { SentenceStream } from '../core/sentences';
import { trUpperFirst } from '../core/turkish';
import { getState, setState, pushMessage, updateMessage, toast, type Settings } from '../state/store';
import * as db from './db';
import * as llm from './llm';
import * as stt from './stt';
import * as tts from './tts';
import { executeIntent } from './actions';
import { hasModel } from './modelManager';
import { readDeviceSnapshot, startStatsPolling } from './system';
import { setupNotifications } from './notifications';

let conversationId = 0;
let stopPolling: (() => void) | null = null;
let turnSeq = 0;

function currentPlan(): ModelPlan {
  const p = getState().plan;
  if (!p) throw new Error('Plan hazır değil');
  return p;
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const settings = { ...getState().settings, ...patch };
  setState({ settings });
  await db.setSetting('settings', settings);
}

/** Uygulama açılışı */
export async function boot(): Promise<void> {
  try {
    setState({ phase: 'boot', phaseDetail: 'Hafıza çekirdeği açılıyor' });
    await db.db();
    const saved = await db.getSetting<Partial<Settings>>('settings', {});
    setState((s) => ({ settings: { ...s.settings, ...saved } }));
    conversationId = await db.currentConversation();

    setState({ phaseDetail: 'Donanım taranıyor' });
    const { snap, name } = await readDeviceSnapshot();
    const override = getState().settings.tierOverride;
    const plan = override ? planForTier(snap, override) : planModel(snap);
    setState({ plan, deviceName: name });
    stopPolling?.();
    stopPolling = startStatsPolling();

    // Geçmiş mesajları ekrana getir
    const history = await db.recentMessages(conversationId, 12);
    setState({ messages: history.map((m, i) => ({ id: `h${i}`, role: m.role, text: m.content })) });

    const ready = await modelsPresent(plan);
    if (!ready) {
      setState({ phase: 'setup', tab: 'setup', phaseDetail: 'Modeller indirilmeli' });
      return;
    }
    await loadEngines();
  } catch (e) {
    setState({ phase: 'error', phaseDetail: e instanceof Error ? e.message : String(e) });
  }
}

export async function modelsPresent(plan: ModelPlan = currentPlan()): Promise<boolean> {
  return (await hasModel(plan.llm.fileName, 100_000_000)) && (await hasModel(whisperBySize(plan.whisper).fileName, 10_000_000));
}

export async function changeTier(tier: LlmTier | null): Promise<void> {
  await saveSettings({ tierOverride: tier });
  const { snap } = await readDeviceSnapshot();
  setState({ plan: tier ? planForTier(snap, tier) : planModel(snap), llmReady: false });
  await llm.releaseLlm();
}

/** STT + TTS + LLM yükler */
export async function loadEngines(): Promise<void> {
  const plan = currentPlan();
  setState({ phase: 'loading', phaseDetail: 'Ses sentezleyici hazırlanıyor' });
  try {
    if (!getState().ttsReady) {
      const mode = await tts.loadTts(2);
      setState({ ttsReady: mode !== 'none' });
      if (mode === 'system') toast('Piper sesi bulunamadı; sistem sesi kullanılıyor');
    }
    setState({ phaseDetail: 'Ses tanıma (Whisper) yükleniyor' });
    if (!stt.isSttLoaded()) {
      await stt.loadStt(whisperBySize(plan.whisper).fileName, plan.nThreads);
      setState({ sttReady: true });
    }
    setState({ phaseDetail: `${plan.llm.label} belleğe alınıyor` });
    await llm.loadLlm(plan, (pct) => setState({ phaseDetail: `${plan.llm.label} yükleniyor %${pct}` }));
    setState({ llmReady: true, phaseDetail: 'Isınma turu' });
    const facts = await db.relevantFacts('', 12);
    await llm.warmup(systemPrompt({ userName: getState().settings.userName, facts, now: new Date() }));
    setState({ phase: 'ready', phaseDetail: 'Çevrimiçi', tab: 'core' });
    setupNotifications().catch(() => undefined);
    greet();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    setState({ phase: 'error', phaseDetail: `Yükleme hatası: ${msg}` });
  }
}

function greet() {
  const h = new Date().getHours();
  const part = h < 6 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
  const name = getState().settings.userName;
  const text = `${part}${name ? ` ${name}` : ''} efendim. Tüm sistemler çevrimdışı ve hazır.`;
  pushMessage({ role: 'assistant', text, via: 'komut' });
  if (getState().settings.voiceEnabled) tts.speak(text);
}

/** "Benim adım Ali" gibi cümlelerden kalıcı bilgi öğrenir */
async function learnFromUtterance(text: string): Promise<void> {
  const m = /(?:^|benim\s+)ad[ıi]m\s+([A-ZÇĞİÖŞÜ][a-zçğıöşü]+|[a-zçğıöşü]{2,})(?:\s|$|\.|,)/i.exec(text);
  if (m && !/^(ne|nedir|neydi)$/i.test(m[1])) {
    const name = trUpperFirst(m[1]);
    await saveSettings({ userName: name });
    await db.saveFact(`Kullanıcının adı ${name}`);
  }
}

/** Bir kullanıcı mesajını işler (sesli veya yazılı) */
export async function handleUserText(text: string): Promise<void> {
  const input = text.trim();
  if (!input) return;
  const turn = ++turnSeq;
  tts.stopSpeaking();
  await llm.stop();

  const voice = getState().settings.voiceEnabled;
  pushMessage({ role: 'user', text: input });
  await db.addMessage(conversationId, 'user', input);
  learnFromUtterance(input).catch(() => undefined);

  const t0 = Date.now();
  // 1) Hızlı yol: kural tabanlı komutlar
  const intent = parseIntent(input);
  if (intent) {
    try {
      const reply = await executeIntent(intent);
      if (reply) {
        pushMessage({ role: 'assistant', text: reply, via: 'komut', ms: Date.now() - t0 });
        await db.addMessage(conversationId, 'assistant', reply);
        if (voice) tts.speak(reply);
      }
    } catch (e) {
      const msg = `İşlem başarısız oldu: ${e instanceof Error ? e.message : e}`;
      pushMessage({ role: 'assistant', text: msg, via: 'komut' });
    }
    setState({ activity: voice && tts.isSpeaking() ? 'speaking' : 'idle' });
    if (voice) tts.whenIdle().then(() => { if (turn === turnSeq) setState({ activity: 'idle' }); });
    return;
  }

  // 2) Yerel LLM
  if (!llm.isLoaded()) {
    pushMessage({ role: 'assistant', text: 'Dil modeli henüz yüklenmedi efendim. Kurulum sekmesinden modeli indirin.', via: 'komut' });
    return;
  }
  setState({ activity: 'thinking' });
  const plan = currentPlan();
  const [history, facts] = await Promise.all([
    db.recentMessages(conversationId, 24),
    db.relevantFacts(input, 12),
  ]);
  // Son kullanıcı mesajı zaten history'de: çıkar, buildMessages ekler
  if (history.length && history[history.length - 1].role === 'user') history.pop();

  const stats = getState().stats;
  const messages = buildMessages({
    userName: getState().settings.userName,
    facts,
    history,
    userText: input,
    now: new Date(),
    nCtx: plan.nCtx,
    reserveTokens: 384,
    deviceLine: stats ? `pil %${Math.round(stats.batteryPercent)}${stats.charging ? ' (şarjda)' : ''}` : undefined,
  });

  const msgId = pushMessage({ role: 'assistant', text: '', pending: true, via: 'llm' });
  const sentences = new SentenceStream();
  let spokenAny = false;
  let lastUi = 0;
  let inAction = false;

  try {
    const res = await llm.generate(
      messages,
      { maxTokens: 320, temperature: getState().settings.temperature },
      (acc, piece) => {
        if (turn !== turnSeq) return;
        const now = Date.now();
        if (now - lastUi > 60) {
          lastUi = now;
          updateMessage(msgId, { text: visiblePartial(acc) });
        }
        // Eylem etiketi başladıysa konuşmaya gönderme
        if (/<eylem|<eyl|<ey/i.test(acc)) inAction = true;
        if (voice && !inAction) {
          for (const s of sentences.push(piece)) {
            if (!spokenAny) setState({ activity: 'speaking' });
            spokenAny = true;
            tts.speak(s);
          }
        }
      },
    );
    if (turn !== turnSeq) return;

    const parsed = parseModelReply(res.text);
    let finalText = parsed.text;
    if (voice && !inAction) {
      const rest = sentences.flush();
      if (rest) tts.speak(rest);
    } else if (voice && !spokenAny && finalText) {
      tts.speak(finalText);
    }
    if (parsed.intent) {
      const actionReply = await executeIntent(parsed.intent);
      if (actionReply && !finalText.includes(actionReply)) {
        finalText = finalText ? `${finalText}\n${actionReply}` : actionReply;
        if (voice) tts.speak(actionReply);
      }
    }
    if (!finalText) finalText = '…';
    updateMessage(msgId, { text: finalText, pending: false, ms: Date.now() - t0 });
    setState({ tokensPerSec: Math.round(res.tokensPerSec * 10) / 10 });
    await db.addMessage(conversationId, 'assistant', finalText);
  } catch (e) {
    updateMessage(msgId, { text: `Bir hata oluştu: ${e instanceof Error ? e.message : e}`, pending: false });
  } finally {
    if (turn === turnSeq) {
      setState({ activity: tts.isSpeaking() ? 'speaking' : 'idle' });
      tts.whenIdle().then(() => { if (turn === turnSeq) setState({ activity: 'idle' }); });
    }
  }
}

/** Mikrofon düğmesi: dinle → yazıya dök → işle (sohbet modunda döngü) */
export async function voiceTurn(): Promise<void> {
  const s = getState();
  if (s.activity === 'listening') { stt.stopListening(); return; }
  if (s.activity === 'transcribing') return;
  if (!s.sttReady) { toast('Ses tanıma modeli hazır değil'); return; }
  tts.stopSpeaking();
  await llm.stop();
  if (!(await stt.ensureMicPermission())) { toast('Mikrofon izni verilmedi'); return; }

  try {
    const r = await stt.listen((p) => setState({ activity: p }));
    setState({ activity: 'idle' });
    if (r.empty) { toast('Ses algılanmadı'); return; }
    await handleUserText(r.text);
    if (getState().settings.continuous) {
      await tts.whenIdle();
      if (getState().activity === 'idle' && RNAppState.currentState === 'active') void voiceTurn();
    }
  } catch (e) {
    setState({ activity: 'idle' });
    toast(e instanceof Error ? e.message : String(e));
  }
}

export function interrupt(): void {
  turnSeq += 1;
  stt.cancelListening();
  tts.stopSpeaking();
  llm.stop().catch(() => undefined);
  setState({ activity: 'idle' });
}

export async function newSession(): Promise<void> {
  interrupt();
  conversationId = await db.newConversation();
  setState({ messages: [] });
  toast('Yeni oturum başlatıldı');
}
