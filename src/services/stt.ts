/**
 * Çevrimdışı Türkçe ses tanıma: whisper.cpp (whisper.rn) + 16 kHz PCM mikrofon akışı.
 * Mikrofon seviyesi canlı olarak levelBus'a yayınlanır (reaktör animasyonu),
 * konuşma bitince sessizlik algılayıcı kaydı otomatik durdurur.
 */
import { PermissionsAndroid } from 'react-native';
import LiveAudioStream from '@fugood/react-native-audio-pcm-stream';
import { initWhisper, type WhisperContext } from 'whisper.rn';
import { base64ToBytes, bytesToInt16, concatInt16, encodeWav, levelFromInt16, SilenceDetector } from '../core/audio';
import { cleanTranscript } from '../core/speechText';
import { levelBus } from '../state/store';
import { cacheFile } from './models';
import { errorText } from '../core/errors';

const SAMPLE_RATE = 16000;
const MAX_RECORD_MS = 30_000;

let whisper: WhisperContext | null = null;
let whisperPath: string | null = null;
let threads = 4;

let recording = false;
let chunks: Int16Array[] = [];
let startedAt = 0;
let detector: SilenceDetector | null = null;
let onAutoStop: (() => void) | null = null;
let streamInitialized = false;

export async function loadWhisper(path: string, nThreads: number): Promise<void> {
  if (whisper && whisperPath === path) return;
  if (whisper) await whisper.release();
  whisper = await initWhisper({ filePath: path });
  whisperPath = path;
  threads = Math.max(2, Math.min(nThreads, 4));
}

export function isWhisperLoaded(): boolean {
  return whisper != null;
}

export async function ensureMicPermission(): Promise<boolean> {
  const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: 'Mikrofon izni',
    message: 'JARVIS sesli komutlarınızı cihaz üzerinde, internete göndermeden tanır.',
    buttonPositive: 'İzin ver',
    buttonNegative: 'Vazgeç',
  });
  return res === PermissionsAndroid.RESULTS.GRANTED;
}

function initStream() {
  if (streamInitialized) return;
  LiveAudioStream.init({
    sampleRate: SAMPLE_RATE,
    channels: 1,
    bitsPerSample: 16,
    audioSource: 6, // VOICE_RECOGNITION: gürültü bastırma + AGC
    bufferSize: 3200, // 100 ms
    wavFile: '',
  } as Parameters<typeof LiveAudioStream.init>[0]);
  LiveAudioStream.on('data', (b64: string) => {
    if (!recording) return;
    const samples = bytesToInt16(base64ToBytes(b64));
    chunks.push(samples);
    const level = levelFromInt16(samples);
    levelBus.emit(level, 'mic');
    const chunkMs = (samples.length / SAMPLE_RATE) * 1000;
    const ended = detector?.push(level, chunkMs) ?? false;
    if (ended || Date.now() - startedAt > MAX_RECORD_MS) onAutoStop?.();
  });
  streamInitialized = true;
}

/** Dinlemeye başlar. Konuşma bitince `autoStop` çağrılır (eller serbest mod). */
export async function startListening(autoStop: () => void): Promise<void> {
  if (recording) return;
  initStream();
  chunks = [];
  startedAt = Date.now();
  detector = new SilenceDetector(0.25, 250, 1200);
  onAutoStop = autoStop;
  recording = true;
  LiveAudioStream.start();
}

export function isRecording(): boolean {
  return recording;
}

/** Kaydı durdurur ve Türkçe metne çevirir. Konuşma algılanmadıysa boş döner. */
export async function stopAndTranscribe(): Promise<string> {
  if (!recording) return '';
  recording = false;
  onAutoStop = null;
  LiveAudioStream.stop();
  levelBus.emit(0, 'mic');

  const pcm = concatInt16(chunks);
  chunks = [];
  if (pcm.length === 0) throw new Error('Mikrofondan ses verisi gelmedi (mikrofon başka bir uygulamada kullanılıyor olabilir).');
  if (pcm.length < SAMPLE_RATE * 0.4) return '';
  if (!whisper) throw new Error('Ses tanıma modeli yüklenmedi');

  const file = cacheFile('jarvis-input.wav');
  try {
    if (file.exists) file.delete();
    file.create({ overwrite: true });
    // write() asenkrondur: whisper dosyayı okumadan önce yazmanın bitmesi beklenmeli
    await file.write(encodeWav(pcm, SAMPLE_RATE));
  } catch (e) {
    throw new Error(`Ses dosyası yazılamadı: ${errorText(e)}`);
  }

  const { promise } = whisper.transcribe(file.uri, {
    language: 'tr',
    maxThreads: threads,
    temperature: 0,
    beamSize: 1,
    // Kısa bir Türkçe bağlam istemi, noktalama ve özel isim doğruluğunu artırır
    prompt: 'Merhaba Jarvis. Saat 7’de alarm kur, WhatsApp’ı aç, not al.',
  });
  let res: { result?: string };
  try {
    res = await promise;
  } catch (e) {
    throw new Error(`Whisper çözümleme hatası: ${errorText(e)}`);
  }
  return cleanTranscript(res.result ?? '');
}

export async function cancelListening(): Promise<void> {
  if (!recording) return;
  recording = false;
  onAutoStop = null;
  LiveAudioStream.stop();
  chunks = [];
  levelBus.emit(0, 'mic');
}

export async function releaseWhisper(): Promise<void> {
  if (whisper) await whisper.release();
  whisper = null;
  whisperPath = null;
}
