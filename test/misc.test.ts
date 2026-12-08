import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchApp, stemCandidates } from '../src/core/appMatcher';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToInt16,
  encodeWav,
  floatToInt16,
  levelFromInt16,
  SilenceDetector,
} from '../src/core/audio';
import { SentenceStreamer, stripThinking, toSpeakable } from '../src/core/speechText';
import { buildSystemPrompt, formatWhenTr, parseLocalIso, toolCallToIntent, trimHistory } from '../src/core/prompt';

const APPS = [
  { label: 'WhatsApp', packageName: 'com.whatsapp' },
  { label: 'Kamera', packageName: 'com.sec.android.app.camera' },
  { label: 'Ayarlar', packageName: 'com.android.settings' },
  { label: 'YouTube', packageName: 'com.google.android.youtube' },
  { label: 'Spotify', packageName: 'com.spotify.music' },
  { label: 'Hesap Makinesi', packageName: 'com.sec.android.app.popupcalculator' },
  { label: 'Chrome', packageName: 'com.android.chrome' },
];

test('uygulama eşleştirme (ekler, takma adlar, yazım hataları)', () => {
  assert.ok(stemCandidates('kamerayı').includes('kamera'));
  assert.equal(matchApp('whatsapp', APPS)?.packageName, 'com.whatsapp');
  assert.equal(matchApp('vatsap', APPS)?.packageName, 'com.whatsapp');
  assert.equal(matchApp('kamerayı', APPS)?.packageName, 'com.sec.android.app.camera');
  assert.equal(matchApp('ayarları', APPS)?.packageName, 'com.android.settings');
  assert.equal(matchApp('yutup', APPS)?.packageName, 'com.google.android.youtube');
  assert.equal(matchApp('hesap makinesi', APPS)?.packageName, 'com.sec.android.app.popupcalculator');
  assert.equal(matchApp('internet', APPS)?.packageName, 'com.android.chrome');
  assert.equal(matchApp('netflix', APPS), null);
});

test('base64 gidiş-dönüş', () => {
  for (const len of [0, 1, 2, 3, 4, 5, 100, 1001]) {
    const bytes = new Uint8Array(len).map((_, i) => (i * 37 + 11) & 0xff);
    const b64 = bytesToBase64(bytes);
    assert.equal(b64, Buffer.from(bytes).toString('base64'));
    assert.deepEqual(base64ToBytes(b64), bytes);
  }
});

test('WAV başlığı geçerli', () => {
  const pcm = floatToInt16([0, 0.5, -0.5, 1, -1]);
  assert.deepEqual([...pcm], [0, 16384, -16384, 32767, -32768]);
  const wav = encodeWav(pcm, 16000);
  const b = Buffer.from(wav);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.toString('ascii', 8, 12), 'WAVE');
  assert.equal(b.readUInt32LE(24), 16000);
  assert.equal(b.readUInt16LE(34), 16);
  assert.equal(b.readUInt32LE(40), 10);
  assert.equal(wav.length, 54);
  assert.deepEqual([...bytesToInt16(wav.subarray(44))], [...pcm]);
});

test('ses seviyesi ve sessizlik algılama', () => {
  assert.equal(levelFromInt16(new Int16Array(100)), 0);
  const loud = new Int16Array(1600).map((_, i) => Math.round(Math.sin(i / 5) * 20000));
  assert.ok(levelFromInt16(loud) > 0.8);
  const det = new SilenceDetector(0.3, 300, 1000);
  let ended = false;
  for (let i = 0; i < 5; i++) ended = det.push(0.8, 100); // 500 ms konuşma
  assert.equal(ended, false);
  for (let i = 0; i < 9; i++) ended = det.push(0.05, 100);
  assert.equal(ended, false);
  ended = det.push(0.05, 100);
  assert.equal(ended, true);
});

test('düşünme blokları ve seslendirme temizliği', () => {
  assert.equal(stripThinking('<think>plan...</think>Merhaba!'), 'Merhaba!');
  assert.equal(stripThinking('Tamam <think>yarım'), 'Tamam ');
  assert.equal(toSpeakable('**Pil** %85 ve sıcaklık 36°C'), 'Pil yüzde 85 ve sıcaklık 36 derece');
  assert.equal(toSpeakable('- madde bir\n- madde iki'), 'madde bir madde iki');
});

test('akış cümle bölücü', () => {
  const s = new SentenceStreamer(10);
  const out: string[] = [];
  for (const tok of ['Merhaba efendim', '. Qwen 3', '.5 modeli', ' hazır! Nasıl', ' yardımcı olabilirim?']) {
    out.push(...s.push(tok));
  }
  out.push(...s.flush());
  assert.deepEqual(out, ['Merhaba efendim.', 'Qwen 3.5 modeli hazır!', 'Nasıl yardımcı olabilirim?']);
});

test('geçmiş kırpma bağlama sığar', () => {
  const history = Array.from({ length: 40 }, (_, i) => ({
    role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant',
    content: 'x'.repeat(300),
  }));
  const msgs = trimHistory('sistem', history, 'soru', 2048, 512);
  assert.equal(msgs[0].role, 'system');
  assert.equal(msgs[msgs.length - 1].content, 'soru');
  assert.equal(msgs[1].role, 'user');
  assert.ok(msgs.length < 42 && msgs.length > 3);
});

test('sistem istemi hafızayı ve tarihi içerir', () => {
  const p = buildSystemPrompt({ now: new Date(2026, 11, 7, 9, 5), memories: ['Adı Ahmet'] });
  assert.match(p, /7 Aralık 2026 Pazartesi/);
  assert.match(p, /09:05/);
  assert.match(p, /- Adı Ahmet/);
});

test('araç çağrısı → intent', () => {
  assert.deepEqual(toolCallToIntent('set_alarm', '{"hour":7,"minute":30}'), {
    type: 'alarm',
    hour: 7,
    minute: 30,
    label: undefined,
  });
  assert.equal(toolCallToIntent('set_alarm', '{"hour":25}'), null);
  const r = toolCallToIntent('create_reminder', { datetime: '2026-12-08T09:00', text: 'toplantı' });
  assert.equal(r?.type, 'reminder');
  if (r?.type === 'reminder') {
    assert.equal(r.at.getHours(), 9);
    assert.equal(r.text, 'Toplantı');
  }
  assert.deepEqual(toolCallToIntent('get_system_status', '{"topic":"xyz"}'), { type: 'system', topic: 'genel' });
  assert.equal(toolCallToIntent('bilinmeyen', '{}'), null);
  assert.equal(toolCallToIntent('add_note', 'bozuk json'), null);
  assert.equal(parseLocalIso('2026-12-08 21:15')?.getHours(), 21);
});

test('tarih biçimlendirme', () => {
  const now = new Date(2026, 11, 7, 15, 0);
  assert.equal(formatWhenTr(new Date(2026, 11, 7, 19, 0), now), 'bugün 19:00');
  assert.equal(formatWhenTr(new Date(2026, 11, 8, 8, 5), now), 'yarın 08:05');
  assert.equal(formatWhenTr(new Date(2026, 11, 11, 10, 0), now), '11 Aralık Cuma 10:00');
});

test('whisper halüsinasyon temizliği', async () => {
  const { cleanTranscript } = await import('../src/core/speechText');
  assert.equal(cleanTranscript(' [Müzik] '), '');
  assert.equal(cleanTranscript('Altyazı M.K.'), '');
  assert.equal(cleanTranscript("Saat 7'de alarm kur. İzlediğiniz için teşekkürler."), "Saat 7'de alarm kur.");
  assert.equal(cleanTranscript('...'), '');
});

test('hata metni [object Object] yerine anlamlı döner', async () => {
  const { errorText } = await import('../src/core/errors');
  assert.equal(errorText(new Error('x')), 'x');
  assert.equal(errorText({ message: 'Dosya yok', code: 'E_IO' }), 'Dosya yok [E_IO]');
  assert.equal(errorText({ foo: 1 }), '{"foo":1}');
  assert.equal(errorText(null), 'bilinmeyen hata');
});
