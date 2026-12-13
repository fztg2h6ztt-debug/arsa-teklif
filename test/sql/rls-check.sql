\set ON_ERROR_STOP 0
grant all on all tables in schema public, storage to authenticated;
insert into auth.users (id, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000001', '{"role":"malik","name":"Malik"}'),
 ('00000000-0000-0000-0000-000000000002', '{"role":"muteahhit","name":"M1"}'),
 ('00000000-0000-0000-0000-000000000003', '{"role":"muteahhit","name":"M2"}');
set role authenticated;
-- malik
set request.jwt.sub = '00000000-0000-0000-0000-000000000001';
update profiles set role='admin' where id=auth.uid();  -- beklenen: hata
insert into parcels (id,title,model,city,district,ada,parsel,area_m2) values ('10000000-0000-0000-0000-000000000001','A','kat_karsiligi','Ankara','Etimesgut','1','2',1000);
insert into parcel_holders (parcel_id,name,pay,payda) values ('10000000-0000-0000-0000-000000000001','Ali',1,2),('10000000-0000-0000-0000-000000000001','Veli',1,2);
-- müteahhit 1
set request.jwt.sub = '00000000-0000-0000-0000-000000000002';
insert into contractors (user_id, firm, status) values (auth.uid(), 'F1', 'onayli'); -- beklenen: hata
insert into contractors (user_id, firm) values (auth.uid(), 'F1');
select 'm1 sees parcels', count(*), max(holder_count) from parcels;
select 'm1 sees holders', count(*) from parcel_holders;
insert into offers (id,parcel_id,ratio,total_units,owner_units,unit_net_m2,months) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',45,10,4,100,24);
insert into messages (offer_id, body) values ('20000000-0000-0000-0000-000000000001','Merhaba');
select 'm1 contacts before', count(*) from offer_contacts('20000000-0000-0000-0000-000000000001');
-- müteahhit 2
set request.jwt.sub = '00000000-0000-0000-0000-000000000003';
insert into contractors (user_id, firm) values (auth.uid(), 'F2');
select 'm2 sees offers', count(*) from offers;
select 'm2 sees messages', count(*) from messages;
update offers set ratio = 10 where id='20000000-0000-0000-0000-000000000001';
select 'm2 update hit', count(*) from offers where ratio=10;
-- malik
set request.jwt.sub = '00000000-0000-0000-0000-000000000001';
select 'owner sees offers', count(*), max(ratio) from offers;
update offers set ratio = 90 where id='20000000-0000-0000-0000-000000000001'; -- beklenen: hata
update offers set status='kabul' where id='20000000-0000-0000-0000-000000000001';
select 'owner contacts', * from offer_contacts('20000000-0000-0000-0000-000000000001');
select 'owner msgs', count(*) from messages;
