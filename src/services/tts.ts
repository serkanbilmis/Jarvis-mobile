/**
 * Çevrimdışı Türkçe seslendirme.
 * Birincil: Piper (sherpa-onnx, APK'ya gömülü "tr_TR-fahrettin-medium").
 * Yedek: Android'in yerleşik TTS motoru (expo-speech) — Piper yüklenemezse.
 *
 * Cümleler kuyruğa alınır; bir cümle çalarken sonraki sentezlenir (boru hattı),
 * böylece LLM hâlâ yazarken JARVIS konuşmaya başlar.
 */
import * as Speech from 'expo-speech';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { createTTS } from 'react-native-sherpa-onnx/tts';
import { encodeWav, envelope, floatToInt16 } from '../core/audio';
import { PIPER_VOICE } from '../core/modelCatalog';
import { toSpeakable } from '../core/speechText';
import { levelBus, setState, getState } from '../state/store';
import { cacheFile } from './models';

type Engine = Awaited<ReturnType<typeof createTTS>>;

let piper: Engine | null = null;
let engine: 'piper' | 'system' | 'none' = 'none';

interface Clip {
  uri: string;
  env: number[];
  durationMs: number;
}

const queue: string[] = [];
let running = false;
let generation = 0;
let player: AudioPlayer | null = null;
let envTimer: ReturnType<typeof setInterval> | null = null;
let clipCounter = 0;
let idleResolvers: (() => void)[] = [];

export async function initTts(): Promise<'piper' | 'system'> {
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false }).catch(() => {});
  try {
    piper = await createTTS({
      modelPath: { type: 'asset', path: PIPER_VOICE.assetDir },
      modelType: 'vits',
      numThreads: 2,
    } as Parameters<typeof createTTS>[0]);
    engine = 'piper';
  } catch (e) {
    console.warn('[tts] Piper yüklenemedi, sistem TTS kullanılacak', e);
    piper = null;
    engine = 'system';
  }
  setState({ ttsEngine: engine });
  return engine;
}

async function synth(text: string, gen: number): Promise<Clip | null> {
  if (!piper || gen !== generation) return null;
  const rate = getState().settings.speechRate;
  const audio = await piper.generateSpeech(text, { sid: 0, speed: rate } as never);
  if (gen !== generation) return null;
  const samples = audio.samples as unknown as number[];
  const wav = encodeWav(floatToInt16(samples), audio.sampleRate);
  clipCounter = (clipCounter + 1) % 8;
  const file = cacheFile(`jarvis-tts-${clipCounter}.wav`);
  if (file.exists) file.delete();
  file.create({ overwrite: true });
  await file.write(wav); // oynatmadan önce yazma bitmeli
  return {
    uri: file.uri,
    env: envelope(samples, audio.sampleRate, 30),
    durationMs: (samples.length / audio.sampleRate) * 1000,
  };
}

function playClip(clip: Clip, gen: number): Promise<void> {
  return new Promise((resolve) => {
    if (gen !== generation) return resolve();
    player?.remove();
    player = createAudioPlayer({ uri: clip.uri });
    const started = Date.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (envTimer) clearInterval(envTimer);
      envTimer = null;
      levelBus.emit(0, 'voice');
      resolve();
    };
    player.addListener('playbackStatusUpdate', (s: { didJustFinish?: boolean }) => {
      if (s.didJustFinish) finish();
    });
    // Konuşma zarfını reaktöre aktar (30 fps)
    envTimer = setInterval(() => {
      if (gen !== generation) return finish();
      const i = Math.floor(((Date.now() - started) / 1000) * 30);
      levelBus.emit(clip.env[Math.min(i, clip.env.length - 1)] ?? 0, 'voice');
    }, 33);
    // Güvenlik ağı: bitiş olayı gelmezse
    setTimeout(finish, clip.durationMs + 1500);
    player.play();
  });
}

function speakSystem(text: string, gen: number): Promise<void> {
  return new Promise((resolve) => {
    if (gen !== generation) return resolve();
    // Sistem TTS seviye bilgisi vermez; hafif yapay nabız üret
    let t = 0;
    envTimer = setInterval(() => {
      t += 1;
      levelBus.emit(0.35 + 0.3 * Math.abs(Math.sin(t / 3)), 'voice');
    }, 50);
    const done = () => {
      if (envTimer) clearInterval(envTimer);
      envTimer = null;
      levelBus.emit(0, 'voice');
      resolve();
    };
    Speech.speak(text, {
      language: 'tr-TR',
      rate: getState().settings.speechRate,
      pitch: 0.9,
      onDone: done,
      onStopped: done,
      onError: done,
    });
  });
}

async function run(gen: number) {
  running = true;
  // Boru hattı: bir cümle çalarken bir sonraki arka planda sentezlenir
  let next: Promise<Clip | null> | null = null;
  try {
    while (gen === generation && (queue.length || next)) {
      if (engine === 'system') {
        await speakSystem(queue.shift()!, gen);
        continue;
      }
      const current: Promise<Clip | null> = next ?? synth(queue.shift()!, gen);
      next = null;
      const clip = await current;
      if (queue.length) next = synth(queue.shift()!, gen).catch(() => null);
      if (clip) await playClip(clip, gen);
    }
  } catch (e) {
    console.warn('[tts] seslendirme hatası', e);
  } finally {
    if (gen === generation) {
      running = false;
      idleResolvers.forEach((r) => r());
      idleResolvers = [];
    }
  }
}

/** Metni seslendirme kuyruğuna ekler. */
export function speak(text: string): void {
  const clean = toSpeakable(text);
  if (!clean || engine === 'none') return;
  queue.push(clean);
  if (!running) void run(generation);
}

/** Kuyruk boşalıp son cümle bitene kadar bekler. */
export function whenIdle(): Promise<void> {
  if (!running && !queue.length) return Promise.resolve();
  return new Promise((r) => idleResolvers.push(r));
}

export function isSpeaking(): boolean {
  return running;
}

/** Konuşmayı anında keser (kullanıcı söz kestiğinde). */
export function stopSpeaking(): void {
  generation += 1;
  queue.length = 0;
  running = false;
  if (envTimer) clearInterval(envTimer);
  envTimer = null;
  try {
    player?.pause();
  } catch {}
  Speech.stop();
  levelBus.emit(0, 'voice');
  idleResolvers.forEach((r) => r());
  idleResolvers = [];
}

export async function releaseTts(): Promise<void> {
  stopSpeaking();
  player?.remove();
  player = null;
  if (piper) await piper.destroy();
  piper = null;
}
