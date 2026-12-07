# Cihaz Üzerinde Test Planı

Her maddeyi uçak modunda (modeller indirildikten sonra) deneyin. ✓ / ✗ işaretleyin.

## Açılış ve model seçimi
- [ ] İlk açılışta KURULUM sekmesi açılıyor, "Donanım analizi" RAM/çekirdek notlarını gösteriyor
- [ ] Önerilen kademe beklenen tabloya uyuyor (README §1)
- [ ] İndirme ilerlemesi akıyor, İPTAL çalışıyor, yarım dosya kalmıyor
- [ ] "Dosyadan içe aktar" ile kopyalanan .gguf kabul ediliyor
- [ ] SİSTEMLERİ BAŞLAT → açılış ekranı → selamlama sesli okunuyor
- [ ] SİSTEM sekmesinde "Durum: ÇEVRİMİÇİ (GPU/CPU)" görünüyor

## Ses
- [ ] Çekirdeğe dokununca DİNLİYORUM; konuşurken halkalar sesle büyüyor
- [ ] Susunca ~1 sn içinde otomatik bitiyor, metin doğru Türkçe çıkıyor
- [ ] Dinlerken tekrar dokununca hemen çözümlüyor (bas-konuş)
- [ ] JARVIS konuşurken halkalar konuşmaya göre titreşiyor
- [ ] Basılı tutunca konuşma ve üretim anında duruyor
- [ ] "Sohbet modu" açıkken yanıt bitince yeniden dinliyor

## Komutlar
- [ ] "Yarın sabah 6:45 için alarm kur" → Saat uygulamasında alarm oluştu
- [ ] "5 dakikalık zamanlayıcı kur" → zamanlayıcı çalışıyor
- [ ] "2 dakika sonra su içmeyi hatırlat" → 2 dk sonra bildirim geldi (uygulama kapalıyken de)
- [ ] "Not al: test notu" → ARŞİV'de görünüyor; "notlarımı oku" okuyor
- [ ] "WhatsApp'ı aç", "kamerayı aç", "hesap makinesini aç"
- [ ] "Wi-Fi ayarlarını aç", "feneri aç" / "feneri kapat"
- [ ] "Pil durumu", "ne kadar RAM kullanılıyor", "sistem durumu"
- [ ] "Benim adım …" → uygulama yeniden açılınca adla selamlıyor
- [ ] "Hatırla: en sevdiğim renk mavi" → sonra "en sevdiğim renk ne?" doğru yanıtlıyor

## LLM
- [ ] Serbest soru ("bana kara deliği anlat") akarak yazılıyor, ilk cümle bitince konuşmaya başlıyor
- [ ] "Akşam 8'de annemi aramamı hatırlatır mısın" gibi kalıp dışı istekte model eylem etiketiyle hatırlatıcı kuruyor
- [ ] SİSTEM sekmesinde token/sn değeri görünüyor (hedef: 2B'de ≥ 8 tok/sn, 4B'de ≥ 4 tok/sn)

## Kararlılık
- [ ] 15 dakika sürekli kullanımda uygulama kapanmıyor; termal durum "yüksek"e çıkmıyor
- [ ] Arka plana alıp 10 dk sonra dönünce hâlâ yanıt veriyor
- [ ] Uygulama yeniden açılınca sohbet geçmişi duruyor

## iPhone'a özel
- [ ] KURULUM'da "iOS uygulama bellek sınırı" notu ve "Apple GPU: Metal" görünüyor
- [ ] iOS 26+: "6:45'e alarm kur" → AlarmKit izin sorusu → kilit ekranında alarm çalıyor (sessiz modda bile)
- [ ] iOS 18 ve altı: aynı komut bildirim kuruyor ve bunu söylüyor
- [ ] "5 dakikalık zamanlayıcı kur" → 5 dk sonra alarm/bildirim
- [ ] "WhatsApp'ı aç", "Haritaları aç", "Fotoğrafları aç" çalışıyor; "kamerayı aç" nedenini açıklıyor
- [ ] Dinleme bittikten sonra JARVIS'in sesi hoparlörden (ahizeden değil) geliyor
- [ ] Düşük güç modu açıkken SİSTEM sekmesinde gösteriliyor
