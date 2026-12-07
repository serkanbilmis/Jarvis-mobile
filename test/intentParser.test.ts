import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from '../src/core/intentParser';
import { parseClock, parseDuration, parseWhen } from '../src/core/turkishTime';
import { parseNumberWords } from '../src/core/turkishText';

// 7 Aralık 2026 Pazartesi 15:00
const NOW = new Date(2026, 11, 7, 15, 0, 0);

function hm(d: Date) {
  return `${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

test('sayı kelimeleri', () => {
  assert.deepEqual(parseNumberWords(['yirmi', 'beş']), { value: 25, used: 2 });
  assert.deepEqual(parseNumberWords(['on', 'iki']), { value: 12, used: 2 });
  assert.deepEqual(parseNumberWords(['yediye']), { value: 7, used: 1 });
  assert.deepEqual(parseNumberWords(['yarım']), { value: 0.5, used: 1 });
  assert.equal(parseNumberWords(['merhaba']), null);
});

test('süre ifadeleri', () => {
  assert.equal(parseDuration('10 dakika sonra')?.seconds, 600);
  assert.equal(parseDuration('yarım saat sonra')?.seconds, 1800);
  assert.equal(parseDuration('bir buçuk saat sonra')?.seconds, 5400);
  assert.equal(parseDuration('1 saat 20 dakika sonra')?.seconds, 4800);
  assert.equal(parseDuration('beş dakikalık zamanlayıcı')?.seconds, 300);
  assert.equal(parseDuration('merhaba nasılsın'), null);
});

test('saat ifadeleri', () => {
  assert.deepEqual(parseClock("7'de"), { hour: 7, minute: 0 });
  assert.deepEqual(parseClock('saat 07:30 da'), { hour: 7, minute: 30 });
  assert.deepEqual(parseClock("7.45'te"), { hour: 7, minute: 45 });
  assert.deepEqual(parseClock('yedi buçukta'), { hour: 7, minute: 30 });
  assert.deepEqual(parseClock("8'e çeyrek kala"), { hour: 7, minute: 45 });
  assert.deepEqual(parseClock("7'yi 10 geçe"), { hour: 7, minute: 10 });
  assert.deepEqual(parseClock('saat on ikide'), { hour: 12, minute: 0 });
  assert.deepEqual(parseClock('19:05'), { hour: 19, minute: 5 });
});

test('zaman çözümleme (göreli/mutlak)', () => {
  assert.equal(hm(parseWhen('10 dakika sonra', NOW)!.date), '7/12 15:10');
  assert.equal(hm(parseWhen("yarın sabah 8'de", NOW)!.date), '8/12 08:00');
  assert.equal(hm(parseWhen("akşam 9'da", NOW)!.date), '7/12 21:00');
  // 15:00'te "7'de" → bugün 19:00
  assert.equal(hm(parseWhen("7'de", NOW)!.date), '7/12 19:00');
  // 15:00'te "sabah 7'de" → yarın 07:00
  assert.equal(hm(parseWhen("sabah 7'de", NOW)!.date), '8/12 07:00');
  // Cuma → 11 Aralık
  assert.equal(hm(parseWhen("cuma günü saat 10'da", NOW)!.date), '11/12 10:00');
  // Pazartesi (bugün) → gelecek hafta
  assert.equal(hm(parseWhen('pazartesi sabah', NOW)!.date), '14/12 09:00');
  assert.equal(parseWhen('merhaba', NOW), null);
});

test('alarm komutları', () => {
  assert.deepEqual(parseIntent("Sabah 7'de alarm kur", NOW), { type: 'alarm', hour: 7, minute: 0 });
  assert.deepEqual(parseIntent('Yarın 6.30da beni uyandır', NOW), { type: 'alarm', hour: 6, minute: 30 });
  assert.deepEqual(parseIntent('akşam sekiz buçuğa alarm kur', NOW), { type: 'alarm', hour: 20, minute: 30 });
  assert.deepEqual(parseIntent('Jarvis, 20 dakika sonra alarm kur', NOW), { type: 'alarm', hour: 15, minute: 20 });
});

test('zamanlayıcı', () => {
  assert.deepEqual(parseIntent('5 dakikalık zamanlayıcı kur', NOW), { type: 'timer', seconds: 300 });
  assert.deepEqual(parseIntent('yarım saatlik geri sayım başlat', NOW), { type: 'timer', seconds: 1800 });
});

test('hatırlatıcı', () => {
  const r = parseIntent('10 dakika sonra bana ilacımı içmemi hatırlat', NOW);
  assert.equal(r.type, 'reminder');
  if (r.type === 'reminder') {
    assert.equal(hm(r.at), '7/12 15:10');
    assert.equal(r.text, 'İlacımı içmemi');
  }
  const r2 = parseIntent("Yarın saat 9'da toplantıyı hatırlat", NOW);
  assert.equal(r2.type, 'reminder');
  if (r2.type === 'reminder') {
    assert.equal(hm(r2.at), '8/12 09:00');
    assert.equal(r2.text, 'Toplantıyı');
  }
  const r3 = parseIntent('akşam annemi aramamı hatırlat', NOW);
  assert.equal(r3.type, 'reminder');
  if (r3.type === 'reminder') {
    assert.equal(hm(r3.at), '7/12 20:00');
    assert.equal(r3.defaulted, true);
  }
});

test('hatırla (hafıza) ile hatırlat ayrımı', () => {
  assert.deepEqual(parseIntent('Hatırla: en sevdiğim renk mavi', NOW), { type: 'remember', fact: 'En sevdiğim renk mavi' });
  assert.equal(parseIntent('beni hatırla', NOW).type, 'chat');
});

test('notlar', () => {
  assert.deepEqual(parseIntent('Not al: süt ve ekmek alınacak', NOW), { type: 'note_add', text: 'Süt ve ekmek alınacak' });
  assert.deepEqual(parseIntent('yarınki sunumu bitir diye not et', NOW), { type: 'note_add', text: 'Yarınki sunumu bitir' });
  assert.deepEqual(parseIntent('notlarımı göster', NOW), { type: 'note_list' });
});

test('uygulama açma', () => {
  assert.deepEqual(parseIntent("WhatsApp'ı aç", NOW), { type: 'open_app', name: 'whatsapp' });
  assert.deepEqual(parseIntent('kamerayı açar mısın', NOW), { type: 'open_app', name: 'kamerayı' });
  assert.deepEqual(parseIntent('Spotify uygulamasını başlat', NOW), { type: 'open_app', name: 'spotify' });
});

test('sistem bilgisi ve diğerleri', () => {
  assert.deepEqual(parseIntent('Pil durumu nedir?', NOW), { type: 'system', topic: 'pil' });
  assert.deepEqual(parseIntent('ne kadar RAM boş', NOW), { type: 'system', topic: 'bellek' });
  assert.deepEqual(parseIntent('Sistem durumunu raporla', NOW), { type: 'system', topic: 'genel' });
  assert.deepEqual(parseIntent('telefon ısındı mı', NOW), { type: 'system', topic: 'sicaklik' });
  assert.deepEqual(parseIntent('Saat kaç?', NOW), { type: 'time' });
  assert.deepEqual(parseIntent('Dur', NOW), { type: 'stop' });
  assert.deepEqual(parseIntent('konuşmayı sıfırla', NOW), { type: 'forget_chat' });
  assert.equal(parseIntent('Kuantum bilgisayarlar nasıl çalışır?', NOW).type, 'chat');
});

test('Türkçe karakterle başlayan gün/dilim kelimeleri', () => {
  assert.equal(hm(parseWhen("öğleden sonra 3'te", NOW)!.date), '8/12 15:00');
  assert.equal(hm(parseWhen("çarşamba 14:30'da", NOW)!.date), '9/12 14:30');
  assert.equal(hm(parseWhen('öbür gün akşam', NOW)!.date), '9/12 20:00');
  const r = parseIntent("Çarşamba günü saat 10'da dişçiye gitmeyi hatırlat", NOW);
  assert.equal(r.type, 'reminder');
  if (r.type === 'reminder') {
    assert.equal(hm(r.at), '9/12 10:00');
    assert.equal(r.text, 'Dişçiye gitmeyi');
  }
});
