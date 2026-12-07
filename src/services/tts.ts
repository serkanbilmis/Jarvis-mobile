/**
 * Çevrimdışı Türkçe seslendirme: Piper sesi (VITS/ONNX), sherpa-onnx motoru ile.
 * Cümleler sıraya alınır; biri çalarken sonraki sentezlenir (boru hattı).
 * Çalma sırasında ses zarfı levelBus'a yayınlanır → halkalar konuşmaya göre titreşir.
 * Piper yüklenemezse Android'in yerleşik TTS motoruna (expo-speech) düşer.
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { createTTS } from 'react-native-sherpa-onnx/tts';
import { bytesToBase64, encodeWav, envelope } from '../core/audio';
import { cleanForSpeech } from '../core/sentences';
import { PIPER_VOICE_ASSET_DIR } from '../core/models';
import { levelBus } from '../state/store';

type Engine = { generateSpeech(text: string, opts?: unknown): Promise<{ samples: number[]; sampleRate: number }>; destroy(): Promise<void> };

let engine: Engine | null = null;
let mode: 'piper' | 'system' | 'none' = 'none';
const queue: string[] = [];
let running = false;
let generation = 0; // stop() çağrılınca artar, eski işler iptal olur
let player: AudioPlayer | null = null;
let envTimer: ReturnType<typeof setInterval> | null = null;
let idleResolvers: (() => void)[] = [];
let fileSeq = 0;

export function ttsMode(): typeof mode {
  return mode;
}

export async function loadTts(threads = 2): Promise<typeof mode> {
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'duckOthers' } as any).catch(() => undefined);
  try {
    engine = (await createTTS({
      modelPath: { type: 'asset', path: PIPER_VOICE_ASSET_DIR },
      modelType: 'vits',
      numThreads: threads,
      maxNumSentences: 1,
    } as any)) as unknown as Engine;
    mode = 'piper';
  } catch (e) {
    console.warn('[tts] Piper yüklenemedi, sistem TTS kullanılacak', e);
    engine = null;
    mode = 'system';
  }
  return mode;
}

export async function releaseTts(): Promise<void> {
  stopSpeaking();
  if (engine) { try { await engine.destroy(); } catch { /* yok say */ } }
  engine = null;
  mode = 'none';
}

/** Konuşma sırasına cümle ekler */
export function speak(text: string): void {
  const t = cleanForSpeech(text);
  if (!t) return;
  queue.push(t);
  if (!running) void run(generation);
}

export function isSpeaking(): boolean {
  return running;
}

/** Sıradaki tüm konuşma bitene kadar bekler */
export function whenIdle(): Promise<void> {
  if (!running && !queue.length) return Promise.resolve();
  return new Promise((r) => idleResolvers.push(r));
}

export function stopSpeaking(): void {
  generation += 1;
  queue.length = 0;
  if (player) { try { player.pause(); player.remove(); } catch { /* yok say */ } player = null; }
  if (envTimer) { clearInterval(envTimer); envTimer = null; }
  Speech.stop();
  levelBus.emit(0);
  running = false;
  const rs = idleResolvers; idleResolvers = []; rs.forEach((r) => r());
}

interface Clip { uri: string; env: number[]; fps: number }

async function synth(text: string): Promise<Clip | null> {
  if (!engine) return null;
  const audio = await engine.generateSpeech(text);
  const samples = audio.samples;
  const wav = encodeWav(samples, audio.sampleRate);
  fileSeq = (fileSeq + 1) % 8; // döngüsel 8 dosya: depolama birikmez
  const uri = `${FileSystem.cacheDirectory}tts-${fileSeq}.wav`;
  await FileSystem.writeAsStringAsync(uri, bytesToBase64(wav), { encoding: FileSystem.EncodingType.Base64 });
  return { uri, env: envelope(samples, audio.sampleRate, 30), fps: 30 };
}

function playClip(clip: Clip, gen: number): Promise<void> {
  return new Promise((resolve) => {
    if (gen !== generation) { resolve(); return; }
    const p = createAudioPlayer({ uri: clip.uri });
    player = p;
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      if (envTimer) { clearInterval(envTimer); envTimer = null; }
      sub.remove();
      try { p.remove(); } catch { /* yok say */ }
      if (player === p) player = null;
      resolve();
    };
    const sub = p.addListener('playbackStatusUpdate', (s: any) => { if (s?.didJustFinish) end(); });
    envTimer = setInterval(() => {
      if (gen !== generation) { end(); return; }
      const i = Math.floor((p.currentTime ?? 0) * clip.fps);
      levelBus.emit(clip.env[Math.min(i, clip.env.length - 1)] ?? 0);
    }, 33);
    p.play();
    // güvenlik: süre + 2 sn sonra yine de bitir
    setTimeout(end, (clip.env.length / clip.fps) * 1000 + 2000);
  });
}

function speakSystem(text: string, gen: number): Promise<void> {
  return new Promise((resolve) => {
    if (gen !== generation) { resolve(); return; }
    // Sistem TTS'inde gerçek zarf yok: konuşma boyunca yapay titreşim
    const t0 = Date.now();
    envTimer = setInterval(() => {
      const x = (Date.now() - t0) / 1000;
      levelBus.emit(0.35 + 0.3 * Math.abs(Math.sin(x * 9)) * Math.abs(Math.sin(x * 2.3)));
    }, 33);
    const fin = () => { if (envTimer) { clearInterval(envTimer); envTimer = null; } resolve(); };
    Speech.speak(text, { language: 'tr-TR', rate: 1.0, pitch: 0.9, onDone: fin, onStopped: fin, onError: fin });
  });
}

async function run(gen: number): Promise<void> {
  running = true;
  try {
    let pending: Promise<Clip | null> | null = null;
    let pendingText = '';
    while (gen === generation) {
      let clipP: Promise<Clip | null>;
      let text: string;
      if (pending) {
        clipP = pending; text = pendingText; pending = null;
      } else {
        if (!queue.length) break;
        text = queue.shift()!;
        if (mode !== 'piper') { await speakSystem(text, gen); continue; }
        clipP = synth(text).catch(() => null);
      }
      const clip = await clipP;
      if (gen !== generation) break;
      // Boru hattı: bu cümle çalarken bir sonrakini sentezle
      if (queue.length && mode === 'piper') {
        pendingText = queue.shift()!;
        pending = synth(pendingText).catch(() => null);
      }
      if (clip) await playClip(clip, gen);
      else await speakSystem(text, gen);
    }
  } finally {
    if (gen === generation) {
      running = false;
      levelBus.emit(0);
      const rs = idleResolvers; idleResolvers = []; rs.forEach((r) => r());
    }
  }
}
