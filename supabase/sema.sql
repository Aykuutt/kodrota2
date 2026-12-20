-- Tarla Ajanı: kurum paneli veritabanı (Supabase / Postgres)
-- Supabase > SQL Editor'e bu dosyanın tamamını yapıştırıp çalıştır. Tekrar çalıştırmak güvenlidir:
-- dosya güncellenince yine tamamını çalıştır, eksik sütun ve fonksiyonlar eklenir, veri silinmez.
--
-- Kim neyi görür?
--  * Çiftçi (anonim oturum): sadece kendi satırı, kendi tarlaları, kendi bağlantıları.
--  * Kurum üyesi (e-posta ile giriş, yönetici ya da mühendis): sadece kendi kurumuna davet koduyla bağlanmış
--    çiftçiler, onların tarlaları, tarla defteri ve uyarı geçmişi.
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

-- Sonradan eklenen sütunlar (eski kurulumlar için de)
alter table public.kurumlar add column if not exists ekip_kodu text unique;           -- mühendis davet kodu
alter table public.kurum_uyeleri add column if not exists eposta text;
alter table public.ciftciler add column if not exists defter jsonb;                   -- tarla defteri (son 100)
alter table public.ciftciler add column if not exists uyari_gecmisi jsonb;            -- günlük risk geçmişi (son 120)
alter table public.ciftciler add column if not exists telegram_token text unique;     -- Telegram'ı bağlamak için tek kullanımlık değil, cihaza özel
alter table public.ciftciler add column if not exists telegram_chat bigint;           -- bot sohbet numarası
alter table public.tarlalar add column if not exists ada text check (char_length(ada) <= 10);       -- tapudaki ada no (çiftçi yazdıysa)
alter table public.tarlalar add column if not exists parsel text check (char_length(parsel) <= 10); -- tapudaki parsel no
alter table public.tarlalar add column if not exists uydu jsonb;                      -- NDVI özeti, eğilim, arazi (çiftçinin son analizi)
alter table public.baglantilar add column if not exists muhendis_id uuid references auth.users on delete set null;

-- Kurumun gönderdiği toplu uyarılar (rapor için)
create table if not exists public.bildirimler (
  id uuid primary key default gen_random_uuid(),
  kurum_id uuid not null references public.kurumlar on delete cascade,
  gonderen uuid references auth.users on delete set null,
  tarih timestamptz not null default now(),
  not_metni text check (char_length(not_metni) <= 500),
  tarlalar uuid[] not null default '{}',
  hedef int not null default 0,     -- seçilen tarla sayısı
  ulasan int not null default 0     -- Telegram'dan iletilen çiftçi sayısı
);
create index if not exists bildirimler_kurum on public.bildirimler (kurum_id, tarih desc);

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
alter table public.bildirimler enable row level security;

drop policy if exists kurum_gor on public.kurumlar;
create policy kurum_gor on public.kurumlar for select to authenticated using (
  id in (select public.benim_kurumlarim())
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
-- Bağlantı eklemek sadece kuruma_katil() ile (davet kodu doğrulanarak), mühendis atamak muhendis_ata() ile olur.

drop policy if exists bildirim_gor on public.bildirimler;
create policy bildirim_gor on public.bildirimler for select to authenticated
  using (kurum_id in (select public.benim_kurumlarim()));

-- ---------- İşlemler ----------
-- Benzersiz kısa kod: TA-3F9A1C (çiftçi), EK-7B20DE (ekip)
-- gen_random_uuid() Postgres'in kendi fonksiyonu (pgcrypto'ya gerek yok; Supabase onu 'extensions' şemasında tutar)
create or replace function public.yeni_kod(onek text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare kod text;
begin
  loop
    kod := onek || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from kurumlar where davet_kodu = kod or ekip_kodu = kod);
  end loop;
  return kod;
end $$;

-- Eski kurumlara ekip kodu ver
update public.kurumlar set ekip_kodu = public.yeni_kod('EK-') where ekip_kodu is null;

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
  kod := public.yeni_kod('TA-');
  insert into kurumlar (ad, tur, davet_kodu, ekip_kodu) values (trim(p_ad), p_tur, kod, public.yeni_kod('EK-')) returning * into k;
  insert into kurum_uyeleri (kurum_id, kullanici_id, rol, eposta) values (k.id, auth.uid(), 'yonetici', auth.jwt() ->> 'email');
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

-- Mühendis, kurumun ekip koduyla ekibe katılır
create or replace function public.ekibe_katil(p_kod text)
returns json language plpgsql security definer set search_path = public as $$
declare k kurumlar;
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Ekibe katılmak için e-posta ile giriş yapmalısın';
  end if;
  if exists (select 1 from kurum_uyeleri where kullanici_id = auth.uid()) then
    raise exception 'Bu hesap zaten bir kuruma bağlı';
  end if;
  select * into k from kurumlar where ekip_kodu = upper(trim(p_kod));
  if not found then raise exception 'Ekip kodu bulunamadı'; end if;
  insert into kurum_uyeleri (kurum_id, kullanici_id, rol, eposta) values (k.id, auth.uid(), 'muhendis', auth.jwt() ->> 'email');
  return json_build_object('id', k.id, 'ad', k.ad);
end $$;

-- Yönetici bir çiftçiyi ekipten bir mühendise atar (p_muhendis null: atamayı kaldır)
create or replace function public.muhendis_ata(p_ciftci uuid, p_muhendis uuid)
returns void language plpgsql security definer set search_path = public as $$
declare kid uuid;
begin
  select kurum_id into kid from kurum_uyeleri where kullanici_id = auth.uid() and rol = 'yonetici';
  if kid is null then raise exception 'Sadece kurum yöneticisi atama yapabilir'; end if;
  if p_muhendis is not null and not exists (select 1 from kurum_uyeleri where kurum_id = kid and kullanici_id = p_muhendis) then
    raise exception 'Bu kişi kurumun ekibinde değil';
  end if;
  update baglantilar set muhendis_id = p_muhendis where kurum_id = kid and ciftci_id = p_ciftci;
end $$;

-- Gönderilen toplu uyarıyı kaydet (api/bildirim.mjs, gönderen kurum üyesinin oturumuyla çağırır)
create or replace function public.bildirim_kaydet(p_not text, p_tarlalar uuid[], p_ulasan int)
returns uuid language plpgsql security definer set search_path = public as $$
declare kid uuid; yeni uuid;
begin
  select kurum_id into kid from kurum_uyeleri where kullanici_id = auth.uid() limit 1;
  if kid is null then raise exception 'Kurum üyesi değilsin'; end if;
  insert into bildirimler (kurum_id, gonderen, not_metni, tarlalar, hedef, ulasan)
  values (kid, auth.uid(), left(p_not, 500), p_tarlalar, coalesce(array_length(p_tarlalar, 1), 0), p_ulasan)
  returning id into yeni;
  return yeni;
end $$;

-- Telegram köprüsü çağırır: çiftçi botu sitedeki bağlantıyla açınca sohbet numarası kaydına yazılır.
-- Token cihaza özel ve tahmin edilemez (12 karakter); sadece o çiftçinin satırını değiştirir.
create or replace function public.telegram_bagla(p_token text, p_chat bigint)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_token !~ '^[a-z0-9]{12}$' then return false; end if;
  update ciftciler set telegram_chat = p_chat where telegram_token = p_token;
  return found;
end $$;

-- Mühendis/yönetici listesi için e-postalar (eski üyelerde boş kalmış olabilir)
update public.kurum_uyeleri u set eposta = a.email from auth.users a where u.kullanici_id = a.id and u.eposta is null;

revoke all on function public.yeni_kod(text) from public, anon, authenticated;
revoke all on function public.ekibe_katil(text) from public, anon;
revoke all on function public.muhendis_ata(uuid, uuid) from public, anon;
revoke all on function public.bildirim_kaydet(text, uuid[], int) from public, anon;
revoke all on function public.telegram_bagla(text, bigint) from public;
grant execute on function public.ekibe_katil(text) to authenticated;
grant execute on function public.muhendis_ata(uuid, uuid) to authenticated;
grant execute on function public.bildirim_kaydet(text, uuid[], int) to authenticated;
grant execute on function public.telegram_bagla(text, bigint) to anon, authenticated;
revoke all on function public.kurum_adi(text) from public, anon;
grant execute on function public.kurum_adi(text) to authenticated;
revoke all on function public.kurum_olustur(text, text) from public, anon;
revoke all on function public.kuruma_katil(text) from public, anon;
revoke all on function public.benim_kurumlarim() from public, anon;
grant execute on function public.kurum_olustur(text, text) to authenticated;
grant execute on function public.kuruma_katil(text) to authenticated;
grant execute on function public.benim_kurumlarim() to authenticated;
