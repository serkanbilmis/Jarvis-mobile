/**
 * JARVIS orkestratörü: cihaz analizi → model kurulumu → dinle → anla → uygula/yanıtla → konuş.
 */
import { AppState as RNAppState, type AppStateStatus } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import JarvisSystem from '../../modules/jarvis-system';
import { analyzeDevice } from '../core/deviceAnalyzer';
import { parseIntent, type Intent } from '../core/intentParser';
import { llmSpec, llmVariant, parseLlmId } from '../core/modelCatalog';
import { buildSystemPrompt, toolCallToIntent, trimHistory, type ChatMessage } from '../core/prompt';
import { SentenceStreamer } from '../core/speechText';
import { getState, pushMessage, setState, type AssistantStatus } from '../state/store';
import { executeIntent, initNotifications } from './actions';
import * as db from './db';
import * as llm from './llm';
import { downloadModel, installedPath, scanInstalled } from './models';
import * as stt from './stt';
import * as tts from './tts';

const KEEP_AWAKE_TAG = 'jarvis-active';
const RELEASE_AFTER_BACKGROUND_MS = 10 * 60_000;

let busy = false;
let backgroundTimer: ReturnType<typeof setTimeout> | null = null;

function status(s: AssistantStatus, detail = '') {
  setState({ status: s, statusDetail: detail });
  if (s === 'thinking' || s === 'speaking' || s === 'listening') {
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
  } else {
    deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
  }
}

function chosenIds() {
  const s = getState();
  return { llmId: s.activeLlmId ?? s.recommendation!.llm.id, whisperId: s.activeWhisperId ?? s.recommendation!.whisper.id };
}

export async function boot(): Promise<void> {
  try {
    status('booting', 'Hafıza çekirdeği açılıyor…');
    await db.openDb();
    await db.pruneMessages();
    await initNotifications().catch(() => {});

    const history = await db.recentMessages(30);
    setState({
      messages: history.map((m) => ({ id: `db-${m.id}`, role: m.role, text: m.content, ts: m.created_at })),
    });

    status('booting', 'Donanım analiz ediliyor…');
    const profile = JarvisSystem.getDeviceProfile();
    const recommendation = analyzeDevice(profile);
    const [savedLlm, savedWhisper, savedSettings] = await Promise.all([
      db.getSetting('llm_id'),
      db.getSetting('whisper_id'),
      db.getSetting('ui_settings'),
    ]);
    setState({
      profile,
      recommendation,
      activeLlmId: savedLlm ?? recommendation.llm.id,
      activeWhisperId: savedWhisper ?? recommendation.whisper.id,
      ...(savedSettings ? { settings: { ...getState().settings, ...JSON.parse(savedSettings) } } : {}),
    });

    tts.initTts().catch(() => setState({ ttsEngine: 'none' }));
    scanInstalled();

    if (!recommendation.supported) {
      status('error', 'Bu cihaz yerel model çalıştırmayı desteklemiyor (64 bit ARM gerekli).');
      return;
    }
    const { llmId, whisperId } = chosenIds();
    if (installedPath(llmId) && installedPath(whisperId)) {
      await loadModels();
    } else {
      status('needs_setup', 'Yapay zekâ çekirdeği kurulmalı');
    }
    RNAppState.addEventListener('change', onAppStateChange);
  } catch (e) {
    status('error', `Başlatma hatası: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Önerilen (veya seçilen) modelleri indirir ve yükler. İnternet yalnızca bu adımda gerekir. */
export async function installModels(): Promise<void> {
  const { llmId, whisperId } = chosenIds();
  try {
    status('loading', 'Ses tanıma modeli indiriliyor…');
    await downloadModel(whisperId);
    status('loading', 'Dil modeli indiriliyor…');
    await downloadModel(llmId);
    await loadModels();
  } catch (e) {
    status('needs_setup', `İndirme tamamlanamadı: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function loadModels(): Promise<void> {
  const s = getState();
  const rec = s.recommendation!;
  const { llmId, whisperId } = chosenIds();
  const llmPath = installedPath(llmId);
  const whisperPath = installedPath(whisperId);
  if (!llmPath || !whisperPath) {
    status('needs_setup', 'Model dosyaları eksik');
    return;
  }
  const parsed = parseLlmId(llmId)!;
  // Kullanıcı önerilenden farklı model seçtiyse o modelin bağlam ayarını kullan
  const ctx = parsed.size === rec.llm.size ? rec.ctx : llmSpec(parsed.size).ctx;
  const useGpu = parsed.quant === 'Q4_0' && rec.useGpu;

  status('loading', 'Ses tanıma çekirdeği yükleniyor…');
  await stt.loadWhisper(whisperPath, rec.threads);

  status('loading', `${llmVariant(parsed.size, parsed.quant).label} belleğe yükleniyor…`);
  const t0 = Date.now();
  const info = await llm.loadModel(
    { modelPath: llmPath, ctx, threads: rec.threads, gpuLayers: useGpu ? rec.gpuLayers : 0 },
    (p) => setState({ statusDetail: `Model yükleniyor… %${Math.round(p * 100)}` }),
  );
  setState({ llmStats: { tokensPerSec: 0, gpu: info.gpu, device: info.device, ctx, threads: rec.threads } });
  status('idle', `Çevrimiçi · ${((Date.now() - t0) / 1000).toFixed(1)} sn'de yüklendi`);

  if (!getState().messages.length) {
    const hello = 'Tüm sistemler çevrimiçi. Size nasıl yardımcı olabilirim efendim?';
    pushMessage({ role: 'assistant', text: hello });
    if (getState().settings.autoSpeak) tts.speak(hello);
  }
}

export async function selectModels(ids: { llmId?: string; whisperId?: string }): Promise<void> {
  if (ids.llmId) {
    await db.setSetting('llm_id', ids.llmId);
    setState({ activeLlmId: ids.llmId });
  }
  if (ids.whisperId) {
    await db.setSetting('whisper_id', ids.whisperId);
    setState({ activeWhisperId: ids.whisperId });
  }
  const { llmId, whisperId } = chosenIds();
  if (installedPath(llmId) && installedPath(whisperId)) {
    await llm.releaseModel();
    await loadModels();
  } else {
    status('needs_setup', 'Seçilen model henüz indirilmedi');
  }
}

export async function updateSettings(patch: Partial<ReturnType<typeof getState>['settings']>): Promise<void> {
  const settings = { ...getState().settings, ...patch };
  setState({ settings });
  await db.setSetting('ui_settings', JSON.stringify(settings));
}

function onAppStateChange(next: AppStateStatus) {
  if (next === 'background') {
    if (stt.isRecording()) void stt.cancelListening();
    // Uzun süre arka planda kalırsa modeli bellekten çıkar (diğer uygulamalar için RAM bırak)
    backgroundTimer = setTimeout(() => {
      void llm.releaseModel();
      setState({ statusDetail: 'Bellek boşaltıldı; ilk komutta yeniden yüklenecek' });
    }, RELEASE_AFTER_BACKGROUND_MS);
  } else if (next === 'active' && backgroundTimer) {
    clearTimeout(backgroundTimer);
    backgroundTimer = null;
  }
}

async function ensureLoaded(): Promise<boolean> {
  if (llm.isLoaded()) return true;
  if (getState().status === 'needs_setup') return false;
  await loadModels();
  return llm.isLoaded();
}

// ---------------------------------------------------------------------------
// Konuşma akışı

async function runAction(intent: Intent, speakIt: boolean): Promise<boolean> {
  const res = await executeIntent(intent);
  if (!res) return false;
  pushMessage({ role: 'assistant', text: res.reply, action: res.badge });
  await db.addMessage('assistant', res.reply);
  if (speakIt) {
    status('speaking');
    tts.speak(res.reply);
  }
  return true;
}

function maxTokensFor(fromVoice: boolean): number {
  const thermal = getState().live?.thermalStatus ?? 0;
  if (thermal >= 3) return 160; // cihaz ısınıyorsa yanıtı kısalt
  return fromVoice ? 300 : 700;
}

export async function handleText(input: string, fromVoice = false): Promise<void> {
  const text = input.trim();
  if (!text) return;
  if (busy) await stopAll();
  busy = true;
  const speakIt = getState().settings.autoSpeak;

  try {
    const intent = parseIntent(text);
    if (intent.type === 'stop') {
      tts.stopSpeaking();
      status('idle');
      return;
    }

    pushMessage({ role: 'user', text });
    await db.addMessage('user', text);

    if (intent.type !== 'chat') {
      await runAction(intent, speakIt);
      await tts.whenIdle();
      return;
    }

    if (!(await ensureLoaded())) {
      pushMessage({ role: 'system', text: 'Dil modeli kurulu değil. Modeller sekmesinden kurulum yapın.' });
      return;
    }

    status('thinking', 'Düşünüyor…');
    const s = getState();
    const [memories, history] = await Promise.all([db.relevantMemories(text), db.recentMessages(24)]);
    const live = s.live;
    const deviceSummary = live
      ? `pil %${live.batteryPercent}${live.charging ? ' (şarjda)' : ''}, boş RAM ${(live.availRamBytes / 1024 ** 3).toFixed(1)} GB`
      : undefined;
    const system = buildSystemPrompt({ now: new Date(), memories, deviceSummary });
    // Son kullanıcı mesajı zaten veritabanında; geçmişten çıkar
    const past: ChatMessage[] = history.slice(0, -1).map((m) => ({ role: m.role, content: m.content }));
    const messages = trimHistory(system, past, text, s.llmStats?.ctx ?? 2048, maxTokensFor(fromVoice));

    const streamer = new SentenceStreamer(28);
    let lastFlush = 0;
    let spokeAny = false;
    const result = await llm.chat(messages, {
      maxTokens: maxTokensFor(fromVoice),
      useTools: true,
      onText: (_delta, full) => {
        const now = Date.now();
        if (now - lastFlush > 60) {
          setState({ streamingText: full });
          lastFlush = now;
        }
        if (speakIt) {
          for (const sentence of streamer.push(_delta)) {
            if (!spokeAny) status('speaking');
            spokeAny = true;
            tts.speak(sentence);
          }
        }
      },
    });
    setState({ streamingText: '' });

    if (result.tokensPerSec > 0) {
      setState((st) => ({ llmStats: st.llmStats ? { ...st.llmStats, tokensPerSec: result.tokensPerSec } : null }));
    }

    // Model bir araç çağırdıysa uygula
    let handledTool = false;
    for (const call of result.toolCalls) {
      const toolIntent = toolCallToIntent(call.name, call.arguments);
      if (toolIntent && (await runAction(toolIntent, speakIt))) handledTool = true;
    }

    if (result.text) {
      pushMessage({ role: 'assistant', text: result.text });
      await db.addMessage('assistant', result.text);
      if (speakIt) for (const rest of streamer.flush()) tts.speak(rest);
    } else if (!handledTool) {
      const fallback = 'Bunu yanıtlayamadım, farklı şekilde sorar mısınız?';
      pushMessage({ role: 'assistant', text: fallback });
      if (speakIt) tts.speak(fallback);
    }
    if (speakIt) {
      status('speaking');
      await tts.whenIdle();
    }
  } catch (e) {
    pushMessage({ role: 'system', text: `Hata: ${e instanceof Error ? e.message : String(e)}` });
  } finally {
    busy = false;
    setState({ streamingText: '' });
    if (getState().status !== 'listening') status('idle');
    if (fromVoice && getState().settings.handsFree && llm.isLoaded()) {
      // Eller serbest mod: yanıt bitince tekrar dinle
      void startListening();
    }
  }
}

export async function startListening(): Promise<void> {
  if (stt.isRecording()) return;
  if (!stt.isWhisperLoaded()) {
    pushMessage({ role: 'system', text: 'Ses tanıma modeli yüklü değil.' });
    return;
  }
  if (!(await stt.ensureMicPermission())) {
    pushMessage({ role: 'system', text: 'Mikrofon izni verilmedi.' });
    return;
  }
  if (tts.isSpeaking()) tts.stopSpeaking(); // söz kesme
  if (busy) await llm.stopGeneration();
  status('listening', 'Dinliyorum…');
  await stt.startListening(() => void finishListening());
}

export async function finishListening(): Promise<void> {
  if (!stt.isRecording()) return;
  status('transcribing', 'Ses çözümleniyor…');
  try {
    const text = await stt.stopAndTranscribe();
    if (!text) {
      status('idle', 'Konuşma algılanmadı');
      return;
    }
    status('idle');
    await handleText(text, true);
  } catch (e) {
    status('idle');
    pushMessage({ role: 'system', text: `Ses tanıma hatası: ${e instanceof Error ? e.message : String(e)}` });
  }
}

/** Mikrofon düğmesi: dinlemiyorsa başlat, dinliyorsa bitir. */
export async function toggleListening(): Promise<void> {
  if (stt.isRecording()) await finishListening();
  else await startListening();
}

export async function stopAll(): Promise<void> {
  tts.stopSpeaking();
  await llm.stopGeneration().catch(() => {});
  if (stt.isRecording()) await stt.cancelListening();
  status('idle');
}

/** Canlı sistem göstergelerini belirtilen aralıkla günceller. Durdurma fonksiyonu döndürür. */
export function startLiveStats(intervalMs = 1000): () => void {
  const tick = () => {
    try {
      setState({ live: JarvisSystem.getLiveStats() });
    } catch {}
  };
  tick();
  const id = setInterval(tick, intervalMs);
  return () => clearInterval(id);
}
