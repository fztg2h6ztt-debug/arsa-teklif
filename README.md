# ArsaTeklif

Arsa ve bina sahiplerini (satış, kat karşılığı, kentsel dönüşüm) müteahhitlerle buluşturan web uygulamasının ilk sürümü.
Emlak CRM'den ayrı bir uygulamadır; kendi Supabase projesini kullanır.

- **Arsa sahibi:** arsa dosyası açar, hissedarları ve belgeleri ekler, gelen teklifleri yan yana karşılaştırır, her hissedara düşeni görür.
- **Müteahhit:** firma bilgisi ve belgelerini yükler, açık arsalara aynı formla teklif verir, mesajlaşır.
- **Yönetici:** müteahhit belgelerini kontrol edip "Belgeleri kontrol edildi" rozetini verir.

Telefon numaraları, arsa sahibi bir teklifte "Görüşmeye geç" diyene kadar iki taraftan da gizlidir.
İmar ve parsel bilgisini arsa sahibi girer; uygulama TKGM'den veri çekmez, yalnızca resmi sayfaya bağlantı verir.

## Dosyalar

- `index.html`, `style.css`, `app.js`: ekranlar (derleme gerektirmez, GitHub Pages'te çalışır)
- `db.js`: Supabase okuma ve yazma
- `calc.js`: teklif, hisse ve değer hesapları
- `config.js`: Supabase adresi ve **publishable** anahtar. Gizli (service role) anahtar depoda yoktur ve olmamalıdır.
- `supabase/schema.sql`: tablolar, erişim kuralları (RLS) ve belge deposu
- `test/`: hesap testleri (`npm test`) ve sahte Supabase ile akış testi (`node test/live-smoke.mjs`, jsdom gerekir)

## Güvenlik

Veriye erişimi veritabanındaki RLS kuralları belirler: hissedar isimlerini yalnızca arsa sahibi görür, müteahhit kendi firmasını onaylayamaz,
arsa sahibi teklif şartlarını değiştiremez, belgeler herkesin kendi klasörüne yüklenir.
