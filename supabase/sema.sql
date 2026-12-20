-- Tarla Ajanı: kurum paneli veritabanı (Supabase / Postgres)
-- Supabase > SQL Editor'e bu dosyanın tamamını yapıştırıp bir kez çalıştır. Tekrar çalıştırmak güvenlidir.
--
-- Kim neyi görür?
--  * Çiftçi (anonim oturum): sadece kendi satırı, kendi tarlaları, kendi bağlantıları.
--  * Kurum üyesi (e-posta ile giriş): sadece kendi kurumuna davet koduyla bağlanmış çiftçiler ve onların tarlaları.
--  * Çiftçi bir kuruma bağlanmadıkça verisi sunucuya hiç gönderilmez (site tarafı böyle çalışır).
--  * Çiftçi bağlantıyı kaldırınca ciftciler satırı silinir; tarlaları ve bağlantıları da birlikte silinir.

-- ---------- Tablolar ----------
create table if not exists public.kurumlar (
  id uuid primary key default gen_random_uuid(),
  ad text not null check (char_length(ad) between 2 and 80),
  tur text not null default 'kooperatif',
  davet_kodu text not null unique,
  olusturuldu timestamptz not null default now()
);

create table if not exists public.kurum_uyeleri (
  kurum_id uuid not null references public.kurumlar on delete cascade,
  kullanici_id uuid not null references auth.users on delete cascade,
  rol text not null default 'yonetici' check (rol in ('yonetici', 'muhendis')),
  primary key (kurum_id, kullanici_id)
);

create table if not exists public.ciftciler (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  ad text check (char_length(ad) <= 60),
  soyad text check (char_length(soyad) <= 60),
  telefon text check (char_length(telefon) <= 20),
  guncellendi timestamptz not null default now()
);

create table if not exists public.tarlalar (
  id uuid primary key,
  ciftci_id uuid not null default auth.uid() references public.ciftciler on delete cascade,
  ad text check (char_length(ad) <= 60),
  il text, ilce text, mahalle text,
  noktalar jsonb not null,           -- sınır: [[boylam, enlem], ...]
  merkez jsonb not null,             -- [enlem, boylam]
  alan_m2 numeric,
  profil jsonb,                      -- ürün, dönem, sulama, ekipman (urunler.js biçimi)
  guncellendi timestamptz not null default now()
);
create index if not exists tarlalar_ciftci on public.tarlalar (ciftci_id);

create table if not exists public.baglantilar (
  ciftci_id uuid not null references public.ciftciler on delete cascade,
  kurum_id uuid not null references public.kurumlar on delete cascade,
  riza_tarihi timestamptz not null default now(),
  primary key (ciftci_id, kurum_id)
);
create index if not exists baglantilar_kurum on public.baglantilar (kurum_id);

-- ---------- Yardımcı: oturumdaki kullanıcının kurumları ----------
-- security definer: politikalar içinde kurum_uyeleri'ne bakarken sonsuz döngüye girmesin
create or replace function public.benim_kurumlarim() returns setof uuid
language sql stable security definer set search_path = public as $$
  select kurum_id from kurum_uyeleri where kullanici_id = auth.uid()
$$;

-- ---------- Satır bazlı yetki (RLS) ----------
alter table public.kurumlar enable row level security;
alter table public.kurum_uyeleri enable row level security;
alter table public.ciftciler enable row level security;
alter table public.tarlalar enable row level security;
alter table public.baglantilar enable row level security;

drop policy if exists kurum_gor on public.kurumlar;
create policy kurum_gor on public.kurumlar for select to authenticated using (
  id in (select public.benim_kurumlarim())
  or id in (select kurum_id from public.baglantilar where ciftci_id = auth.uid())
);

drop policy if exists uye_gor on public.kurum_uyeleri;
create policy uye_gor on public.kurum_uyeleri for select to authenticated
  using (kurum_id in (select public.benim_kurumlarim()));

drop policy if exists ciftci_kendi on public.ciftciler;
create policy ciftci_kendi on public.ciftciler for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists ciftci_kurum_gor on public.ciftciler;
create policy ciftci_kurum_gor on public.ciftciler for select to authenticated using (
  exists (select 1 from public.baglantilar b where b.ciftci_id = ciftciler.id and b.kurum_id in (select public.benim_kurumlarim()))
);

drop policy if exists tarla_kendi on public.tarlalar;
create policy tarla_kendi on public.tarlalar for all to authenticated
  using (ciftci_id = auth.uid()) with check (ciftci_id = auth.uid());
drop policy if exists tarla_kurum_gor on public.tarlalar;
create policy tarla_kurum_gor on public.tarlalar for select to authenticated using (
  exists (select 1 from public.baglantilar b where b.ciftci_id = tarlalar.ciftci_id and b.kurum_id in (select public.benim_kurumlarim()))
);

drop policy if exists baglanti_gor on public.baglantilar;
create policy baglanti_gor on public.baglantilar for select to authenticated
  using (ciftci_id = auth.uid() or kurum_id in (select public.benim_kurumlarim()));
drop policy if exists baglanti_kaldir on public.baglantilar;
create policy baglanti_kaldir on public.baglantilar for delete to authenticated
  using (ciftci_id = auth.uid());
-- Bağlantı eklemek sadece kuruma_katil() ile (davet kodu doğrulanarak) olur.

-- ---------- İşlemler ----------
-- Kurum oluştur: e-postayla giriş yapmış ve henüz kurumu olmayan kullanıcı için
create or replace function public.kurum_olustur(p_ad text, p_tur text)
returns public.kurumlar language plpgsql security definer set search_path = public as $$
declare k kurumlar; kod text;
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Kurum oluşturmak için e-posta ile giriş yapmalısın';
  end if;
  if exists (select 1 from kurum_uyeleri where kullanici_id = auth.uid()) then
    raise exception 'Bu hesap zaten bir kuruma bağlı';
  end if;
  if p_tur not in ('kooperatif', 'oda', 'firma', 'mudurluk', 'danisman') then
    raise exception 'Geçersiz kurum türü';
  end if;
  loop
    -- gen_random_uuid() Postgres'in kendi fonksiyonu (pgcrypto'ya gerek yok; Supabase onu 'extensions' şemasında tutar)
    kod := 'TA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from kurumlar where davet_kodu = kod);
  end loop;
  insert into kurumlar (ad, tur, davet_kodu) values (trim(p_ad), p_tur, kod) returning * into k;
  insert into kurum_uyeleri (kurum_id, kullanici_id, rol) values (k.id, auth.uid(), 'yonetici');
  return k;
end $$;

-- Çiftçi davet koduyla kuruma bağlanır (açık rıza sitede alınır, tarihi burada tutulur)
create or replace function public.kuruma_katil(p_kod text)
returns json language plpgsql security definer set search_path = public as $$
declare k kurumlar;
begin
  if auth.uid() is null then raise exception 'Oturum yok'; end if;
  select * into k from kurumlar where davet_kodu = upper(trim(p_kod));
  if not found then raise exception 'Davet kodu bulunamadı'; end if;
  insert into ciftciler (id) values (auth.uid()) on conflict do nothing;
  insert into baglantilar (ciftci_id, kurum_id) values (auth.uid(), k.id) on conflict do nothing;
  return json_build_object('id', k.id, 'ad', k.ad, 'tur', k.tur);
end $$;

-- Rıza ekranında "şu kurum şunları görecek" diyebilmek için: koddan sadece kurumun adı ve türü
create or replace function public.kurum_adi(p_kod text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ad', ad, 'tur', tur) from kurumlar where davet_kodu = upper(trim(p_kod))
$$;

revoke all on function public.kurum_adi(text) from public, anon;
grant execute on function public.kurum_adi(text) to authenticated;
revoke all on function public.kurum_olustur(text, text) from public, anon;
revoke all on function public.kuruma_katil(text) from public, anon;
revoke all on function public.benim_kurumlarim() from public, anon;
grant execute on function public.kurum_olustur(text, text) to authenticated;
grant execute on function public.kuruma_katil(text) to authenticated;
grant execute on function public.benim_kurumlarim() to authenticated;
