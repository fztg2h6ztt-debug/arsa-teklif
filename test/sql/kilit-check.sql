-- kilit testi: schema.sql + migrations/20261213_kilit.sql sonrası, süper kullanıcıyla çalıştırılır
\set ON_ERROR_STOP 0
grant all on all tables in schema public, storage to authenticated;
insert into auth.users (id, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000001', '{"role":"malik","name":"Malik"}'),
 ('00000000-0000-0000-0000-000000000002', '{"role":"muteahhit","name":"M1"}'),
 ('00000000-0000-0000-0000-000000000003', '{"role":"muteahhit","name":"M2"}');
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-000000000001';
insert into parcels (id,title,model,city,district,hood,ada,parsel,area_m2) values ('10000000-0000-0000-0000-000000000001','A','kat_karsiligi','Ankara','Etimesgut','Bağlıca','101','7',1000);
insert into parcel_docs (parcel_id,kind,name,path) values ('10000000-0000-0000-0000-000000000001','tapu','tapu.pdf','00000000-0000-0000-0000-000000000001/x-tapu.pdf');
set request.jwt.sub = '00000000-0000-0000-0000-000000000002';
select 'T1 vitrin oncesi firma yok (0 bekl)', count(*) from open_parcels();
insert into contractors (user_id, firm) values (auth.uid(), 'F1');
select 'T2 vitrin (1, unlocked f bekl)', count(*), bool_or(unlocked) from open_parcels();
select 'T3 parcels satiri kilitli (0 bekl)', count(*) from parcels;
select 'T4 belge kilitli (0 bekl)', count(*) from parcel_docs;
select 'T5 hak (0 bekl)', my_credits();
select 'T6a yetki yokken acma (yetki hatasi bekl)', unlock_parcel('10000000-0000-0000-0000-000000000001');
select 'T6 hak yokken acma (hata bekl)', unlock_parcel('10000000-0000-0000-0000-000000000001');
insert into offers (parcel_id,ratio,total_units,owner_units,unit_net_m2,months) values ('10000000-0000-0000-0000-000000000001',45,10,4,100,24); -- hata bekl
insert into iap_purchases (transaction_id,user_id,product_id) values ('sahte',auth.uid(),'arsa_kilit_1'); -- hata bekl (RLS)
select 'T7 sahte hak yazilamadi (0 bekl)', my_credits();
select 'T8 hediye veremez (hata bekl)', grant_unlock_credit(auth.uid(), 5);
update contractors set yetki_no = ' abc-123 ', yetki_grup = 'C' where user_id = auth.uid();
select 'T8b yetki no buyuk harf (ABC-123 bekl)', yetki_no from contractors where user_id = auth.uid();
reset role;
insert into iap_purchases (transaction_id,user_id,product_id,environment) values ('2000000111',
  '00000000-0000-0000-0000-000000000002','arsa_kilit_1','Sandbox');
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-000000000002';
select 'T9 hak (1 bekl)', my_credits();
select 'T10 ac (t bekl)', unlock_parcel('10000000-0000-0000-0000-000000000001');
select 'T11 tekrar ac hak harcamaz (t bekl)', unlock_parcel('10000000-0000-0000-0000-000000000001');
select 'T12 hak (0 bekl)', my_credits();
select 'T13 ada parsel gorunur', ada, parsel, hood from parcels;
select 'T14 belge (1 bekl; genis sonrasi tapu gizli: 0)', count(*) from parcel_docs;
insert into offers (id,parcel_id,ratio,total_units,owner_units,unit_net_m2,months) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',45,10,4,100,24);
select 'T15 teklif (1 bekl)', count(*) from offers;
update iap_purchases set parcel_id = null; -- RLS: guncelleme yok
select 'T16 hak geri alinamadi (0 bekl)', my_credits();
-- M2 hiçbir şey görmez
set request.jwt.sub = '00000000-0000-0000-0000-000000000003';
insert into contractors (user_id, firm) values (auth.uid(), 'F2');
select 'T17 m2 parcels (0 bekl)', count(*) from parcels;
select 'T18 m2 vitrin (1 bekl)', count(*), max(city) from open_parcels();
select 'T19 m2 satin alma gormez (0 bekl)', count(*) from iap_purchases;
-- iade: kilit kapanır, teklif verdiği için arsa görünür kalır
reset role;
update iap_purchases set revoked_at = now() where transaction_id = '2000000111';
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-000000000002';
select 'T20 iade sonrasi has_unlock (f bekl)', has_unlock('10000000-0000-0000-0000-000000000001');
-- arsa sahibi görünüm
set request.jwt.sub = '00000000-0000-0000-0000-000000000001';
select 'T21 sahip vitrinde kendi arsasini gormez (0 bekl)', count(*) from open_parcels();
select 'T22 sahip teklif (1 bekl)', count(*) from offers;

-- ---------------------------------------------------------------- yetki belgesi ve deneme
reset role;
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-000000000004', '{"role":"malik","name":"Yonetici"}');
set session_replication_role = replica;
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000000004';
set session_replication_role = origin;
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-000000000001';
insert into parcels (id,title,model,use_type,city,district,ada,parsel,area_m2) values
 ('10000000-0000-0000-0000-000000000002','B','satis','ticari','Ankara','Sincan','55','3',600),
 ('10000000-0000-0000-0000-000000000003','C','kentsel_donusum','karma','İstanbul','Kadıköy','9','1',400);
set request.jwt.sub = '00000000-0000-0000-0000-000000000003';
select 'T23 m2 yetkisiz acma (yetki hatasi bekl)', unlock_parcel('10000000-0000-0000-0000-000000000001');
update contractors set yetki_no = 'ABC-123' where user_id = auth.uid(); -- hata bekl (ayni belge)
select 'T24 ayni belge kullanilamadi (bos bekl)', yetki_no from contractors where user_id = auth.uid();
update contractors set yetki_no = 'XYZ-9', yetki_grup = 'B' where user_id = auth.uid();
update contractors set status = 'onayli' where user_id = auth.uid(); -- hata bekl
select 'T25 kendini onaylayamaz (eksik bekl)', status from contractors where user_id = auth.uid();
select 'T26 onay oncesi deneme (t f 0 bekl)', has_yetki, approved, free_left from my_trial();
select 'T27 onaysiz ve haksiz acma (Kilit hakkiniz yok bekl)', unlock_parcel('10000000-0000-0000-0000-000000000001');
set request.jwt.sub = '00000000-0000-0000-0000-000000000004';
update contractors set status = 'onayli' where user_id = '00000000-0000-0000-0000-000000000003';
update contractors set yetki_no = '', status = 'onayli' where user_id = '00000000-0000-0000-0000-000000000002'; -- hata bekl
set request.jwt.sub = '00000000-0000-0000-0000-000000000003';
select 'T28 onay sonrasi deneme (t t 10, ~15 gun bekl)', has_yetki, approved, free_left, round(extract(epoch from ends_at - started_at)/86400) from my_trial();
select 'T29 ucretsiz ac (t bekl)', unlock_parcel('10000000-0000-0000-0000-000000000001');
select 'T30 deneme kaldi (9 bekl), hak (0 bekl)', (select free_left from my_trial()), my_credits();
select 'T31 ada gorunur (101 bekl)', ada from parcels where id = '10000000-0000-0000-0000-000000000001';
select 'T32 vitrin kullanim turu', id, use_type, unlocked from open_parcels() order by title;
update contractors set yetki_grup = 'A' where user_id = auth.uid();
select 'T33 grup degisince incelemeye (incelemede bekl)', status from contractors where user_id = auth.uid();
select 'T34 incelemedeyken deneme yok (Kilit hakkiniz yok bekl)', unlock_parcel('10000000-0000-0000-0000-000000000002');
set request.jwt.sub = '00000000-0000-0000-0000-000000000004';
update contractors set status = 'onayli' where user_id = '00000000-0000-0000-0000-000000000003';
set request.jwt.sub = '00000000-0000-0000-0000-000000000003';
select 'T35 yeniden onayda deneme sifirlanmaz (9 bekl)', free_left from my_trial();
reset role;
update trial_claims set started_at = now() - interval '16 days' where yetki_no = 'XYZ-9';
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-000000000003';
select 'T36 sure bitti (0 bekl)', free_left from my_trial();
select 'T37 sure bitince acma (Kilit hakkiniz yok bekl)', unlock_parcel('10000000-0000-0000-0000-000000000002');
reset role;
update trial_claims set started_at = now(), free_used = 10 where yetki_no = 'XYZ-9';
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-000000000003';
select 'T38 sinir doldu (Kilit hakkiniz yok bekl)', unlock_parcel('10000000-0000-0000-0000-000000000003');
select 'T39 m2 trial_claims okuyamaz (0 bekl)', count(*) from trial_claims;
select 'T40 deneme satiri hak sayilmaz (0 bekl)', my_credits();
