-- genişleme testi: schema.sql + kilit + genis sonrası, süper kullanıcıyla
\set ON_ERROR_STOP 0
grant all on all tables in schema public, storage to authenticated;
insert into auth.users (id, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1', '{"role":"malik","name":"Malik","member_type":"sirket","company":"ABC Ltd"}'),
 ('00000000-0000-0000-0000-0000000000a2', '{"role":"muteahhit","name":"M1"}'),
 ('00000000-0000-0000-0000-0000000000a3', '{"role":"muteahhit","name":"M2"}'),
 ('00000000-0000-0000-0000-0000000000a9', '{"role":"malik","name":"Admin"}');
alter table profiles disable trigger profiles_role_guard;
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000a9';
alter table profiles enable trigger profiles_role_guard;
select 'G1 uyelik turu (sirket ABC Ltd bekl)', member_type, company from profiles where id = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;
-- müteahhitler: M1 İstanbul 500-2000 konut; M2 Ankara
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into contractors (user_id, firm, yetki_no, yetki_grup, work_cities, min_m2, max_m2, use_types, models, company_type)
  values (auth.uid(), 'F1', 'AAA-1', 'B', '{İstanbul}', 500, 2000, '{konut}', '{kat_karsiligi}', 'limited');
insert into contractors (user_id, firm) values ('00000000-0000-0000-0000-0000000000a3', 'x'); -- hata bekl (RLS)
update contractors set min_m2 = 3000 where user_id = auth.uid(); -- hata bekl (min>max)
insert into contractor_projects (user_id, name, year, units, verified) values (auth.uid(), 'P1', 2020, 40, true);
select 'G2 proje kendi dogrulayamaz (f bekl)', verified from contractor_projects where name = 'P1';
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a3';
insert into contractors (user_id, firm, yetki_no, work_cities) values (auth.uid(), 'F2', 'BBB-2', '{Ankara}');
-- malik ilanı: taslak, sonra yayın
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
insert into parcels (id,title,model,use_type,city,district,hood,ada,parsel,area_m2,status,hmax,tapu_type,expected_ratio,lat,lng,owner_verified)
 values ('30000000-0000-0000-0000-000000000001','Kadıköy','kat_karsiligi','konut','İstanbul','Kadıköy','Moda','12','3',1000,'taslak','5 kat','hisseli',45,40.987654,29.025432,true);
select 'G3 sahip dogrulayamaz (f bekl)', owner_verified from parcels where id = '30000000-0000-0000-0000-000000000001';
insert into parcels (title,model,city,district,ada,parsel,area_m2,lat,lng) values ('X','satis','A','B','1','1',100,10,10); -- hata bekl (konut Turkiye disi)
update parcels set status = 'kaldirildi' where id = '30000000-0000-0000-0000-000000000001'; -- hata bekl
insert into parcel_docs (parcel_id,kind,name,path) values ('30000000-0000-0000-0000-000000000001','tapu','tapu.pdf','00000000-0000-0000-0000-0000000000a1/tapu.pdf');
insert into parcel_docs (parcel_id,kind,name,path,private) values ('30000000-0000-0000-0000-000000000001','kimlik','k.jpg','00000000-0000-0000-0000-0000000000a1/k.jpg',false);
insert into parcel_docs (parcel_id,kind,name,path) values ('30000000-0000-0000-0000-000000000001','imar','imar.pdf','00000000-0000-0000-0000-0000000000a1/imar.pdf');
insert into parcel_docs (parcel_id,kind,name,path) values ('30000000-0000-0000-0000-000000000001','foto','1.jpg','00000000-0000-0000-0000-0000000000a1/1.jpg');
select 'G4 tapu kimlik gizli (2 bekl)', count(*) from parcel_docs where private;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
select 'G5 taslak vitrinde yok (0 bekl)', count(*) from open_parcels() where id = '30000000-0000-0000-0000-000000000001';
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
update parcels set status = 'acik' where id = '30000000-0000-0000-0000-000000000001';
select 'G6 yayin tarihi (t bekl)', published_at is not null from parcels where id = '30000000-0000-0000-0000-000000000001';
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
select 'G7 uygun arsa bildirimi M1 (1 bekl)', count(*) from notifications where kind = 'uygun_arsa';
select 'G8 vitrin yaklasik konum (40.99 29.03 hisseli 45 1foto 1belge)', approx_lat, approx_lng, tapu_type, expected_ratio, photo_count, doc_count from open_parcels() where id = '30000000-0000-0000-0000-000000000001';
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a3';
select 'G9 M2 bildirim yok (0 bekl)', count(*) from notifications;
-- M1 kilit açar (hediye hak)
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a9';
update contractors set status = 'onayli' where user_id = '00000000-0000-0000-0000-0000000000a2';
reset role;
insert into iap_purchases (transaction_id,user_id,product_id,environment) values ('g-1','00000000-0000-0000-0000-0000000000a2','arsa_kilit_1','Sandbox');
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
select 'G10 onay bildirimi (1 bekl)', count(*) from notifications where kind = 'onay';
select 'G11 ac (t bekl)', unlock_parcel('30000000-0000-0000-0000-000000000001');
select 'G12 acinca belgeler tapu kimlik haric (imar foto bekl)', string_agg(kind, ' ' order by kind) from parcel_docs;
select 'G13 tam konum', lat, lng from parcels;
insert into offers (id,parcel_id,ratio,total_units,owner_units,unit_net_m2,months,start_date,valid_until,finance_model,unit_details,tech_spec)
 values ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',45,10,4,100,24,'2027-03-01',current_date - 1,'ozkaynak','2+1 kuzey cephe','A sinifi');
insert into offers (parcel_id,ratio,total_units,owner_units,unit_net_m2,months,finance_model) values ('30000000-0000-0000-0000-000000000001',45,10,4,100,24,'kumar'); -- hata bekl
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
select 'G14 sahip bildirimleri (ilgi yeni_teklif bekl)', string_agg(kind, ' ' order by kind) from notifications;
select 'G15 baskasinin bildirimini goremez', count(*) from notifications where user_id <> auth.uid();
update offers set status = 'kabul' where id = '40000000-0000-0000-0000-000000000001'; -- hata bekl (suresi dolmus)
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
update offers set valid_until = current_date + 30 where id = '40000000-0000-0000-0000-000000000001';
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
update offers set status = 'kabul' where id = '40000000-0000-0000-0000-000000000001';
select 'G16 kabul (kabul bekl)', status from offers;
insert into messages (offer_id, body) values ('40000000-0000-0000-0000-000000000001', 'Merhaba');
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
select 'G17 M1 bildirimleri (onay teklif_kabul uygun_arsa yeni_mesaj)', string_agg(kind, ' ' order by kind) from notifications;
select mark_read('40000000-0000-0000-0000-000000000001');
select 'G18 okundu (t bekl)', read_at is not null from messages;
select mark_notifications_read();
select 'G19 bildirim okunmamis (0 bekl)', count(*) from notifications where read_at is null;
insert into reviews (offer_id, contractor_id, rating) values ('40000000-0000-0000-0000-000000000001', auth.uid(), 5); -- hata bekl (muteahhit kendini)
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
insert into reviews (offer_id, contractor_id, rating, body) values ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 5, 'Iyi');
insert into reviews (offer_id, contractor_id, rating) values ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 1); -- hata bekl (tek)
select 'G20 degerlendirme (1 bekl)', count(*) from reviews;
-- şikâyet
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a3';
insert into reports (target_type, target_id, reason, note) values ('parcel', '30000000-0000-0000-0000-000000000001', 'sahte', 'Bu arsa baskasinin');
insert into reports (target_type, target_id, reason, status) values ('parcel', '30000000-0000-0000-0000-000000000001', 'sahte', 'kapandi'); -- hata bekl
update reports set status = 'kapandi'; -- etkisiz
select 'G21 sikayet acik (acik bekl)', status from reports;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
select 'G22 baskasinin sikayetini gormez (0 bekl)', count(*) from reports;
select 'G23 istatistik yetkisiz (hata bekl)', admin_stats();
update profiles set banned = true where id = auth.uid();
select 'G24 kendini engelleyemez (f bekl)', banned from profiles where id = auth.uid();
-- yönetici
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a9';
select 'G25 yonetici sikayet (1 bekl)', count(*) from reports;
update reports set status = 'incelendi', handled_at = now();
update contractor_projects set verified = true where name = 'P1';
select 'G26 proje dogrulandi (t bekl)', verified from contractor_projects where name = 'P1';
update parcels set owner_verified = true where id = '30000000-0000-0000-0000-000000000001';
select 'G27 mulkiyet dogrulandi (t bekl)', owner_verified from parcels where id = '30000000-0000-0000-0000-000000000001';
select 'G28 yonetici tapu gorur (4 bekl)', count(*) from parcel_docs;
select 'G29 istatistik', admin_stats()->'parcels', admin_stats()->'open_reports', admin_stats()->'unlocks_paid';
-- sahip ada parseli değiştirince doğrulama düşer
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
update parcels set parsel = '4' where id = '30000000-0000-0000-0000-000000000001';
select 'G30 dogrulama dustu (f bekl)', owner_verified from parcels where id = '30000000-0000-0000-0000-000000000001';
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
update contractor_projects set units = 41 where name = 'P1';
select 'G31 degisince proje dogrulamasi dustu (f bekl)', verified from contractor_projects where name = 'P1';
-- yönetici ilanı kaldırır ve sahibi engeller
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a9';
update parcels set status = 'kaldirildi' where id = '30000000-0000-0000-0000-000000000001';
update profiles set banned = true where id = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
update parcels set status = 'acik' where id = '30000000-0000-0000-0000-000000000001'; -- hata bekl
insert into parcels (title,model,city,district,ada,parsel,area_m2) values ('Y','satis','A','B','9','9',100); -- hata bekl (engelli)
insert into messages (offer_id, body) values ('40000000-0000-0000-0000-000000000001', 'x'); -- hata bekl (engelli)
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a3';
select 'G32 kaldirilan vitrinde yok (0 bekl)', count(*) from open_parcels() where id = '30000000-0000-0000-0000-000000000001';
reset role;
select 'G33 anon fonksiyon izni (f bekl)', has_function_privilege('anon', 'public.notify(uuid,text,text,text,text)', 'execute');
