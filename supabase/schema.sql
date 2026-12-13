-- ArsaTeklif veritabanı şeması. 2026-12-13 Supabase projesi arsa-teklif (fkzuyyftqmnqrwgejvvs) üzerine kuruldu.
-- Emlak CRM'den ayrı, yeni bir Supabase projesinde çalıştırılmak üzere yazıldı.
-- Supabase panelinde: SQL Editor > New query > bu dosyanın tamamı > Run.
-- Birden fazla kez çalıştırılabilir.

-- ---------------------------------------------------------------- kullanıcılar

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        text not null default 'malik' check (role in ('malik', 'muteahhit', 'admin')),
  name        text not null default '',
  phone       text not null default '',     -- yalnızca kendisi, yönetici ve anlaşılan karşı taraf görür
  city        text not null default '',
  created_at  timestamptz not null default now()
);

-- Rol kullanıcı tarafından 'admin' yapılamaz (aşağıdaki tetikleyici).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'admin' and not public.is_admin() then
    raise exception 'Yönetici rolü yalnızca yönetici tarafından verilir';
  end if;
  return new;
end $$;
drop trigger if exists profiles_role_guard on public.profiles;
create trigger profiles_role_guard before insert or update of role on public.profiles
  for each row execute function public.guard_profile_role();

-- Yeni kayıtta profil satırı açılır. Rol, kayıt formundaki seçimden gelir.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, role, name, phone)
  values (new.id,
          case when new.raw_user_meta_data->>'role' = 'muteahhit' then 'muteahhit' else 'malik' end,
          coalesce(new.raw_user_meta_data->>'name', ''),
          coalesce(new.phone, ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- müteahhit profili

create table if not exists public.contractors (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  firm        text not null,
  person      text not null default '',
  city        text not null default '',
  since       integer check (since between 1900 and 2100),
  tax_no      text not null default '',
  status      text not null default 'eksik' check (status in ('eksik', 'incelemede', 'onayli')),
  verified_at timestamptz,
  verified_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Müteahhit kendi durumunu 'onayli' yapamaz; yalnızca 'incelemede'ye gönderebilir.
create or replace function public.guard_contractor_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    if new.status = 'onayli' and (tg_op = 'INSERT' or old.status is distinct from 'onayli') then
      raise exception 'Onay yalnızca yönetici tarafından verilir';
    end if;
    new.verified_at := case when tg_op = 'UPDATE' then old.verified_at else null end;
    new.verified_by := case when tg_op = 'UPDATE' then old.verified_by else null end;
  end if;
  return new;
end $$;
drop trigger if exists contractors_status_guard on public.contractors;
create trigger contractors_status_guard before insert or update on public.contractors
  for each row execute function public.guard_contractor_status();

create table if not exists public.contractor_docs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.contractors (user_id) on delete cascade,
  kind        text not null check (kind in ('vergi', 'sicil', 'yetki', 'diger')),
  path        text not null,              -- storage: belgeler/<user_id>/...
  created_at  timestamptz not null default now()
);

create table if not exists public.contractor_projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.contractors (user_id) on delete cascade,
  name        text not null,
  year        integer check (year between 1950 and 2100),
  units       integer check (units >= 0),
  photo_path  text not null default ''
);

-- ---------------------------------------------------------------- arsa dosyası

create table if not exists public.parcels (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title       text not null,
  model       text not null check (model in ('satis', 'kat_karsiligi', 'kentsel_donusum')),
  city        text not null,
  district    text not null,
  hood        text not null default '',
  ada         text not null,
  parsel      text not null,
  area_m2     numeric(12,2) not null check (area_m2 > 0),
  zoning      text not null default '',   -- malik girer, uygulama doğrulamaz (TKGM verisi çekilmez)
  kaks        numeric(5,2) check (kaks >= 0),
  taks        numeric(4,2) check (taks >= 0 and taks <= 1),
  floors      text not null default '',
  expect      text not null default '',
  status      text not null default 'acik' check (status in ('taslak', 'acik', 'kapali')),
  holder_count integer not null default 0, -- tetikleyiciyle tutulur; müteahhit isimleri görmeden sayıyı görür
  created_at  timestamptz not null default now(),
  unique (owner_id, city, district, ada, parsel)
);

create table if not exists public.parcel_holders (
  id          uuid primary key default gen_random_uuid(),
  parcel_id   uuid not null references public.parcels (id) on delete cascade,
  name        text not null,
  pay         integer not null check (pay > 0),
  payda       integer not null check (payda > 0),
  user_id     uuid references public.profiles (id) on delete set null, -- ikinci aşama: hissedar daveti
  check (pay <= payda)
);

create or replace function public.count_holders() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid := coalesce(new.parcel_id, old.parcel_id);
begin
  update public.parcels set holder_count = (select count(*) from public.parcel_holders where parcel_id = pid) where id = pid;
  return null;
end $$;
drop trigger if exists parcel_holders_count on public.parcel_holders;
create trigger parcel_holders_count after insert or delete on public.parcel_holders
  for each row execute function public.count_holders();

create table if not exists public.parcel_docs (
  id          uuid primary key default gen_random_uuid(),
  parcel_id   uuid not null references public.parcels (id) on delete cascade,
  kind        text not null default 'diger' check (kind in ('imar', 'tapu', 'rapor', 'diger')),
  name        text not null,
  path        text not null,              -- storage: belgeler/<owner_id>/...
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- teklifler

create table if not exists public.offers (
  id              uuid primary key default gen_random_uuid(),
  parcel_id       uuid not null references public.parcels (id) on delete cascade,
  contractor_id   uuid not null default auth.uid() references public.contractors (user_id) on delete cascade,
  -- kat karşılığı / kentsel dönüşüm
  ratio           numeric(5,2) check (ratio > 0 and ratio < 100),
  total_units     integer check (total_units > 0),
  owner_units     integer check (owner_units > 0),
  unit_type       text not null default '',
  unit_net_m2     numeric(8,2) check (unit_net_m2 > 0),
  months          integer check (months between 1 and 120),
  guarantee_type  text not null default 'yok' check (guarantee_type in ('yok', 'banka', 'ipotek', 'daire_birakma')),
  guarantee_amount bigint not null default 0 check (guarantee_amount >= 0),
  rent_aid_monthly bigint not null default 0 check (rent_aid_monthly >= 0),
  cash            bigint not null default 0 check (cash >= 0),
  cash_dir        text not null default 'muteahhit_oder' check (cash_dir in ('muteahhit_oder', 'malik_oder')),
  -- satış
  price           bigint check (price > 0),
  payment         text not null default 'pesin' check (payment in ('pesin', 'taksit')),
  note            text not null default '',
  status          text not null default 'gonderildi' check (status in ('gonderildi', 'kabul', 'red', 'geri_cekildi')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (parcel_id, contractor_id),      -- bir müteahhit bir arsaya tek teklif; düzenleyerek günceller
  check (owner_units is null or total_units is null or owner_units <= total_units)
);

-- Arsa sahibi yalnızca durumu (kabul/red), müteahhit yalnızca kendi teklif alanlarını değiştirir.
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
drop trigger if exists offers_guard on public.offers;
create trigger offers_guard before update on public.offers
  for each row execute function public.guard_offer();

create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  offer_id    uuid not null references public.offers (id) on delete cascade,
  sender_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- yardımcılar

create or replace function public.owns_parcel(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.parcels where id = pid and owner_id = auth.uid())
$$;

create or replace function public.in_offer(oid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.offers o join public.parcels p on p.id = o.parcel_id
    where o.id = oid and (o.contractor_id = auth.uid() or p.owner_id = auth.uid()))
$$;

-- Telefonlar: arsa sahibi teklifi kabul edince iki taraf birbirinin numarasını görür.
create or replace function public.offer_contacts(oid uuid)
returns table (owner_name text, owner_phone text, contractor_name text, contractor_phone text)
language sql stable security definer set search_path = '' as $$
  select po.name, po.phone, pc.name, pc.phone
  from public.offers o
  join public.parcels p on p.id = o.parcel_id
  join public.profiles po on po.id = p.owner_id
  join public.profiles pc on pc.id = o.contractor_id
  where o.id = oid and o.status = 'kabul'
    and (o.contractor_id = auth.uid() or p.owner_id = auth.uid() or public.is_admin())
$$;

-- ---------------------------------------------------------------- erişim kuralları (RLS)

alter table public.profiles enable row level security;
alter table public.contractors enable row level security;
alter table public.contractor_docs enable row level security;
alter table public.contractor_projects enable row level security;
alter table public.parcels enable row level security;
alter table public.parcel_holders enable row level security;
alter table public.parcel_docs enable row level security;
alter table public.offers enable row level security;
alter table public.messages enable row level security;

drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (id = auth.uid() or public.is_admin());

-- Müteahhit firma bilgisi ve projeleri herkese açık (vitrin), belgeleri yalnız kendisi ve yönetici.
drop policy if exists contractors_read on public.contractors;
create policy contractors_read on public.contractors for select using (auth.uid() is not null);
drop policy if exists contractors_write on public.contractors;
create policy contractors_write on public.contractors for all
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
drop policy if exists cdocs_rw on public.contractor_docs;
create policy cdocs_rw on public.contractor_docs for all
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid());
drop policy if exists cprojects_read on public.contractor_projects;
create policy cprojects_read on public.contractor_projects for select using (auth.uid() is not null);
drop policy if exists cprojects_write on public.contractor_projects;
create policy cprojects_write on public.contractor_projects for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Arsa: sahibi her şeyi; müteahhit açık arsaları ve teklif verdiği arsaları görür.
drop policy if exists parcels_read on public.parcels;
create policy parcels_read on public.parcels for select using (
  owner_id = auth.uid() or public.is_admin()
  or (status = 'acik' and exists (select 1 from public.contractors c where c.user_id = auth.uid()))
  or exists (select 1 from public.offers o where o.parcel_id = parcels.id and o.contractor_id = auth.uid()));
drop policy if exists parcels_write on public.parcels;
create policy parcels_write on public.parcels for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Hissedar isimleri yalnızca arsa sahibine (müteahhit sadece holder_count'u görür).
drop policy if exists holders_rw on public.parcel_holders;
create policy holders_rw on public.parcel_holders for all
  using (public.owns_parcel(parcel_id) or public.is_admin()) with check (public.owns_parcel(parcel_id));

-- İmar ve tapu belgeleri: sahibi ve arsayı görebilen müteahhit okur.
drop policy if exists pdocs_read on public.parcel_docs;
create policy pdocs_read on public.parcel_docs for select using (
  public.owns_parcel(parcel_id) or public.is_admin()
  or exists (select 1 from public.parcels p where p.id = parcel_id and p.status = 'acik'
             and exists (select 1 from public.contractors c where c.user_id = auth.uid())));
drop policy if exists pdocs_write on public.parcel_docs;
create policy pdocs_write on public.parcel_docs for all
  using (public.owns_parcel(parcel_id)) with check (public.owns_parcel(parcel_id));

-- Teklif: müteahhit kendi teklifini, arsa sahibi kendi arsasına gelenleri görür.
drop policy if exists offers_read on public.offers;
create policy offers_read on public.offers for select using (
  contractor_id = auth.uid() or public.owns_parcel(parcel_id) or public.is_admin());
drop policy if exists offers_insert on public.offers;
create policy offers_insert on public.offers for insert with check (
  contractor_id = auth.uid()
  and exists (select 1 from public.parcels p where p.id = parcel_id and p.status = 'acik' and p.owner_id <> auth.uid()));
drop policy if exists offers_update on public.offers;
create policy offers_update on public.offers for update using (
  contractor_id = auth.uid() or public.owns_parcel(parcel_id) or public.is_admin());

drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select using (public.in_offer(offer_id) or public.is_admin());
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert with check (
  sender_id = auth.uid() and public.in_offer(offer_id)
  and exists (select 1 from public.offers o where o.id = offer_id and o.status in ('gonderildi', 'kabul')));

-- ---------------------------------------------------------------- belge deposu

insert into storage.buckets (id, name, public) values ('belgeler', 'belgeler', false)
  on conflict (id) do nothing;

-- Herkes yalnızca kendi klasörüne (belgeler/<kendi id>/...) yazar.
drop policy if exists belgeler_write on storage.objects;
create policy belgeler_write on storage.objects for insert to authenticated
  with check (bucket_id = 'belgeler' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists belgeler_delete on storage.objects;
create policy belgeler_delete on storage.objects for delete to authenticated
  using (bucket_id = 'belgeler' and (storage.foldername(name))[1] = auth.uid()::text);
-- Okuma: kendi dosyası, yönetici, ya da kayıtlı bir arsa belgesi olup arsayı görebilen kişi.
drop policy if exists belgeler_read on storage.objects;
create policy belgeler_read on storage.objects for select to authenticated using (
  bucket_id = 'belgeler' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_admin()
    or exists (select 1 from public.parcel_docs d where d.path = storage.objects.name)));

-- ---------------------------------------------------------------- hesap silme (App Store şartı)

create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

-- ---------------------------------------------------------------- fonksiyon izinleri
-- Tetikleyici fonksiyonları API'den çağrılamaz; yardımcılar yalnızca giriş yapmış kullanıcıya.
revoke execute on function public.count_holders() from public, anon, authenticated;
revoke execute on function public.guard_contractor_status() from public, anon, authenticated;
revoke execute on function public.guard_offer() from public, anon, authenticated;
revoke execute on function public.guard_profile_role() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.owns_parcel(uuid) from public, anon;
revoke execute on function public.in_offer(uuid) from public, anon;
revoke execute on function public.offer_contacts(uuid) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.owns_parcel(uuid) to authenticated;
grant execute on function public.in_offer(uuid) to authenticated;
grant execute on function public.offer_contacts(uuid) to authenticated;
