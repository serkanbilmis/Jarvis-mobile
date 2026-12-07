/**
 * Kural tabanlı Türkçe komut ayrıştırıcı. Sık kullanılan cihaz komutlarını
 * LLM'e gitmeden milisaniyeler içinde tanır (hızlı, pil dostu, güvenilir).
 * Tanınmayan her şey LLM'e (araç çağırma desteğiyle) gider.
 */
import { normalizeUtterance, trUpperFirst } from './turkishText';
import { parseAlarmTime, parseDuration, parseWhen, stripTimePhrases } from './turkishTime';

export type SystemTopic = 'genel' | 'pil' | 'bellek' | 'depolama' | 'islemci' | 'sicaklik' | 'model';

export type Intent =
  | { type: 'alarm'; hour: number; minute: number; label?: string }
  | { type: 'timer'; seconds: number; label?: string }
  | { type: 'reminder'; at: Date; text: string; defaulted: boolean }
  | { type: 'note_add'; text: string }
  | { type: 'note_list' }
  | { type: 'reminder_list' }
  | { type: 'open_app'; name: string }
  | { type: 'system'; topic: SystemTopic }
  | { type: 'time' }
  | { type: 'date' }
  | { type: 'remember'; fact: string }
  | { type: 'forget_chat' }
  | { type: 'stop' }
  | { type: 'chat'; text: string };

const OPEN_VERBS = '(?:aç|açar mısın|açsana|açabilir misin|başlat|çalıştır)';

function clean(s: string): string {
  return s
    .replace(/^(lütfen|jarvis|cervis|carvis|hey jarvis|tamam|şimdi)\s+/g, '')
    .replace(/\s+(lütfen|jarvis)$/g, '')
    .trim();
}

function capitalizeSentence(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ');
  return trUpperFirst(t);
}

/** "ilacımı içmemi" → "İlacımı içmek" gibi küçük düzeltmelerle hatırlatıcı metnini sadeleştirir. */
function reminderText(raw: string): string {
  let t = stripTimePhrases(raw);
  t = t
    .replace(/(^|\s)(bana|beni|bunu|şunu|lütfen|jarvis)(?=\s|$)/g, ' ')
    .replace(/(^|\s)(hatırlat\S*|kur|ekle|oluştur)(?=\s|$)/g, ' ')
    .replace(/\s+(diye|için)$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t ? capitalizeSentence(t) : 'Hatırlatma';
}

export function parseIntent(input: string, now: Date = new Date()): Intent {
  const text = clean(normalizeUtterance(input));
  if (!text) return { type: 'chat', text: input };

  // --- Dur / sus
  if (/^(dur|sus|sessiz ol|yeter|kes|tamam yeter|konuşmayı kes)$/.test(text)) return { type: 'stop' };

  // --- Sohbeti sıfırla
  if (/(konuşma\S*|sohbet\S*|geçmiş\S*) (sıfırla|temizle|sil)/.test(text) || /^yeni (konuşma|sohbet)/.test(text)) {
    return { type: 'forget_chat' };
  }

  // --- Saat / tarih
  if (/^(saat kaç|şu an saat kaç|saati söyle|saat kaç oldu)$/.test(text)) return { type: 'time' };
  if (/(bugün (günlerden ne|ayın kaçı|tarih ne)|tarih ne|bugünün tarihi|hangi gündeyiz)/.test(text)) {
    return { type: 'date' };
  }

  // --- Zamanlayıcı (alarmdan önce: "5 dakikalık zamanlayıcı")
  if (/(zamanlayıcı|geri sayım|sayacı?|timer|kronometre)/.test(text) && !/hatırlat/.test(text)) {
    const d = parseDuration(text);
    if (d) return { type: 'timer', seconds: d.seconds };
  }

  // --- Hatırla (kalıcı hafıza) — "hatırlat" ile karıştırma
  let m = /^(?:bunu |şunu )?(?:hatırla|aklında tut|unutma|kaydet hafızana)[:\s]+(.+)$/.exec(text);
  if (m && !/hatırlat/.test(text)) return { type: 'remember', fact: capitalizeSentence(m[1]) };
  m = /^(.+?) (?:olduğunu|olduğumu|olduğunu da) (?:hatırla|unutma|aklında tut)$/.exec(text);
  if (m) return { type: 'remember', fact: capitalizeSentence(`${m[1]} (kullanıcı bilgisi)`) };

  // --- Hatırlatıcı listesi
  if (/(hatırlatıcı\S*|hatırlatma\S*) (listele|göster|neler|oku)/.test(text) || /^hatırlatıcılarım/.test(text)) {
    return { type: 'reminder_list' };
  }

  // --- Hatırlatıcı
  if (/hatırlat/.test(text)) {
    const when = parseWhen(text, now);
    if (when) return { type: 'reminder', at: when.date, text: reminderText(text), defaulted: when.defaulted };
  }

  // --- Alarm
  if (/(alarm|uyandır|kaldır beni)/.test(text) && !/alarmları? (göster|listele)/.test(text)) {
    const t = parseAlarmTime(text);
    if (t) return { type: 'alarm', hour: t.hour, minute: t.minute };
    const d = parseDuration(text);
    if (d && /sonra/.test(text)) {
      const at = new Date(now.getTime() + d.seconds * 1000);
      return { type: 'alarm', hour: at.getHours(), minute: at.getMinutes() };
    }
  }

  // --- Notlar
  if (/^(notlar\S*|notlarımı \S+|not listesi)/.test(text) || /notlar\S* (göster|oku|listele|neler)/.test(text)) {
    return { type: 'note_list' };
  }
  m = /^(?:bir |şunu |bunu )?not (?:al|et|ekle|yaz|kaydet)\S*[:\s]+(.+)$/.exec(text);
  if (m) return { type: 'note_add', text: capitalizeSentence(m[1]) };
  m = /^(.+?) (?:diye )?not (?:al|et|ekle|yaz|kaydet)\S*$/.exec(text);
  if (m) return { type: 'note_add', text: capitalizeSentence(m[1]) };

  // --- Uygulama açma
  m = new RegExp(`^(.+?) (?:uygulaması\\S*\\s)?${OPEN_VERBS}$`).exec(text);
  if (m && !/(ışık|fener|konuşma|sohbet)/.test(m[1])) {
    const name = m[1].replace(/'\S*$/, '').trim();
    return { type: 'open_app', name };
  }

  // --- Sistem bilgisi
  if (/(pil|batarya|şarj)/.test(text) && /(durum|kaç|yüzde|ne kadar|seviye|kaldı)/.test(text)) {
    return { type: 'system', topic: 'pil' };
  }
  if (/(ram|bellek|hafıza kullanımı)/.test(text) && /(durum|kaç|ne kadar|kullanım|boş)/.test(text)) {
    return { type: 'system', topic: 'bellek' };
  }
  if (/(depolama|disk|alan)/.test(text) && /(durum|kaç|ne kadar|boş|kaldı)/.test(text)) {
    return { type: 'system', topic: 'depolama' };
  }
  if (/(sıcaklık|ısın|ısı)/.test(text)) return { type: 'system', topic: 'sicaklik' };
  if (/(işlemci|cpu)/.test(text) && /(durum|kullanım|bilgi|kaç)/.test(text)) {
    return { type: 'system', topic: 'islemci' };
  }
  if (/(hangi model|model bilgisi|hangi yapay zeka)/.test(text)) return { type: 'system', topic: 'model' };
  if (/(sistem (durum|rapor|bilgi|analiz)\S*|cihaz durumu|tanılama|diagnostik)/.test(text)) {
    return { type: 'system', topic: 'genel' };
  }

  return { type: 'chat', text: input.trim() };
}
