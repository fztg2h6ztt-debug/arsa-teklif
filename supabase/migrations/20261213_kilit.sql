-- ArsaTeklif ücretli kilit. HENÜZ CANLI VERİTABANINA UYGULANMADI (Salih'in onayını bekliyor).
-- Kural: müteahhit bir arsanın kilidini (uygulama içi satın alma ile) açmadan o arsanın ada, parsel,
-- mahalle ve belgelerini göremez, teklif veremez. Kilitsiz vitrinde yalnızca il, ilçe, m², imar ve
-- benzeri genel bilgiler görünür (open_parcels). Telefonlar eskisi gibi, arsa sahibi "Görüşmeye geç"
-- deyince açılır. Gizlilik tarayıcıda değil, burada (RLS ve fonksiyonlarda) uygulanır.
-- Satın almayı yalnızca sunucu (iap-dogrula fonksiyonu, service role) yazar; Apple'ın imzası orada doğrulanır.
-- Ek kurallar (Salih, 13 Aralık): kilit 1000 TL; yetki belgesi numarası girilmeden kilit açılmaz;
-- belgesi yönetici tarafından onaylanan müteahhide onay gününden itibaren 15 gün ücretsiz kilit (en çok 10 arsa).
-- Arsalara kullanım türü (konut, ticari, ticari + konut) eklendi, vitrinde filtrelenir.
-- Birden fazla kez çalıştırılabilir.

-- ---------------------------------------------------------------- satın alınan kilit hakları

create table if not exists public.iap_purchases (
  transaction_id          text primary key,            -- Apple transactionId (ya da yönetici hediyesi için 'hediye-...')
  original_transaction_id text not null default '',
  user_id                 uuid not null references public.profiles (id) on delete cascade,
  product_id              text not null,
  environment             text not null default 'Production'
                          check (environment in ('Production', 'Sandbox', 'Xcode', 'LocalTesting', 'hediye', 'deneme')),
  purchased_at            timestamptz not null default now(),
  parcel_id               uuid references public.parcels (id) on delete set null, -- boşsa hak kullanılmamış
  used_at                 timestamptz,
  revoked_at              timestamptz,                 -- Apple iade ederse dolar, kilit kapanır
  created_at              timestamptz not null default now()
);
-- Arsa silinirse parcel_id boşalır, yani müteahhidin hakkı geri gelir.
create unique index if not exists iap_purchases_one_unlock
  on public.iap_purchases (user_id, parcel_id) where parcel_id is not null and revoked_at is null;
create index if not exists iap_purchases_user on public.iap_purchases (user_id);

alter table public.iap_purchases enable row level security;
drop policy if exists iap_read on public.iap_purchases;
create policy iap_read on public.iap_purchases for select using (user_id = auth.uid() or public.is_admin());
-- Yazma politikası bilerek yok: satırları yalnızca service role ve aşağıdaki fonksiyonlar yazar.

-- Eski kurulumda kısıt 'deneme'siz olabilir: yenile
alter table public.iap_purchases drop constraint if exists iap_purchases_environment_check;
alter table public.iap_purchases add constraint iap_purchases_environment_check
  check (environment in ('Production', 'Sandbox', 'Xcode', 'LocalTesting', 'hediye', 'deneme'));

-- ---------------------------------------------------------------- yetki belgesi ve ücretsiz deneme

alter table public.contractors add column if not exists yetki_no text not null default '';
alter table public.contractors add column if not exists yetki_grup text not null default '';
alter table public.contractors drop constraint if exists contractors_yetki_check;
alter table public.contractors add constraint contractors_yetki_check check (
  (yetki_no = '' or yetki_no ~ '^[0-9A-Z/.-]{3,30}$')
  and yetki_grup in ('', 'A', 'B', 'B1', 'C', 'C1', 'D', 'D1', 'E', 'E1', 'F', 'F1', 'G', 'G1', 'H', 'Geçici'));
-- Bir belge numarası tek hesapta kullanılır (deneme hakkı da belgeye bağlı).
create unique index if not exists contractors_yetki_no_uniq on public.contractors (yetki_no) where yetki_no <> '';

-- Deneme süresi belge numarasına bağlıdır; hesap silinip yeniden açılsa da yeniden başlamaz.
create table if not exists public.trial_claims (
  yetki_no   text primary key,
  started_at timestamptz not null default now(),
  free_used  integer not null default 0
);
alter table public.trial_claims enable row level security;
-- Politika yok: yalnızca aşağıdaki fonksiyonlar okur ve yazar.

-- Deneme koşulları tek yerde: gün ve en çok kaç arsa.
create or replace function public.trial_terms(out days integer, out max_unlocks integer)
language sql immutable as $$ select 15, 10 $$;

create or replace function public.guard_contractor_yetki() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.yetki_no := upper(btrim(coalesce(new.yetki_no, '')));
  -- Onaylı müteahhit belge numarasını ya da grubunu değiştirirse yeniden incelemeye düşer.
  if tg_op = 'UPDATE' and not public.is_admin() and old.status = 'onayli'
     and (new.yetki_no is distinct from old.yetki_no or new.yetki_grup is distinct from old.yetki_grup) then
    new.status := 'incelemede';
  end if;
  if new.status = 'onayli' and (tg_op = 'INSERT' or old.status is distinct from 'onayli') then
    if new.yetki_no = '' then raise exception 'Yetki belgesi numarası girilmeden onaylanamaz'; end if;
    new.verified_at := now();
    new.verified_by := auth.uid();
    insert into public.trial_claims (yetki_no) values (new.yetki_no) on conflict (yetki_no) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists contractors_yetki_guard on public.contractors;
create trigger contractors_yetki_guard before insert or update on public.contractors
  for each row execute function public.guard_contractor_yetki();

-- ---------------------------------------------------------------- arsanın kullanım türü

alter table public.parcels add column if not exists use_type text not null default 'konut';
alter table public.parcels drop constraint if exists parcels_use_type_check;
alter table public.parcels add constraint parcels_use_type_check check (use_type in ('konut', 'ticari', 'karma'));

-- ---------------------------------------------------------------- yardımcılar

create or replace function public.has_unlock(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.iap_purchases
                 where user_id = auth.uid() and parcel_id = pid and revoked_at is null)
$$;

create or replace function public.my_credits() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.iap_purchases
  where user_id = auth.uid() and parcel_id is null and revoked_at is null and environment <> 'deneme'
$$;

-- Müteahhidin deneme durumu: belge girildi mi, onaylandı mı, deneme ne zaman bitiyor, kaç ücretsiz kilit kaldı.
create or replace function public.my_trial()
returns table (has_yetki boolean, approved boolean, started_at timestamptz, ends_at timestamptz, free_left integer)
language sql stable security definer set search_path = '' as $$
  select c.yetki_no <> '', c.status = 'onayli', tc.started_at,
         tc.started_at + make_interval(days => (public.trial_terms()).days),
         case when tc.yetki_no is null or c.status <> 'onayli'
                or now() >= tc.started_at + make_interval(days => (public.trial_terms()).days) then 0
              else greatest(0, (public.trial_terms()).max_unlocks - tc.free_used) end
  from public.contractors c
  left join public.trial_claims tc on tc.yetki_no = c.yetki_no and c.yetki_no <> ''
  where c.user_id = auth.uid()
$$;

-- Bir arsanın kilidini açar: önce ücretsiz deneme hakkı, yoksa satın alınmış bir hak. Zaten açıksa hak harcamaz.
create or replace function public.unlock_parcel(pid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare t text; c record; tc record; terms record;
begin
  select * into c from public.contractors where user_id = auth.uid();
  if not found then raise exception 'Önce firma bilgilerinizi kaydedin'; end if;
  if c.yetki_no = '' then raise exception 'Önce yetki belgesi numaranızı girin'; end if;
  if public.has_unlock(pid) then return true; end if;
  if not exists (select 1 from public.parcels where id = pid and status = 'acik' and owner_id <> auth.uid()) then
    raise exception 'Bu arsa teklife açık değil';
  end if;
  if c.status = 'onayli' then
    select * into terms from public.trial_terms();
    select * into tc from public.trial_claims where yetki_no = c.yetki_no for update;
    if found and now() < tc.started_at + make_interval(days => terms.days) and tc.free_used < terms.max_unlocks then
      insert into public.iap_purchases (transaction_id, user_id, product_id, environment, parcel_id, used_at)
      values ('deneme-' || gen_random_uuid(), auth.uid(), 'deneme', 'deneme', pid, now());
      update public.trial_claims set free_used = free_used + 1 where yetki_no = c.yetki_no;
      return true;
    end if;
  end if;
  select transaction_id into t from public.iap_purchases
   where user_id = auth.uid() and parcel_id is null and revoked_at is null and environment <> 'deneme'
   order by purchased_at limit 1 for update skip locked;
  if t is null then raise exception 'Kilit hakkınız yok'; end if;
  update public.iap_purchases set parcel_id = pid, used_at = now() where transaction_id = t;
  return true;
end $$;

-- Müteahhit vitrini: kilitsiz arsaların yalnızca genel bilgileri. Ada, parsel, mahalle ve sahip yok.
drop function if exists public.open_parcels();
create or replace function public.open_parcels()
returns table (id uuid, title text, model text, use_type text, city text, district text, area_m2 numeric, zoning text,
               kaks numeric, taks numeric, floors text, expect text, holder_count integer, doc_count integer,
               created_at timestamptz, unlocked boolean, offered boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.title, p.model, p.use_type, p.city, p.district, p.area_m2, p.zoning, p.kaks, p.taks, p.floors, p.expect,
         p.holder_count, (select count(*)::int from public.parcel_docs d where d.parcel_id = p.id),
         p.created_at, public.has_unlock(p.id),
         exists (select 1 from public.offers o where o.parcel_id = p.id and o.contractor_id = auth.uid())
  from public.parcels p
  where p.status = 'acik' and p.owner_id <> auth.uid()
    and (exists (select 1 from public.contractors c where c.user_id = auth.uid()) or public.is_admin())
  order by p.created_at desc
$$;

-- Yönetici hediye kilit hakkı verir (ör. kampanya ya da App Store inceleme hesabı).
create or replace function public.grant_unlock_credit(target uuid, how_many integer default 1) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Yalnızca yönetici hak verebilir'; end if;
  if how_many not between 1 and 50 then raise exception 'Hak sayısı 1 ile 50 arasında olmalı'; end if;
  insert into public.iap_purchases (transaction_id, user_id, product_id, environment)
  select 'hediye-' || gen_random_uuid(), target, 'hediye', 'hediye' from generate_series(1, how_many);
  return how_many;
end $$;

-- ---------------------------------------------------------------- erişim kuralları (değişenler)

-- Arsa satırı (ada, parsel, mahalle dahil): sahibi, yönetici, kilidi açan ya da teklif vermiş müteahhit.
drop policy if exists parcels_read on public.parcels;
create policy parcels_read on public.parcels for select using (
  owner_id = auth.uid() or public.is_admin() or public.has_unlock(id)
  or exists (select 1 from public.offers o where o.parcel_id = parcels.id and o.contractor_id = auth.uid()));

-- Tapu ve imar belgeleri ada/parsel gösterir: yalnızca kilidi açılmışsa.
drop policy if exists pdocs_read on public.parcel_docs;
create policy pdocs_read on public.parcel_docs for select using (
  public.owns_parcel(parcel_id) or public.is_admin() or public.has_unlock(parcel_id)
  or exists (select 1 from public.offers o where o.parcel_id = parcel_docs.parcel_id and o.contractor_id = auth.uid()));

-- Teklif vermek için kilit şart.
drop policy if exists offers_insert on public.offers;
create policy offers_insert on public.offers for insert with check (
  contractor_id = auth.uid() and public.has_unlock(parcel_id)
  and exists (select 1 from public.parcels p where p.id = parcel_id and p.status = 'acik' and p.owner_id <> auth.uid()));

-- ---------------------------------------------------------------- fonksiyon izinleri

revoke execute on function public.has_unlock(uuid) from public, anon;
revoke execute on function public.my_credits() from public, anon;
revoke execute on function public.unlock_parcel(uuid) from public, anon;
revoke execute on function public.open_parcels() from public, anon;
revoke execute on function public.grant_unlock_credit(uuid, integer) from public, anon;
revoke execute on function public.my_trial() from public, anon;
revoke execute on function public.guard_contractor_yetki() from public, anon, authenticated;
grant execute on function public.has_unlock(uuid) to authenticated;
grant execute on function public.my_credits() to authenticated;
grant execute on function public.unlock_parcel(uuid) to authenticated;
grant execute on function public.open_parcels() to authenticated;
grant execute on function public.grant_unlock_credit(uuid, integer) to authenticated;
grant execute on function public.my_trial() to authenticated;
