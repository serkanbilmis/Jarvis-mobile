import { test } from 'node:test';
import assert from 'node:assert/strict';

import { planModel, tierFromRam, threadsFor, DeviceSnapshot } from '../src/core/deviceProfile';
import { parseIntent, parseClock, parseDuration, resolveClock, cleanReminderText } from '../src/core/intentParser';
import { parseModelReply, visiblePartial } from '../src/core/actionProtocol';
import { buildMessages, estimateTokens } from '../src/core/prompt';
import {
  base64ToBytes, bytesToBase64, bytesToInt16, encodeWav, levelFromInt16, Endpointer, envelope,
} from '../src/core/audio';
import { SentenceStream, cleanForSpeech } from '../src/core/sentences';
import { matchApp } from '../src/core/appMatcher';
import { wordsToDigits, stripAccusative, foldTr, trLower } from '../src/core/turkish';

const phone = (o: Partial<DeviceSnapshot>): DeviceSnapshot => ({
  totalRamGB: 7.4, availRamGB: 3, cores: 8, maxFreqMHz: 3000, freeStorageGB: 50,
  isLowRamDevice: false, abis: ['arm64-v8a'], socVendor: 'Qualcomm', ...o,
});
// Sabit "şimdi": 7 Aralık 2026 Pazartesi 10:00
const NOW = new Date(2026, 11, 7, 10, 0, 0);

// ---------------- Model seçimi ----------------
test('RAM kademeleri', () => {
  assert.equal(tierFromRam(3.6), '0.8B');
  assert.equal(tierFromRam(5.6), '2B');
  assert.equal(tierFromRam(7.4), '4B');
  assert.equal(tierFromRam(11.3), '9B');
});

test('8 GB Snapdragon → 4B + GPU', () => {
  const p = planModel(phone({}));
  assert.equal(p.llm.tier, '4B');
  assert.equal(p.nGpuLayers, 99);
  assert.equal(p.whisper, 'small');
  assert.ok(p.supported);
});

test('12 GB ama zayıf CPU → 4B', () => {
  assert.equal(planModel(phone({ totalRamGB: 11.5, cores: 4 })).llm.tier, '4B');
});

test('12 GB, az depolama → küçülür', () => {
  const p = planModel(phone({ totalRamGB: 11.5, freeStorageGB: 3 }));
  assert.equal(p.llm.tier, '2B');
});

test('Düşük RAM bayrağı ve MediaTek', () => {
  const p = planModel(phone({ totalRamGB: 5.6, isLowRamDevice: true, socVendor: 'mt6789' }));
  assert.equal(p.llm.tier, '0.8B');
  assert.equal(p.nGpuLayers, 0);
});

test('32-bit cihaz desteklenmez', () => {
  const p = planModel(phone({ abis: ['armeabi-v7a'] }));
  assert.equal(p.supported, false);
});

test('iş parçacığı sayısı', () => {
  assert.equal(threadsFor(8), 4);
  assert.equal(threadsFor(6), 3);
  assert.equal(threadsFor(4), 2);
});

// ---------------- Türkçe yardımcılar ----------------
test('Türkçe küçük harf ve katlama', () => {
  assert.equal(trLower('IŞIK İZMİR'), 'ışık izmir');
  assert.equal(foldTr('Çağrı Şükrü'), 'cagri sukru');
});

test('yazıyla sayılar', () => {
  assert.equal(wordsToDigits('yedi buçukta'), '7 buçukta');
  assert.equal(wordsToDigits('yirmi beş dakika sonra'), '25 dakika sonra');
  assert.equal(wordsToDigits('sabah altıda'), 'sabah 6da');
  assert.equal(wordsToDigits('onu ara'), 'onu ara');
  assert.equal(wordsToDigits('beşiktaş'), 'beşiktaş');
});

test('belirtme eki atma', () => {
  assert.equal(stripAccusative("whatsapp'ı"), 'whatsapp');
  assert.equal(stripAccusative('kamerayı'), 'kamera');
  assert.equal(stripAccusative('galeriyi'), 'galeri');
  assert.equal(stripAccusative('youtube'), 'youtube');
});

// ---------------- Zaman ayrıştırma ----------------
test('süreler', () => {
  assert.equal(parseDuration('10 dakika sonra'), 600);
  assert.equal(parseDuration('1 saat 30 dakika'), 5400);
  assert.equal(parseDuration('yarım saat sonra'), 1800);
  assert.equal(parseDuration('iki buçuk saat'), 9000);
  assert.equal(parseDuration('90 sn'), 90);
  assert.equal(parseDuration('merhaba'), null);
});

test('saatler', () => {
  assert.deepEqual(parseClock('saat 07:30'), { hour: 7, minute: 30, dayOffset: 0, ambiguous: false });
  assert.equal(parseClock('akşam 8de')!.hour, 20);
  assert.equal(parseClock("gece 11'de")!.hour, 23);
  const c = parseClock('yarın sabah yedi buçukta')!;
  assert.deepEqual([c.hour, c.minute, c.dayOffset], [7, 30, 1]);
  const q = parseClock("9'u çeyrek geçe")!;
  assert.deepEqual([q.hour, q.minute], [9, 15]);
  const k = parseClock("6'ya 10 kala")!;
  assert.deepEqual([k.hour, k.minute], [5, 50]);
  assert.equal(parseClock('nasılsın'), null);
});

test('belirsiz saat en yakın geleceğe çözülür', () => {
  // 10:00'da "3'te" → 15:00 bugün
  const d = resolveClock(parseClock("3'te")!, NOW);
  assert.equal(d.getHours(), 15);
  assert.equal(d.getDate(), 7);
  // 10:00'da "sabah 7" → yarın 07:00
  const e = resolveClock(parseClock('sabah 7de')!, NOW);
  assert.equal(e.getHours(), 7);
  assert.equal(e.getDate(), 8);
});

// ---------------- Komutlar ----------------
test('alarm komutları', () => {
  const a = parseIntent('Yarın sabah 6:45 için alarm kur', NOW);
  assert.deepEqual(a, { kind: 'alarm', hour: 6, minute: 45, label: 'JARVIS' });
  const b = parseIntent('beni yedi buçukta uyandır', NOW);
  assert.equal(b?.kind, 'alarm');
  const c = parseIntent('30 dakika sonra alarm kur', NOW);
  assert.deepEqual(c, { kind: 'alarm', hour: 10, minute: 30, label: 'JARVIS' });
});

test('zamanlayıcı', () => {
  assert.deepEqual(parseIntent('5 dakikalık zamanlayıcı kur', NOW), { kind: 'timer', seconds: 300, label: 'JARVIS zamanlayıcı' });
  assert.equal((parseIntent('on dakika sayaç başlat', NOW) as any).seconds, 600);
});

test('hatırlatıcılar', () => {
  const r = parseIntent('10 dakika sonra bana su içmeyi hatırlat', NOW) as any;
  assert.equal(r.kind, 'reminder');
  assert.equal(r.at.getTime(), NOW.getTime() + 600000);
  assert.equal(r.text, 'su içmek');
  const s = parseIntent("yarın saat 9'da toplantıyı hatırlat", NOW) as any;
  assert.equal(s.kind, 'reminder');
  assert.equal(s.at.getDate(), 8);
  assert.equal(s.at.getHours(), 9);
  assert.equal(s.text, 'toplantıyı');
  assert.equal(parseIntent('hatırlatıcılarımı göster', NOW)?.kind, 'reminder_list');
});

test('hatırlatma metni temizleme', () => {
  assert.equal(cleanReminderText('akşam 8de annemi aramayı hatırlat'), 'annemi aramak');
});

test('notlar', () => {
  assert.deepEqual(parseIntent('Not al: süt ve ekmek alınacak', NOW), { kind: 'note_add', text: 'süt ve ekmek alınacak' });
  assert.deepEqual(parseIntent('kapı kodu 4512 diye not et', NOW), { kind: 'note_add', text: 'kapı kodu 4512' });
  assert.equal(parseIntent('notlarımı oku', NOW)?.kind, 'note_list');
});

test('hafıza (hatırla ≠ hatırlat)', () => {
  assert.deepEqual(parseIntent('hatırla: en sevdiğim renk mavi', NOW), { kind: 'memory_save', fact: 'en sevdiğim renk mavi' });
  assert.equal(parseIntent('hakkımda neler biliyorsun', NOW)?.kind, 'memory_list');
});

test('uygulama ve ayarlar', () => {
  assert.deepEqual(parseIntent("WhatsApp'ı aç", NOW), { kind: 'open_app', query: 'whatsapp' });
  assert.deepEqual(parseIntent('kamerayı aç', NOW), { kind: 'open_app', query: 'kamera' });
  assert.deepEqual(parseIntent('hesap makinesini aç', NOW), { kind: 'open_app', query: 'hesap makine' });
  assert.deepEqual(parseIntent('wifi ayarlarını aç', NOW), { kind: 'open_settings', panel: 'wifi' });
  assert.deepEqual(parseIntent('feneri aç', NOW), { kind: 'flashlight', on: true });
  assert.deepEqual(parseIntent('el fenerini kapat', NOW), { kind: 'flashlight', on: false });
});

test('sistem ve zaman soruları', () => {
  assert.deepEqual(parseIntent('pil durumu nedir', NOW), { kind: 'system', aspect: 'battery' });
  assert.deepEqual(parseIntent('ne kadar RAM kullanılıyor?', NOW), { kind: 'system', aspect: 'ram' });
  assert.deepEqual(parseIntent('sistem durumu', NOW), { kind: 'system', aspect: 'all' });
  assert.equal(parseIntent('saat kaç', NOW)?.kind, 'time');
  assert.equal(parseIntent('bugün ayın kaçı', NOW)?.kind, 'date');
  assert.equal(parseIntent('sus', NOW)?.kind, 'stop');
});

test('serbest sohbet LLM\'e gider', () => {
  assert.equal(parseIntent('bana kuantum dolanıklığını anlat', NOW), null);
  assert.equal(parseIntent('bugün nasıl hissediyorsun', NOW), null);
});

// ---------------- LLM eylem protokolü ----------------
test('model yanıtından eylem ayrıştırma', () => {
  const r = parseModelReply('Elbette efendim, alarmı kuruyorum.\n<eylem>{"tur":"alarm","saat":7,"dakika":15}</eylem>', NOW);
  assert.equal(r.text, 'Elbette efendim, alarmı kuruyorum.');
  assert.deepEqual(r.intent, { kind: 'alarm', hour: 7, minute: 15, label: 'JARVIS' });
});

test('bozuk JSON onarımı ve düşünme bloğu', () => {
  const r = parseModelReply("<think>hmm</think>Tamam. <eylem>{tur:'uygulama', ad:'spotify',}</eylem>", NOW);
  assert.equal(r.text, 'Tamam.');
  assert.deepEqual(r.intent, { kind: 'open_app', query: 'spotify' });
});

test('hatırlatıcı eylemi', () => {
  const r = parseModelReply('<eylem>{"tur":"hatirlatici","dakika_sonra":20,"metin":"ilaç"}</eylem>', NOW);
  assert.equal((r.intent as any).at.getTime(), NOW.getTime() + 20 * 60000);
});

test('akışta yarım etiket gizlenir', () => {
  assert.equal(visiblePartial('Kuruyorum. <eyl'), 'Kuruyorum.');
  assert.equal(visiblePartial('Merhaba'), 'Merhaba');
});

// ---------------- İstem ----------------
test('istem bağlam bütçesine sığar', () => {
  const history = Array.from({ length: 200 }, (_, i) => ({
    role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant',
    content: 'x'.repeat(300),
  }));
  const msgs = buildMessages({ facts: ['Adı Ali'], history, userText: 'selam', now: NOW, nCtx: 2048, reserveTokens: 400 });
  const total = msgs.reduce((a, m) => a + estimateTokens(m.content), 0);
  assert.ok(total <= 2048 - 400, `toplam ${total}`);
  assert.equal(msgs[0].role, 'system');
  assert.equal(msgs[1].role, 'user');
  assert.equal(msgs.at(-1)!.content, 'selam');
  assert.match(msgs[0].content, /Adı Ali/);
});

// ---------------- Ses ----------------
test('base64 gidiş-dönüş', () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 255, 128, 7]);
  for (let n = 0; n <= bytes.length; n++) {
    const b = bytes.subarray(0, n);
    assert.deepEqual(Array.from(base64ToBytes(bytesToBase64(b))), Array.from(b));
    assert.equal(bytesToBase64(b), Buffer.from(b).toString('base64'));
  }
});

test('PCM ve seviye', () => {
  const pcm = bytesToInt16(new Uint8Array([0x00, 0x80, 0xff, 0x7f]));
  assert.deepEqual(Array.from(pcm), [-32768, 32767]);
  assert.equal(levelFromInt16(new Int16Array(100)), 0);
  assert.ok(levelFromInt16(new Int16Array(100).fill(16000)) > 0.9);
});

test('konuşma sonu algılama', () => {
  const e = new Endpointer({ speechLevel: 0.3, silenceMs: 500, noSpeechTimeoutMs: 2000, maxMs: 10000 });
  assert.equal(e.push(0.05, 100), 'waiting');
  assert.equal(e.push(0.7, 100), 'speaking');
  for (let i = 0; i < 4; i++) assert.equal(e.push(0.05, 100), 'speaking');
  assert.equal(e.push(0.05, 100), 'done');
  const t = new Endpointer({ speechLevel: 0.3, silenceMs: 500, noSpeechTimeoutMs: 300, maxMs: 10000 });
  t.push(0, 200);
  assert.equal(t.push(0, 200), 'timeout');
});

test('WAV başlığı', () => {
  const w = encodeWav([0, 0.5, -0.5, 1], 22050);
  assert.equal(w.length, 44 + 8);
  assert.equal(String.fromCharCode(...w.subarray(0, 4)), 'RIFF');
  const v = new DataView(w.buffer);
  assert.equal(v.getUint32(24, true), 22050);
  assert.equal(v.getInt16(50, true), 32767);
  assert.equal(envelope(new Array(22050).fill(0.3), 22050, 30).length, 30);
});

// ---------------- Cümle akışı ----------------
test('cümle akışı', () => {
  const s = new SentenceStream();
  assert.deepEqual(s.push('Merhaba efendim'), []);
  assert.deepEqual(s.push('. Bugün hava'), ['Merhaba efendim.']);
  assert.deepEqual(s.push(' güzel! Dr. Ali geldi. Saat 3.'), ['Bugün hava güzel!', 'Dr. Ali geldi.']);
  assert.equal(s.flush(), 'Saat 3.');
  assert.equal(cleanForSpeech('**Merhaba** `kod` 🚀 dünya'), 'Merhaba kod dünya');
});

// ---------------- Uygulama eşleme ----------------
test('uygulama eşleme', () => {
  const apps = [
    { label: 'WhatsApp', packageName: 'com.whatsapp' },
    { label: 'Kamera', packageName: 'com.sec.android.app.camera' },
    { label: 'Hesap Makinesi', packageName: 'com.google.android.calculator' },
    { label: 'Chrome', packageName: 'com.android.chrome' },
    { label: 'Galeri', packageName: 'com.sec.android.gallery3d' },
  ];
  assert.equal(matchApp('whatsapp', apps)?.app.label, 'WhatsApp');
  assert.equal(matchApp('vatsap', apps)?.app.label, 'WhatsApp');
  assert.equal(matchApp('kamera', apps)?.app.label, 'Kamera');
  assert.equal(matchApp('hesap makine', apps)?.app.label, 'Hesap Makinesi');
  assert.equal(matchApp('tarayıcı', apps)?.app.label, 'Chrome');
  assert.equal(matchApp('uçak bileti', apps), null);
});

test('iyelik ekli uygulama adları', () => {
  assert.equal(stripAccusative('telefonunu'), 'telefon');
  assert.equal(stripAccusative('makinesini'), 'makine');
});

// ---------------- iOS ----------------
const iphone = (o: Partial<DeviceSnapshot>): DeviceSnapshot => phone({
  abis: ['arm64'], socVendor: 'Apple iPhone16,1', maxFreqMHz: 0, cores: 6, ...o,
});

test('iPhone 15 Pro (8 GB, artırılmış bellek sınırı) → 4B + Metal', () => {
  const p = planModel(iphone({ totalRamGB: 7.5, appMemoryLimitGB: 6.0 }));
  assert.equal(p.llm.tier, '4B');
  assert.equal(p.nGpuLayers, 99);
  assert.equal(p.useMlock, false);
  assert.ok(p.supported);
});

test('iPhone: dar uygulama bellek sınırı modeli küçültür', () => {
  const p = planModel(iphone({ totalRamGB: 7.5, appMemoryLimitGB: 3.6 }));
  assert.equal(p.llm.tier, '2B');
  assert.ok(p.notes.some((n) => n.includes('iOS uygulama bellek sınırı')));
});

test('iPhone 13 (4 GB) → 0.8B', () => {
  assert.equal(planModel(iphone({ totalRamGB: 3.7, appMemoryLimitGB: 2.8 })).llm.tier, '0.8B');
});
