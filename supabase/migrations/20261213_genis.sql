-- ArsaTeklif 1. aşama genişleme (Salih'in 13 Aralık özellik listesi). 20261213_kilit.sql'den SONRA çalışır.
-- Üyelik türleri, ilan alanları (tapu, Hmax, beklenen oran, konum), müteahhit tercihleri ve kapasite,
-- zengin teklif alanları, mesaj okundu bilgisi, değerlendirme, şikâyet, uygulama içi bildirim,
-- eşleştirme bildirimi, yönetici moderasyonu ve istatistikler.
-- Doğrulama alanları (mülkiyet doğrulandı, proje doğrulandı) yalnızca yöneticinin elle kontrolüyle işaretlenir;
-- resmi kayıtlara otomatik sorgu YOKTUR.
-- Birden fazla kez çalıştırılabilir.

-- ---------------------------------------------------------------- üyelik

alter table public.profiles add column if not exists member_type text not null default 'bireysel';
alter table public.profiles add column if not exists company text not null default '';
alter table public.profiles add column if not exists banned boolean not null default false;
alter table public.profiles drop constraint if exists profiles_member_type_check;
alter table public.profiles add constraint profiles_member_type_check check (member_type in ('bireysel', 'sirket'));

create or replace function public.is_banned() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select banned from public.profiles where id = auth.uid()), false)
$$;

-- Engelleme alanını yalnızca yönetici değiştirir.
create or replace function public.guard_profile_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then new.banned := old.banned; end if;
  return new;
end $$;
drop trigger if exists profiles_admin_guard on public.profiles;
create trigger profiles_admin_guard before update on public.profiles
  for each row execute function public.guard_profile_admin();

-- Kayıt formundaki üyelik türü (bireysel / şirket) profile yazılır.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, role, name, phone, member_type, company)
  values (new.id,
          case when new.raw_user_meta_data->>'role' = 'muteahhit' then 'muteahhit' else 'malik' end,
          coalesce(new.raw_user_meta_data->>'name', ''),
          coalesce(new.phone, ''),
          case when new.raw_user_meta_data->>'member_type' = 'sirket' then 'sirket' else 'bireysel' end,
          left(coalesce(new.raw_user_meta_data->>'company', ''), 160))
  on conflict (id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------- müteahhit profili

alter table public.contractors add column if not exists company_type text not null default '';
alter table public.contractors add column if not exists work_cities text[] not null default '{}';
alter table public.contractors add column if not exists min_m2 numeric(12,2);
alter table public.contractors add column if not exists max_m2 numeric(12,2);
alter table public.contractors add column if not exists use_types text[] not null default '{}';
alter table public.contractors add column if not exists models text[] not null default '{}';
alter table public.contractors add column if not exists capacity_units integer;
alter table public.contractors add column if not exists finance_note text not null default '';
alter table public.contractors add column if not exists about text not null default '';
alter table public.contractors add column if not exists logo_path text not null default '';
alter table public.contractors drop constraint if exists contractors_profile_check;
alter table public.contractors add constraint contractors_profile_check check (
  company_type in ('', 'sahis', 'limited', 'anonim')
  and (min_m2 is null or min_m2 >= 0) and (max_m2 is null or max_m2 >= 0)
  and (min_m2 is null or max_m2 is null or min_m2 <= max_m2)
  and (capacity_units is null or capacity_units between 0 and 100000)
  and use_types <@ array['konut', 'ticari', 'karma']::text[]
  and models <@ array['satis', 'kat_karsiligi', 'kentsel_donusum']::text[]
  and cardinality(work_cities) <= 30
  and char_length(finance_note) <= 1000 and char_length(about) <= 2000);

alter table public.contractor_projects add column if not exists state text not null default 'bitti';
alter table public.contractor_projects add column if not exists city text not null default '';
alter table public.contractor_projects add column if not exists reference text not null default '';
alter table public.contractor_projects add column if not exists verified boolean not null default false;
alter table public.contractor_projects drop constraint if exists contractor_projects_state_check;
alter table public.contractor_projects add constraint contractor_projects_state_check check (state in ('bitti', 'devam'));

-- Projeyi "doğrulandı" yalnızca yönetici işaretler; müteahhit projeyi değiştirirse işaret düşer.
create or replace function public.guard_project_verified() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then new.verified := false;
  elsif (to_jsonb(new) - 'verified') is distinct from (to_jsonb(old) - 'verified') then new.verified := false;
  else new.verified := old.verified;
  end if;
  return new;
end $$;
drop trigger if exists contractor_projects_verified_guard on public.contractor_projects;
create trigger contractor_projects_verified_guard before insert or update on public.contractor_projects
  for each row execute function public.guard_project_verified();

drop policy if exists cprojects_write on public.contractor_projects;
create policy cprojects_write on public.contractor_projects for all
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());

-- Firma logoları: herkese açık, kişisel veri değil. Herkes yalnızca kendi klasörüne yazar.
insert into storage.buckets (id, name, public) values ('logolar', 'logolar', true) on conflict (id) do nothing;
drop policy if exists logolar_write on storage.objects;
create policy logolar_write on storage.objects for insert to authenticated
  with check (bucket_id = 'logolar' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists logolar_delete on storage.objects;
create policy logolar_delete on storage.objects for delete to authenticated
  using (bucket_id = 'logolar' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------- arsa ilanı

alter table public.parcels add column if not exists hmax text not null default '';
alter table public.parcels add column if not exists tapu_type text not null default 'mustakil';
alter table public.parcels add column if not exists tapu_status text not null default 'tapulu';
alter table public.parcels add column if not exists expected_ratio numeric(5,2);
alter table public.parcels add column if not exists lat numeric(9,6);
alter table public.parcels add column if not exists lng numeric(9,6);
alter table public.parcels add column if not exists owner_verified boolean not null default false;
alter table public.parcels add column if not exists published_at timestamptz;
alter table public.parcels drop constraint if exists parcels_ilan_check;
alter table public.parcels add constraint parcels_ilan_check check (
  tapu_type in ('mustakil', 'hisseli')
  and tapu_status in ('tapulu', 'kat_irtifakli', 'kat_mulkiyetli', 'hisseli_tapu', 'diger')
  and (expected_ratio is null or (expected_ratio > 0 and expected_ratio < 100))
  and (lat is null or lat between 35 and 43) and (lng is null or lng between 25 and 45)
  and ((lat is null) = (lng is null)));
alter table public.parcels drop constraint if exists parcels_status_check;
alter table public.parcels add constraint parcels_status_check check (status in ('taslak', 'acik', 'kapali', 'kaldirildi'));

-- Yönetici alanları: mülkiyet doğrulandı ve "kaldırıldı" durumunu yalnızca yönetici değiştirir.
create or replace function public.guard_parcel_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_banned() then raise exception 'Hesabınız engellendi'; end if;
  if not public.is_admin() then
    if tg_op = 'INSERT' then
      new.owner_verified := false;
      if new.status = 'kaldirildi' then raise exception 'Bu durum yalnızca yönetici tarafından verilir'; end if;
    else
      new.owner_verified := old.owner_verified;
      if old.status = 'kaldirildi' or new.status = 'kaldirildi' then
        if new.status is distinct from old.status then raise exception 'Bu ilan yönetici tarafından kaldırıldı'; end if;
      end if;
      -- Konum ya da ada/parsel değişirse mülkiyet doğrulaması düşer
      if (new.ada, new.parsel, new.city, new.district) is distinct from (old.ada, old.parsel, old.city, old.district) then
        new.owner_verified := false;
      end if;
    end if;
  end if;
  if new.status = 'acik' and (tg_op = 'INSERT' or old.status is distinct from 'acik') then new.published_at := now(); end if;
  return new;
end $$;
drop trigger if exists parcels_admin_guard on public.parcels;
create trigger parcels_admin_guard before insert or update on public.parcels
  for each row execute function public.guard_parcel_admin();

drop policy if exists parcels_admin_update on public.parcels;
create policy parcels_admin_update on public.parcels for update using (public.is_admin()) with check (public.is_admin());

-- Belgeler: fotoğraf ve kimlik türü eklendi. Tapu ve kimlik belgesi yalnızca sahibine ve yöneticiye görünür (KVKK).
alter table public.parcel_docs add column if not exists private boolean not null default false;
alter table public.parcel_docs drop constraint if exists parcel_docs_kind_check;
alter table public.parcel_docs add constraint parcel_docs_kind_check check (kind in ('imar', 'tapu', 'rapor', 'foto', 'kimlik', 'diger'));
create or replace function public.guard_parcel_doc() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind in ('tapu', 'kimlik') then new.private := true; end if;
  return new;
end $$;
drop trigger if exists parcel_docs_private_guard on public.parcel_docs;
create trigger parcel_docs_private_guard before insert or update on public.parcel_docs
  for each row execute function public.guard_parcel_doc();
update public.parcel_docs set private = true where kind in ('tapu', 'kimlik') and not private;

drop policy if exists pdocs_read on public.parcel_docs;
create policy pdocs_read on public.parcel_docs for select using (
  public.owns_parcel(parcel_id) or public.is_admin()
  or (not private and (public.has_unlock(parcel_id)
      or exists (select 1 from public.offers o where o.parcel_id = parcel_docs.parcel_id and o.contractor_id = auth.uid()))));

-- Depodaki dosya: kendi klasörü, yönetici ya da okuma izni olan bir arsa belgesi (yukarıdaki kurala tabi).
drop policy if exists belgeler_read on storage.objects;
create policy belgeler_read on storage.objects for select to authenticated using (
  bucket_id = 'belgeler' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_admin()
    or exists (select 1 from public.parcel_docs d where d.path = storage.objects.name)));

-- ---------------------------------------------------------------- teklif

alter table public.offers add column if not exists start_date date;
alter table public.offers add column if not exists valid_until date;
alter table public.offers add column if not exists unit_details text not null default '';
alter table public.offers add column if not exists commercial_share text not null default '';
alter table public.offers add column if not exists tech_spec text not null default '';
alter table public.offers add column if not exists finance_model text not null default '';
alter table public.offers drop constraint if exists offers_detay_check;
alter table public.offers add constraint offers_detay_check check (
  finance_model in ('', 'ozkaynak', 'banka_kredisi', 'on_satis', 'karma')
  and char_length(unit_details) <= 2000 and char_length(commercial_share) <= 1000 and char_length(tech_spec) <= 4000);

create or replace function public.guard_offer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select owner_id into owner from public.parcels where id = new.parcel_id;
  if public.is_admin() then return new; end if;
  if auth.uid() = owner then
    if (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at')
       or new.status not in ('kabul', 'red') then
      raise exception 'Arsa sahibi yalnızca teklifi kabul ya da reddedebilir';
    end if;
    if new.status = 'kabul' and old.status <> 'kabul' and old.valid_until is not null and old.valid_until < current_date then
      raise exception 'Teklifin geçerlilik süresi dolmuş';
    end if;
  elsif auth.uid() = old.contractor_id then
    if new.parcel_id <> old.parcel_id or new.contractor_id <> old.contractor_id then
      raise exception 'Teklifin arsası değiştirilemez';
    end if;
    if new.status not in ('gonderildi', 'geri_cekildi') then
      raise exception 'Müteahhit teklifi yalnızca güncelleyebilir ya da geri çekebilir';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- mesaj okundu bilgisi

alter table public.messages add column if not exists read_at timestamptz;
create or replace function public.mark_read(oid uuid) returns void
language sql security definer set search_path = '' as $$
  update public.messages set read_at = now()
  where offer_id = oid and sender_id <> auth.uid() and read_at is null and public.in_offer(oid)
$$;

-- Engellenen kullanıcı yeni ilan, teklif ya da mesaj yazamaz.
create or replace function public.guard_not_banned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_banned() then raise exception 'Hesabınız engellendi'; end if;
  return new;
end $$;
drop trigger if exists offers_banned_guard on public.offers;
create trigger offers_banned_guard before insert on public.offers for each row execute function public.guard_not_banned();
drop trigger if exists messages_banned_guard on public.messages;
create trigger messages_banned_guard before insert on public.messages for each row execute function public.guard_not_banned();

-- ---------------------------------------------------------------- değerlendirme

create table if not exists public.reviews (
  id            uuid primary key default gen_random_uuid(),
  offer_id      uuid not null unique references public.offers (id) on delete cascade,
  contractor_id uuid not null references public.contractors (user_id) on delete cascade,
  author_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  rating        integer not null check (rating between 1 and 5),
  body          text not null default '' check (char_length(body) <= 1000),
  created_at    timestamptz not null default now()
);
alter table public.reviews enable row level security;
drop policy if exists reviews_read on public.reviews;
create policy reviews_read on public.reviews for select using (auth.uid() is not null);
-- Yalnızca görüşmeye geçtiği (kabul ettiği) teklifin müteahhidini, arsa sahibi değerlendirir.
drop policy if exists reviews_insert on public.reviews;
create policy reviews_insert on public.reviews for insert with check (
  author_id = auth.uid() and not public.is_banned() and exists (
    select 1 from public.offers o join public.parcels p on p.id = o.parcel_id
    where o.id = offer_id and o.status = 'kabul' and p.owner_id = auth.uid() and o.contractor_id = reviews.contractor_id));
drop policy if exists reviews_delete on public.reviews;
create policy reviews_delete on public.reviews for delete using (author_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------- şikâyet

create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('parcel', 'contractor', 'offer', 'message', 'user')),
  target_id   uuid not null,
  reason      text not null check (reason in ('sahte', 'yanlis_bilgi', 'dolandiricilik', 'hakaret', 'diger')),
  note        text not null default '' check (char_length(note) <= 1000),
  status      text not null default 'acik' check (status in ('acik', 'incelendi', 'kapandi')),
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);
alter table public.reports enable row level security;
drop policy if exists reports_read on public.reports;
create policy reports_read on public.reports for select using (reporter_id = auth.uid() or public.is_admin());
drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports for insert with check (reporter_id = auth.uid() and status = 'acik');
drop policy if exists reports_admin on public.reports;
create policy reports_admin on public.reports for update using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------- bildirimler (uygulama içi)

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null,
  title       text not null,
  body        text not null default '',
  link        text not null default '',   -- 'parcel:<id>' ya da 'offer:<id>'
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select using (user_id = auth.uid());
-- Yazma politikası yok: satırları yalnızca aşağıdaki tetikleyiciler yazar.

create or replace function public.mark_notifications_read() returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null
$$;

create or replace function public.notify(uid uuid, k text, t text, b text, l text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, link) values (uid, k, t, left(b, 300), l)
$$;

-- Eşleştirme: müteahhidin çalıştığı iller, arsa büyüklüğü, kullanım ve model tercihleri.
-- Boş bırakılan tercih "hepsi" sayılır. Bildirim yalnızca tüm koşullar uyarsa gider.
create or replace function public.parcel_matches(p public.parcels, c public.contractors) returns boolean
language sql immutable set search_path = '' as $$
  select (cardinality(c.work_cities) = 0 or exists (
            select 1 from unnest(c.work_cities) w where lower(btrim(w)) = lower(btrim(p.city))))
     and (c.min_m2 is null or p.area_m2 >= c.min_m2)
     and (c.max_m2 is null or p.area_m2 <= c.max_m2)
     and (cardinality(c.use_types) = 0 or p.use_type = any (c.use_types))
     and (cardinality(c.models) = 0 or p.model = any (c.models))
$$;

create or replace function public.notify_offer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record; firm text;
begin
  select id, owner_id, title into p from public.parcels where id = new.parcel_id;
  select c.firm into firm from public.contractors c where c.user_id = new.contractor_id;
  if tg_op = 'INSERT' then
    perform public.notify(p.owner_id, 'yeni_teklif', 'Arsanıza yeni teklif geldi', coalesce(firm, 'Bir müteahhit') || ' · ' || p.title, 'offer:' || new.id);
  elsif new.status is distinct from old.status then
    if new.status = 'kabul' then
      perform public.notify(new.contractor_id, 'teklif_kabul', 'Teklifiniz kabul edildi', p.title || ' · arsa sahibi görüşmeye geçti', 'offer:' || new.id);
    elsif new.status = 'red' then
      perform public.notify(new.contractor_id, 'teklif_red', 'Teklifiniz reddedildi', p.title, 'offer:' || new.id);
    elsif new.status = 'gonderildi' and old.status = 'geri_cekildi' then
      perform public.notify(p.owner_id, 'yeni_teklif', 'Arsanıza yeni teklif geldi', coalesce(firm, 'Bir müteahhit') || ' · ' || p.title, 'offer:' || new.id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists offers_notify on public.offers;
create trigger offers_notify after insert or update of status on public.offers
  for each row execute function public.notify_offer();

create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  select o2.id, o2.contractor_id, p.owner_id, p.title into o
  from public.offers o2 join public.parcels p on p.id = o2.parcel_id where o2.id = new.offer_id;
  perform public.notify(case when new.sender_id = o.owner_id then o.contractor_id else o.owner_id end,
    'yeni_mesaj', 'Yeni mesajınız var', o.title, 'offer:' || o.id);
  return null;
end $$;
drop trigger if exists messages_notify on public.messages;
create trigger messages_notify after insert on public.messages for each row execute function public.notify_message();

-- Kilit açılınca arsa sahibine: bir müteahhit arsanızla ilgileniyor (firma adı verilmez).
create or replace function public.notify_unlock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  if new.parcel_id is not null and (tg_op = 'INSERT' or old.parcel_id is null) then
    select owner_id, title into p from public.parcels where id = new.parcel_id;
    if found then
      perform public.notify(p.owner_id, 'ilgi', 'Bir müteahhit arsanızla ilgileniyor', p.title, 'parcel:' || new.parcel_id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists iap_notify on public.iap_purchases;
create trigger iap_notify after insert or update of parcel_id on public.iap_purchases
  for each row execute function public.notify_unlock();

-- Arsa yayına alınınca uygun müteahhitlere: size uygun yeni arsa (ada/parsel verilmez).
create or replace function public.notify_new_parcel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'acik' and (tg_op = 'INSERT' or old.status is distinct from 'acik') then
    insert into public.notifications (user_id, kind, title, body, link)
    select c.user_id, 'uygun_arsa', 'Size uygun yeni arsa eklendi',
           left(new.title || ' · ' || new.district || ' / ' || new.city, 300), 'parcel:' || new.id
    from public.contractors c join public.profiles pr on pr.id = c.user_id
    where c.user_id <> new.owner_id and not pr.banned and c.yetki_no <> '' and public.parcel_matches(new, c)
      and not exists (select 1 from public.notifications n where n.user_id = c.user_id and n.link = 'parcel:' || new.id and n.kind = 'uygun_arsa');
  end if;
  return null;
end $$;
drop trigger if exists parcels_notify on public.parcels;
create trigger parcels_notify after insert or update of status on public.parcels
  for each row execute function public.notify_new_parcel();

create or replace function public.notify_contractor_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'onayli' then
      perform public.notify(new.user_id, 'onay', 'Belgeleriniz onaylandı',
        '15 gün boyunca en çok 10 arsanın kilidini ücretsiz açabilirsiniz.', '');
    elsif new.status = 'eksik' then
      perform public.notify(new.user_id, 'eksik', 'Belgelerinizde eksik var', 'Firma bölümünden belgelerinizi kontrol edin.', '');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists contractors_notify on public.contractors;
create trigger contractors_notify after update of status on public.contractors
  for each row execute function public.notify_contractor_status();

-- ---------------------------------------------------------------- vitrin (kilitsiz genel bilgiler)
-- Konum yalnızca yaklaşık (yaklaşık 1 km) verilir; tam nokta kilit açılınca parcels satırından görünür.
-- Engellenen kullanıcının ve kaldırılan ilanların arsaları görünmez.

drop function if exists public.open_parcels();
create or replace function public.open_parcels()
returns table (id uuid, title text, model text, use_type text, city text, district text, area_m2 numeric, zoning text,
               kaks numeric, taks numeric, floors text, hmax text, tapu_type text, tapu_status text, expected_ratio numeric,
               approx_lat numeric, approx_lng numeric, owner_verified boolean, expect text, holder_count integer,
               doc_count integer, photo_count integer, created_at timestamptz, unlocked boolean, offered boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.title, p.model, p.use_type, p.city, p.district, p.area_m2, p.zoning, p.kaks, p.taks, p.floors,
         p.hmax, p.tapu_type, p.tapu_status, p.expected_ratio, round(p.lat, 2), round(p.lng, 2), p.owner_verified,
         p.expect, p.holder_count,
         (select count(*)::int from public.parcel_docs d where d.parcel_id = p.id and not d.private and d.kind <> 'foto'),
         (select count(*)::int from public.parcel_docs d where d.parcel_id = p.id and d.kind = 'foto'),
         coalesce(p.published_at, p.created_at), public.has_unlock(p.id),
         exists (select 1 from public.offers o where o.parcel_id = p.id and o.contractor_id = auth.uid())
  from public.parcels p join public.profiles pr on pr.id = p.owner_id
  where p.status = 'acik' and p.owner_id <> auth.uid() and not pr.banned
    and (public.is_admin() or exists (select 1 from public.contractors c where c.user_id = auth.uid()))
  order by coalesce(p.published_at, p.created_at) desc
$$;

-- ---------------------------------------------------------------- yönetici

-- Yönetici istatistikleri: kullanıcı, ilan, teklif, kilit ve şehir dağılımı.
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Yalnızca yönetici'; end if;
  return jsonb_build_object(
    'users', (select jsonb_object_agg(role, n) from (select role, count(*) n from public.profiles group by role) x),
    'parcels', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.parcels group by status) x),
    'offers', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.offers group by status) x),
    'unlocks_paid', (select count(*) from public.iap_purchases where environment not in ('deneme', 'hediye') and parcel_id is not null),
    'unlocks_free', (select count(*) from public.iap_purchases where environment = 'deneme'),
    'purchases', (select count(*) from public.iap_purchases where environment = 'Production'),
    'open_reports', (select count(*) from public.reports where status = 'acik'),
    'cities', (select coalesce(jsonb_agg(jsonb_build_object('city', city, 'n', n) order by n desc), '[]'::jsonb)
               from (select city, count(*) n from public.parcels where status = 'acik' group by city order by n desc limit 10) x));
end $$;

-- ---------------------------------------------------------------- fonksiyon izinleri

revoke execute on function public.guard_profile_admin() from public, anon, authenticated;
revoke execute on function public.guard_project_verified() from public, anon, authenticated;
revoke execute on function public.guard_parcel_admin() from public, anon, authenticated;
revoke execute on function public.guard_parcel_doc() from public, anon, authenticated;
revoke execute on function public.guard_not_banned() from public, anon, authenticated;
revoke execute on function public.notify_offer() from public, anon, authenticated;
revoke execute on function public.notify_message() from public, anon, authenticated;
revoke execute on function public.notify_unlock() from public, anon, authenticated;
revoke execute on function public.notify_new_parcel() from public, anon, authenticated;
revoke execute on function public.notify_contractor_status() from public, anon, authenticated;
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.parcel_matches(public.parcels, public.contractors) from public, anon;
revoke execute on function public.is_banned() from public, anon;
revoke execute on function public.mark_read(uuid) from public, anon;
revoke execute on function public.mark_notifications_read() from public, anon;
revoke execute on function public.open_parcels() from public, anon;
revoke execute on function public.admin_stats() from public, anon;
grant execute on function public.is_banned() to authenticated;
grant execute on function public.mark_read(uuid) to authenticated;
grant execute on function public.mark_notifications_read() to authenticated;
grant execute on function public.open_parcels() to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.parcel_matches(public.parcels, public.contractors) to authenticated;
