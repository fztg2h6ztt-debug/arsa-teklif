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

## Kilit (ücretli kısım, onay bekliyor)
- `supabase/migrations/20261213_kilit.sql`: müteahhit bir arsanın ada, parsel, mahalle ve belgelerini ancak o arsanın kilidini açınca görür; teklif de ancak kilit açıkken verilir. Kilit hakları `iap_purchases` tablosunda, yalnızca sunucu yazar.
- `supabase/functions/iap-dogrula`: iPhone'daki App Store satın almasını (Apple imzası) doğrular, hakkı yazar. `apple-bildirim`: iade gelince hakkı geri alır.
- Web sürümü kilit hakkı satmaz; iPhone'da alınan hakkı burada da kullandırır.
- Göç ve web güncellemesi birlikte yayına alınmalı: göç olmadan yeni web `open_parcels` bulamaz, web güncellemesi olmadan eski web müteahhide boş liste gösterir.
- Testler: `test/sql/kilit-check.sql` (yerel Postgres, 22 kontrol), `supabase/functions/_test/iap_test.ts` (Deno, 10 test), `test/live-smoke.mjs`.

## Yetki belgesi, ücretsiz deneme ve filtreler

- Müteahhit, kilit açmadan önce yapı müteahhitliği yetki belgesi numarasını ve grubunu girer. Numara tek hesapta kullanılabilir.
- Grup otomatik gelmez: resmi sorgu (e-Devlet, Müteahhit Bilgileri Sorgulama) yalnızca e-Devlet girişiyle çalışıyor ve açık bir servis yok. Yönetici numarayı kendi e-Devlet girişiyle kontrol edip onaylar.
- Onayla birlikte 15 günlük ücretsiz deneme başlar, en çok 10 kilit. Deneme belge numarasına bağlıdır, hesap silinip açılınca yenilenmez.
- Deneme bitince her kilit iPhone uygulamasından tek seferlik ödenir (App Store'da 1000 TL'ye en yakın fiyat basamağı).
- Arsalarda kullanım türü var: konut, ticari, ticari + konut. Vitrinde il, ilçe, tapu alanı (m²), model ve kullanım filtresi var.
- İmar sorgusu (`imar.js`): her ilçe için e-Devlet'te "<ilçe> imar" araması, Ankara için ayrıca Ankara Büyükşehir e-İmar, her arsada TKGM Parsel Sorgu.
