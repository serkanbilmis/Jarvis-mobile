/**
 * Çevrimdışı Türkçe ses tanıma: whisper.cpp (whisper.rn).
 * Mikrofon 16 kHz mono PCM olarak okunur; her parçada ses seviyesi
 * hesaplanıp animasyona yayınlanır, konuşma bitince Whisper çalışır.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { initWhisper, type WhisperContext } from 'whisper.rn';
import LiveAudioStream from '@fugood/react-native-audio-pcm-stream';
import { requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import { base64ToBytes, bytesToBase64, bytesToInt16, concatBytes, Endpointer, levelFromInt16 } from '../core/audio';
import { modelUri, plainPath } from './modelManager';
import { levelBus } from '../state/store';

const SAMPLE_RATE = 16000;
let whisper: WhisperContext | null = null;
let loadedFile: string | null = null;
let recording = false;
let cancelCurrent: (() => void) | null = null;

export async function loadStt(fileName: string, threads: number): Promise<void> {
  if (whisper && loadedFile === fileName) return;
  await releaseStt();
  // iOS'ta Metal ile GPU hızlandırma; Android'de CPU (NEON) daha kararlı
  whisper = await initWhisper({ filePath: plainPath(modelUri(fileName)), useGpu: Platform.OS === 'ios' } as any);
  loadedFile = fileName;
  sttThreads = threads;
}

let sttThreads = 4;

export async function releaseStt(): Promise<void> {
  if (whisper) { try { await whisper.release(); } catch { /* yok say */ } }
  whisper = null;
  loadedFile = null;
}

export function isSttLoaded(): boolean {
  return whisper !== null;
}

/**
 * iOS ses oturumu: kayıt sırasında playAndRecord, bitince yalnızca çalma
 * (aksi halde JARVIS'in sesi hoparlör yerine ahizeden gelir).
 */
async function setRecordingMode(recording: boolean): Promise<void> {
  if (Platform.OS !== 'ios') return;
  await setAudioModeAsync({ allowsRecording: recording, playsInSilentMode: true } as any).catch(() => undefined);
}

export async function ensureMicPermission(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    // iOS izni, mikrofon ilk açıldığında NSMicrophoneUsageDescription metniyle sorulur
    const r = await requestRecordingPermissionsAsync();
    return r.granted;
  }
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: 'Mikrofon izni',
    message: 'JARVIS sesli komutlarınızı cihaz üzerinde, internete göndermeden işler.',
    buttonPositive: 'İzin ver',
    buttonNegative: 'Vazgeç',
  });
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

export interface ListenResult {
  text: string;
  /** Konuşma algılanmadıysa true */
  empty: boolean;
  audioMs: number;
  sttMs: number;
}

const BIAS_PROMPT = 'JARVIS, alarm kur, hatırlat, not al, uygulamayı aç, pil durumu, sistem durumu.';

/**
 * Konuşma bitene kadar dinler ve metne çevirir. stopListening() ile
 * elle bitirilebilir (bas-konuş kullanımı).
 */
export function listen(onPhase?: (p: 'listening' | 'transcribing') => void): Promise<ListenResult> {
  return new Promise((resolve, reject) => {
    if (!whisper) { reject(new Error('Ses tanıma modeli yüklü değil')); return; }
    if (recording) { reject(new Error('Zaten dinleniyor')); return; }

    const chunks: Uint8Array[] = [];
    const ep = new Endpointer();
    let finished = false;
    recording = true;
    onPhase?.('listening');

    const finish = async (reason: 'done' | 'timeout' | 'manual' | 'cancel') => {
      if (finished) return;
      finished = true;
      recording = false;
      cancelCurrent = null;
      try { LiveAudioStream.stop(); } catch { /* yok say */ }
      sub?.remove?.();
      levelBus.emit(0);
      void setRecordingMode(false);

      const pcm = concatBytes(chunks);
      const audioMs = (pcm.length / 2 / SAMPLE_RATE) * 1000;
      if (reason === 'cancel' || (!ep.speechDetected && reason !== 'manual') || audioMs < 300) {
        resolve({ text: '', empty: true, audioMs, sttMs: 0 });
        return;
      }
      onPhase?.('transcribing');
      const t0 = Date.now();
      try {
        const { promise } = whisper!.transcribeData(bytesToBase64(pcm), {
          language: 'tr',
          maxThreads: sttThreads,
          translate: false,
          prompt: BIAS_PROMPT,
          temperature: 0,
          beamSize: 1,
        } as any);
        const r = await promise;
        const text = cleanTranscript((r as any)?.result ?? '');
        resolve({ text, empty: !text, audioMs, sttMs: Date.now() - t0 });
      } catch (e) {
        reject(e);
      }
    };

    cancelCurrent = () => { void finish('cancel'); };
    manualStop = () => { void finish('manual'); };

    LiveAudioStream.init({
      sampleRate: SAMPLE_RATE,
      channels: 1,
      bitsPerSample: 16,
      ...(Platform.OS === 'android' ? { audioSource: 6 } : {}), // Android VOICE_RECOGNITION: gürültü bastırma + AGC
      bufferSize: 3200, // ~100 ms
      wavFile: '',
    } as any);

    const sub: any = LiveAudioStream.on('data', (b64: string) => {
      if (finished) return;
      const bytes = base64ToBytes(b64);
      chunks.push(bytes);
      const level = levelFromInt16(bytesToInt16(bytes));
      levelBus.emit(level);
      const chunkMs = (bytes.length / 2 / SAMPLE_RATE) * 1000;
      const st = ep.push(level, chunkMs);
      if (st === 'done' || st === 'timeout') void finish(st);
    });
    setRecordingMode(true).finally(() => { if (!finished) LiveAudioStream.start(); });
  });
}

let manualStop: (() => void) | null = null;

/** Bas-konuş: kullanıcı bıraktığında dinlemeyi bitirip metne çevirir */
export function stopListening(): void {
  manualStop?.();
  manualStop = null;
}

export function cancelListening(): void {
  cancelCurrent?.();
}

export function isRecording(): boolean {
  return recording;
}

/** Whisper'ın sessizlikte ürettiği kalıp halüsinasyonları temizler */
export function cleanTranscript(s: string): string {
  const t = s.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const junk = /^(altyazı|abone ol|izlediğiniz için teşekkürler|teşekkürler\.?|\.+|-+|müzik)$/i;
  return junk.test(t) ? '' : t;
}
