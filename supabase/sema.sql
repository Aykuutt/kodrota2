-- Tarla Ajanı: kurum paneli veritabanı (Supabase / Postgres)
-- Supabase > SQL Editor'e bu dosyanın tamamını yapıştırıp çalıştır. Tekrar çalıştırmak güvenlidir:
-- dosya güncellenince yine tamamını çalıştır, eksik sütun ve fonksiyonlar eklenir, veri silinmez
-- (tek istisna: artık kullanılmayan eski telegram_token sütunu kaldırılır).
--
-- Kim neyi görür?
--  * Çiftçi (anonim oturum): sadece kendi satırı, kendi tarlaları, kendi bağlantıları.
--  * Kurum üyesi (e-posta ile giriş, yönetici ya da mühendis): sadece kendi kurumuna davet koduyla bağlanmış
--    çiftçiler, onların tarlaları, tarla defteri ve uyarı geçmişi. Telegram bağlama anahtarını göremez.
--  * Çiftçi bir kuruma bağlanmadıkça verisi sunucuya gönderilmez. Tek istisna: botta açık onayla "uyarıları aç"
--    derse don_aboneleri'ne yazılır, "uyarıları kapat" deyince silinir.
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
alter table public.ciftciler drop column if exists telegram_token;                    -- eski bağlama anahtarı: kurum okuyabiliyordu. Bağlı sohbetler (telegram_chat) kalır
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

-- Telegram bağlama anahtarı: çiftçi sitede "Telegram'a bağla"ya basınca üretilir, 15 dakika geçerlidir, bir kez kullanılır.
-- Tablo tarayıcıya tamamen kapalıdır. Çiftçi kendi anahtarını sadece telegram_anahtari_al() cevabında görür;
-- burada anahtarın kendisi değil özeti (sha256) durur.
create table if not exists public.telegram_anahtarlari (
  ciftci_id uuid primary key references public.ciftciler on delete cascade, -- çiftçi başına tek anahtar: yenisi öncekini geçersiz yapar
  ozet text not null unique,
  bitis timestamptz not null,
  kullanildi timestamptz
);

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
alter table public.telegram_anahtarlari enable row level security;
revoke all on public.telegram_anahtarlari from anon, authenticated;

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

-- ---------- Sütun izinleri ----------
-- RLS satırı korur, sütunu korumaz. Çiftçi kendi satırında sadece sitenin yazdığı sütunları (bulut.js esitleHemen)
-- ekleyip değiştirebilir. telegram_chat yalnızca telegram_bagla ile değişir; don_* sütunlarını sunucu yazar.
-- Siteye yeni sütun eklenirse buraya da yazılmalı, yoksa eşitleme "permission denied" verir.
revoke insert, update on public.ciftciler from anon, authenticated;
grant insert (id, ad, soyad, telefon, guncellendi, defter, uyari_gecmisi),
      update (id, ad, soyad, telefon, guncellendi, defter, uyari_gecmisi) on public.ciftciler to authenticated;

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

-- Site, "Telegram'a bağla"ya her basışta çağırır: oturumdaki çiftçiye yeni anahtar. null: çiftçinin sunucuda kaydı yok.
create or replace function public.telegram_anahtari_al() returns text
language plpgsql volatile security definer set search_path = public as $$
declare k text := replace(gen_random_uuid()::text, '-', '');
begin
  insert into telegram_anahtarlari (ciftci_id, ozet, bitis)
  select id, encode(sha256(convert_to(k, 'UTF8')), 'hex'), now() + interval '15 minutes' from ciftciler where id = auth.uid()
  on conflict (ciftci_id) do update set ozet = excluded.ozet, bitis = excluded.bitis, kullanildi = null;
  if not found then return null; end if;
  return k;
end $$;

-- Bot (api/telegram.mjs, gizli anahtarla) çağırır: çiftçi botu sitedeki bağlantıyla açınca sohbet numarası kaydına yazılır.
-- Tarayıcıya kapalıdır: açık olsaydı çiftçi kendi anahtarıyla başkasının sohbet numarasını kaydına bağlayabilirdi.
create or replace function public.telegram_bagla(p_token text, p_chat bigint)
returns boolean language plpgsql security definer set search_path = public as $$
declare kisi uuid; gecerli boolean;
begin
  select ciftci_id, kullanildi is null and bitis > now() into kisi, gecerli from telegram_anahtarlari
  where ozet = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  if gecerli then
    update telegram_anahtarlari set kullanildi = now() where ciftci_id = kisi;
    update ciftciler set telegram_chat = p_chat where id = kisi;
    return true;
  end if;
  -- Aynı bağlantıya ikinci kez dokunan çiftçi: bu sohbet zaten bağlı, hiçbir şey değişmez
  return exists (select 1 from ciftciler where id = kisi and telegram_chat = p_chat);
end $$;

-- Mühendis/yönetici listesi için e-postalar (eski üyelerde boş kalmış olabilir)
update public.kurum_uyeleri u set eposta = a.email from auth.users a where u.kullanici_id = a.id and u.eposta is null;

revoke all on function public.yeni_kod(text) from public, anon, authenticated;
revoke all on function public.ekibe_katil(text) from public, anon;
revoke all on function public.muhendis_ata(uuid, uuid) from public, anon;
revoke all on function public.bildirim_kaydet(text, uuid[], int) from public, anon;
revoke all on function public.telegram_bagla(text, bigint) from public, anon, authenticated;
revoke all on function public.telegram_anahtari_al() from public, anon;
grant execute on function public.telegram_anahtari_al() to authenticated;
grant execute on function public.ekibe_katil(text) to authenticated;
grant execute on function public.muhendis_ata(uuid, uuid) to authenticated;
grant execute on function public.bildirim_kaydet(text, uuid[], int) to authenticated;
grant execute on function public.telegram_bagla(text, bigint) to service_role;
revoke all on function public.kurum_adi(text) from public, anon;
grant execute on function public.kurum_adi(text) to authenticated;
revoke all on function public.kurum_olustur(text, text) from public, anon;
revoke all on function public.kuruma_katil(text) from public, anon;
revoke all on function public.benim_kurumlarim() from public, anon;
grant execute on function public.kurum_olustur(text, text) to authenticated;
grant execute on function public.kuruma_katil(text) to authenticated;
grant execute on function public.benim_kurumlarim() to authenticated;

-- ============================================================================
-- Otomatik don uyarısı (api/don-uyarisi.mjs, her akşam)
-- Bu bölümdeki don_* tablo ve fonksiyonlarına tarayıcı (anon / authenticated) hiç erişemez; sadece sunucudaki
-- gizli anahtar (service_role yetkisi) kullanır. Yukarıdaki RLS kuralları aynen geçerlidir.
-- ============================================================================
alter table public.ciftciler add column if not exists don_uyarisi boolean not null default true; -- "uyarıları kapat" deyince false
alter table public.ciftciler add column if not exists don_ilk_bilgi timestamptz;                 -- "bu uyarı otomatik" açıklaması ne zaman gitti

-- Kuruma bağlı olmayan, botta açık onay veren çiftçi. "Uyarıları kapat" satırı siler.
create table if not exists public.don_aboneleri (
  chat bigint primary key,
  kod text not null check (char_length(kod) <= 40),  -- konum + ürün/dönem/ekipman/sulama (telegramKodu.js)
  riza_tarihi timestamptz not null default now(),
  guncellendi timestamptz not null default now()     -- tarla kodunun son değiştiği an
);
alter table public.don_aboneleri add column if not exists yer text check (char_length(yer) <= 80); -- "Burdur Merkez" ya da koordinat

-- Tarla + gece başına tek kayıt: aynı uyarı ikinci kez gitmesin, gönderim ve hata kayıtlı kalsın
create table if not exists public.don_uyarilari (
  id uuid primary key default gen_random_uuid(),
  anahtar text not null,                                                      -- sohbet + konum
  gece date not null,                                                         -- gecenin bittiği sabahın tarihi
  mod text not null check (mod in ('test', 'canli')),
  tarla_id uuid references public.tarlalar on delete cascade,                 -- kuruma bağlı çiftçinin tarlası
  abone_chat bigint references public.don_aboneleri on delete cascade,        -- ya da bottan açılan kayıt
  durum text not null default 'isleniyor'
    check (durum in ('isleniyor', 'gonderiliyor', 'gonderildi', 'belirsiz', 'hata', 'risk_yok', 'degerlendirilemedi')),
  belirsiz boolean not null default false,  -- önceki denemenin gidip gitmediği bilinmiyor
  deneme int not null default 0,            -- Telegram'a kaç kez gönderilmeye çalışıldı
  seviye text, hava_c numeric, bitki_c numeric, en_soguk text, guven text,
  mesaj_no bigint,
  hata text,
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now(),
  unique (anahtar, gece, mod),
  check (num_nonnulls(tarla_id, abone_chat) = 1)
);
create index if not exists don_uyarilari_tarla on public.don_uyarilari (tarla_id);
create index if not exists don_uyarilari_abone on public.don_uyarilari (abone_chat);
create index if not exists don_uyarilari_gece on public.don_uyarilari (gece);

-- Ertesi sabah sorulan "Dün gece don vurdu mu?" (api/sabah-sorusu.mjs). Cevap o gecenin uyarı kaydında durur.
alter table public.don_uyarilari add column if not exists baslik text;               -- uyarıdaki tarla satırı: ad, ürün, dönem, yer
alter table public.don_uyarilari add column if not exists sabah_durum text
  check (sabah_durum in ('gonderiliyor', 'gonderildi', 'belirsiz', 'hata'));         -- boş: sorulmadı
alter table public.don_uyarilari add column if not exists sabah_zamani timestamptz;
alter table public.don_uyarilari add column if not exists cevap text check (cevap in ('vurdu', 'vurmadi', 'bilmiyor'));
alter table public.don_uyarilari add column if not exists cevap_zamani timestamptz;

-- Her çalışmanın özeti. O akşam satır yoksa görev hiç çalışmamıştır; bitti boşsa yarıda kesilmiştir.
create table if not exists public.don_gorevleri (
  id uuid primary key default gen_random_uuid(),
  basladi timestamptz not null default now(),
  bitti timestamptz,
  gece date not null,
  mod text not null,
  ozet jsonb
);
alter table public.don_gorevleri add column if not exists tur text not null default 'aksam' check (tur in ('aksam', 'sabah'));

-- Eskiyen dönem için sorulan soru ve hatırlatma (sunucu/don-sorulari.mjs). Aynı kayıt için bir kez gider.
create table if not exists public.don_donem_sorulari (
  id uuid primary key default gen_random_uuid(),
  anahtar text not null,                             -- sohbet + konum
  tur text not null check (tur in ('soru', 'guncelle')),
  donem_anahtari text not null,                      -- hangi seçim için: dönem + seçim günü ya da seçim günü + mevsim
  donem text not null,
  chat bigint not null,
  tarla_id uuid references public.tarlalar on delete cascade,
  abone_chat bigint references public.don_aboneleri on delete cascade,
  durum text not null default 'gonderiliyor' check (durum in ('gonderiliyor', 'gonderildi', 'belirsiz', 'hata')),
  belirsiz boolean not null default false,            -- önceki denemenin gidip gitmediği bilinmiyor
  deneme int not null default 1,
  hata text,
  gonderildi timestamptz,                            -- cevap süresi bu andan başlar
  cevap text check (cevap in ('evet', 'hayir')),
  cevap_zamani timestamptz,
  guncellendi timestamptz not null default now(),
  unique (anahtar, tur, donem_anahtari),
  check (num_nonnulls(tarla_id, abone_chat) = 1)
);
create index if not exists don_donem_sorulari_chat on public.don_donem_sorulari (chat);
create index if not exists don_donem_sorulari_tarla on public.don_donem_sorulari (tarla_id);

alter table public.don_donem_sorulari enable row level security;
alter table public.don_aboneleri enable row level security;
alter table public.don_uyarilari enable row level security;
alter table public.don_gorevleri enable row level security;
revoke all on public.don_aboneleri, public.don_uyarilari, public.don_gorevleri, public.don_donem_sorulari from anon, authenticated;
grant select, insert, update, delete on public.don_aboneleri, public.don_uyarilari, public.don_gorevleri, public.don_donem_sorulari to service_role;
grant select on public.tarlalar, public.baglantilar to service_role;
grant select, update on public.ciftciler to service_role;

-- Bu kayıt yeniden denenebilir mi? Gönderildiği kesin olan ve riski olmayan denenmez. Değerlendirilemeyen denenir:
-- çiftçi hatırlatma mesajından sonra dönemini güncellemiş olabilir, ikinci görev o geceyi yakalar.
-- Gidip gitmediği belirsiz olan toplam en çok 2 kez denenir. 6 dakikadır ilerlemeyen kayıt
-- yarıda kesilmiş sayılır (görev en çok 5 dakika sürebilir).
create or replace function public.don_denenebilir(u public.don_uyarilari) returns boolean
language sql stable set search_path = public as $$
  select (u.durum in ('hata', 'belirsiz', 'degerlendirilemedi') or (u.durum in ('isleniyor', 'gonderiliyor') and u.guncellendi < now() - interval '6 minutes'))
    and (u.deneme < 2 or not (u.belirsiz or u.durum in ('gonderiliyor', 'belirsiz')))
$$;

-- Bakılacak tarlalar ve bu gecenin mevcut kayıtları. p_chat doluysa (test modu) sadece o sohbet.
-- Telefon, soyad ve tarla defteri bilerek okunmaz.
create or replace function public.don_is_listesi(p_gece date, p_mod text, p_chat bigint) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'tarlalar', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'chat', c.telegram_chat, 'kisi', c.ad, 'ad', t.ad, 'il', t.il, 'ilce', t.ilce, 'merkez', t.merkez,
        'profil', t.profil, 'arazi', t.uydu -> 'arazi', 'ilk', c.don_ilk_bilgi is null) order by t.guncellendi desc, t.id)
      from tarlalar t join ciftciler c on c.id = t.ciftci_id
      where c.telegram_chat is not null and c.don_uyarisi and (p_chat is null or c.telegram_chat = p_chat)
        and exists (select 1 from baglantilar b where b.ciftci_id = c.id)), '[]'::jsonb),
    'aboneler', coalesce((
      select jsonb_agg(jsonb_build_object('chat', a.chat, 'kod', a.kod, 'yer', a.yer, 'tarih', a.guncellendi) order by a.chat)
      from don_aboneleri a where p_chat is null or a.chat = p_chat), '[]'::jsonb),
    'sorular', coalesce((
      select jsonb_agg(jsonb_build_object('anahtar', s.anahtar, 'donem', s.donem, 'donem_anahtari', s.donem_anahtari,
        'gonderildi', s.gonderildi, 'cevap', s.cevap, 'cevap_zamani', s.cevap_zamani) order by s.gonderildi)
      from don_donem_sorulari s where s.tur = 'soru' and s.gonderildi is not null and (p_chat is null or s.chat = p_chat)), '[]'::jsonb),
    'kayitlar', coalesce((
      select jsonb_agg(jsonb_build_object('anahtar', u.anahtar, 'denenebilir', don_denenebilir(u)))
      from don_uyarilari u where u.gece = p_gece and u.mod = p_mod), '[]'::jsonb))
$$;

-- Tarlayı bu gece için üstlen. İki görev aynı anda çalışsa da yalnızca biri satırı alır; diğeri null görür.
create or replace function public.don_sahiplen(p_anahtar text, p_gece date, p_mod text, p_tarla uuid, p_abone bigint) returns jsonb
language sql volatile set search_path = public as $$
  insert into don_uyarilari as u (anahtar, gece, mod, tarla_id, abone_chat)
  values (p_anahtar, p_gece, p_mod, p_tarla, p_abone)
  on conflict (anahtar, gece, mod) do update set
    belirsiz = u.belirsiz or u.durum in ('gonderiliyor', 'belirsiz'),
    durum = 'isleniyor', tarla_id = excluded.tarla_id, abone_chat = excluded.abone_chat, guncellendi = now()
  where don_denenebilir(u)
  returning jsonb_build_object('id', u.id, 'belirsiz', u.belirsiz)
$$;

-- Mesajdan hemen önce. false dönerse gönderilmez: çiftçi bu arada uyarıyı kapatmış ya da kaydını silmiştir.
create or replace function public.don_gonderim_basla(p_id uuid, p_risk jsonb) returns boolean
language plpgsql volatile set search_path = public as $$
begin
  update don_uyarilari u set durum = 'gonderiliyor', deneme = u.deneme + 1, guncellendi = now(), hata = null,
    seviye = p_risk ->> 'seviye', hava_c = (p_risk ->> 'hava')::numeric, bitki_c = (p_risk ->> 'bitki')::numeric,
    en_soguk = p_risk ->> 'enSoguk', guven = p_risk ->> 'guven', baslik = left(p_risk ->> 'baslik', 200)
  where u.id = p_id and u.durum = 'isleniyor'
    and (u.tarla_id is null or exists (
      select 1 from tarlalar t join ciftciler c on c.id = t.ciftci_id where t.id = u.tarla_id and c.don_uyarisi));
  return found;
end $$;

create or replace function public.don_sonuc(p_id uuid, p_durum text, p_hata text, p_mesaj_no bigint) returns void
language plpgsql volatile set search_path = public as $$
begin
  update don_uyarilari set durum = p_durum, hata = left(p_hata, 300), mesaj_no = p_mesaj_no,
    belirsiz = case when p_durum = 'gonderildi' then false else belirsiz or p_durum = 'belirsiz' end, guncellendi = now()
  where id = p_id;
  if p_durum = 'gonderildi' then
    update ciftciler c set don_ilk_bilgi = now()
    from don_uyarilari u join tarlalar t on t.id = u.tarla_id
    where u.id = p_id and c.telegram_chat = (select telegram_chat from ciftciler where id = t.ciftci_id) and c.don_ilk_bilgi is null;
  end if;
end $$;

drop function if exists public.don_gorev_basla(date, text); -- p_tur eklendi
create or replace function public.don_gorev_basla(p_gece date, p_mod text, p_tur text default 'aksam') returns uuid
language sql volatile set search_path = public as $$
  insert into don_gorevleri (gece, mod, tur) values (p_gece, p_mod, p_tur) returning id
$$;
create or replace function public.don_gorev_bitir(p_id uuid, p_ozet jsonb) returns void
language sql volatile set search_path = public as $$
  update don_gorevleri set bitti = now(), ozet = p_ozet where id = p_id
$$;

-- Bot: kuruma bağlı çiftçi uyarıyı yeniden açar (dönüş: kaç kayıt; 0 ise kuruma bağlı değildir)
create or replace function public.don_kurum_ac(p_chat bigint) returns int
language plpgsql volatile set search_path = public as $$
declare n int;
begin
  update ciftciler c set don_uyarisi = true
  where c.telegram_chat = p_chat and exists (select 1 from baglantilar b where b.ciftci_id = c.id);
  get diagnostics n = row_count;
  return n;
end $$;

-- Bot: açık onaydan sonra kayıt aç (yer adı eklenince imza değişti; eski iki parametreli hali kaldırılır)
drop function if exists public.don_abone_ac(bigint, text);
create or replace function public.don_abone_ac(p_chat bigint, p_kod text, p_yer text) returns void
language sql volatile set search_path = public as $$
  insert into don_aboneleri (chat, kod, yer) values (p_chat, p_kod, left(p_yer, 80))
  on conflict (chat) do update set kod = excluded.kod, yer = excluded.yer, riza_tarihi = now(), guncellendi = now()
$$;

-- Bot: çiftçi yeni tarla bağlayınca kaydı ona geçer. p_kod null ise sadece kayıt var mı diye bakar.
drop function if exists public.don_abone_tasi(bigint, text);
create or replace function public.don_abone_tasi(p_chat bigint, p_kod text, p_yer text) returns boolean
language plpgsql volatile set search_path = public as $$
begin
  if p_kod is null then return exists (select 1 from don_aboneleri where chat = p_chat); end if;
  update don_aboneleri set guncellendi = case when kod = p_kod then guncellendi else now() end, kod = p_kod, yer = left(p_yer, 80)
  where chat = p_chat;
  return found;
end $$;

-- Bot: sohbete bağlı kurum tarlalarının adı ve yeri (karşılama mesajında tarlanın adı görünsün)
create or replace function public.don_sohbet_tarlalari(p_chat bigint) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('ad', t.ad, 'il', t.il, 'ilce', t.ilce, 'merkez', t.merkez) order by t.guncellendi desc), '[]'::jsonb)
  from tarlalar t join ciftciler c on c.id = t.ciftci_id where c.telegram_chat = p_chat
$$;

-- Görev: dönem sorusunu ya da hatırlatmayı üstlen. null: daha önce gitti ya da sohbette cevap bekleyen başka soru var.
-- Açık ret (hata) sonraki çalışmada yeniden denenir; gidip gitmediği belirsiz olan toplam 2 kez denenir.
create or replace function public.don_soru_sahiplen(p_anahtar text, p_tur text, p_donem_anahtari text, p_donem text,
  p_chat bigint, p_tarla uuid, p_abone bigint) returns jsonb
language plpgsql volatile set search_path = public as $$
declare yeni jsonb;
begin
  if p_tur = 'soru' and exists (
    select 1 from don_donem_sorulari s where s.chat = p_chat and s.tur = 'soru' and s.cevap is null
      and s.gonderildi > now() - interval '21 days' and (s.anahtar <> p_anahtar or s.donem_anahtari <> p_donem_anahtari)) then
    return null;
  end if;
  insert into don_donem_sorulari as s (anahtar, tur, donem_anahtari, donem, chat, tarla_id, abone_chat)
  values (p_anahtar, p_tur, p_donem_anahtari, p_donem, p_chat, p_tarla, p_abone)
  on conflict (anahtar, tur, donem_anahtari) do update set
    belirsiz = s.belirsiz or s.durum in ('gonderiliyor', 'belirsiz'), durum = 'gonderiliyor', deneme = s.deneme + 1, tarla_id = excluded.tarla_id, abone_chat = excluded.abone_chat, guncellendi = now()
  where s.cevap is null and ((s.durum = 'hata' and s.deneme < 10)
    or (s.deneme < 2 and (s.durum = 'belirsiz' or (s.durum = 'gonderiliyor' and s.guncellendi < now() - interval '6 minutes'))))
  returning jsonb_build_object('id', s.id, 'belirsiz', s.belirsiz) into yeni;
  return yeni;
end $$;

create or replace function public.don_soru_sonuc(p_id uuid, p_durum text, p_hata text) returns void
language sql volatile set search_path = public as $$
  update don_donem_sorulari set durum = p_durum, hata = left(p_hata, 300), guncellendi = now(),
    gonderildi = case when p_durum = 'hata' then gonderildi else coalesce(gonderildi, now()) end
  where id = p_id
$$;

-- Bot: sohbetin cevap bekleyen son sorusu
create or replace function public.don_acik_soru(p_chat bigint) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', s.id, 'donem', s.donem, 'anahtar', s.anahtar, 'kod', a.kod, 'urun', t.profil ->> 'urun')
  from don_donem_sorulari s left join tarlalar t on t.id = s.tarla_id left join don_aboneleri a on a.chat = s.abone_chat
  where s.chat = p_chat and s.tur = 'soru' and s.gonderildi is not null and s.cevap is null
  order by s.gonderildi desc limit 1
$$;

-- Bot: cevabı yaz; bot kaydıysa tarla kodu da aynı anda yenilenir
create or replace function public.don_donem_cevap(p_id uuid, p_chat bigint, p_cevap text, p_kod text) returns boolean
language plpgsql volatile set search_path = public as $$
begin
  update don_donem_sorulari set cevap = p_cevap, cevap_zamani = now(), guncellendi = now()
  where id = p_id and chat = p_chat and cevap is null;
  if not found then return false; end if;
  if p_kod is not null then update don_aboneleri set kod = p_kod, guncellendi = now() where chat = p_chat; end if;
  return true;
end $$;

-- ---------- Sabah sorusu: "Dün gece don vurdu mu?" ----------
-- Uyarının gittiği sohbet, kaydın anahtarının başındadır ("sohbet:enlem_boylam")
create or replace function public.don_uyari_sohbeti(u public.don_uyarilari) returns bigint
language sql immutable set search_path = public as $$ select split_part(u.anahtar, ':', 1)::bigint $$;

-- Soru sorulabilir mi: uyarısı kesin gitmiş, henüz sorulmamış, çiftçi uyarıyı kapatmamış ve Telegram'ını değiştirmemiş
create or replace function public.don_sabah_sorulabilir(u public.don_uyarilari) returns boolean
language sql stable set search_path = public as $$
  select u.durum = 'gonderildi' and u.sabah_durum is null and (u.tarla_id is null or exists (
    select 1 from tarlalar t join ciftciler c on c.id = t.ciftci_id
    where t.id = u.tarla_id and c.don_uyarisi and c.telegram_chat = don_uyari_sohbeti(u)))
$$;

create or replace function public.don_sabah_listesi(p_gece date, p_mod text, p_chat bigint) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'chat', don_uyari_sohbeti(u), 'anahtar', u.anahtar, 'baslik', u.baslik,
    'hava', u.hava_c, 'bitki', u.bitki_c, 'en_soguk', u.en_soguk) order by u.olusturuldu, u.id), '[]'::jsonb)
  from don_uyarilari u
  where u.gece = p_gece and u.mod = p_mod and (p_chat is null or don_uyari_sohbeti(u) = p_chat) and don_sabah_sorulabilir(u)
$$;

-- Mesajdan hemen önce. Bir kez true döner: soru tekrarlanmaz, gitmese de yeniden denenmez.
create or replace function public.don_sabah_sahiplen(p_id uuid) returns boolean
language plpgsql volatile set search_path = public as $$
begin
  update don_uyarilari u set sabah_durum = 'gonderiliyor', sabah_zamani = now() where u.id = p_id and don_sabah_sorulabilir(u);
  return found;
end $$;

create or replace function public.don_sabah_sonuc(p_id uuid, p_durum text) returns void
language sql volatile set search_path = public as $$
  update don_uyarilari set sabah_durum = p_durum where id = p_id
$$;

-- Bot: düğme cevabı. Sadece sorulmuş kayıt için ve uyarının gittiği sohbetten kabul edilir; son cevap geçerlidir.
create or replace function public.don_sabah_cevap(p_id uuid, p_chat bigint, p_cevap text) returns boolean
language plpgsql volatile set search_path = public as $$
begin
  update don_uyarilari u set cevap = p_cevap, cevap_zamani = case when u.cevap = p_cevap then u.cevap_zamani else now() end
  where u.id = p_id and u.sabah_durum is not null and don_uyari_sohbeti(u) = p_chat;
  return found;
end $$;

-- Bot: son 24 saatte sorulmuş, cevaplanmamış sabah sorusu var mı (elle yazılan "evet" hangi soruya, belli olsun)
create or replace function public.don_sabah_bekleyen(p_chat bigint) returns boolean
language sql stable set search_path = public as $$
  select exists (select 1 from don_uyarilari u where u.sabah_durum in ('gonderildi', 'belirsiz') and u.cevap is null
    and u.sabah_zamani > now() - interval '24 hours' and don_uyari_sohbeti(u) = p_chat)
$$;

-- Haftalık kurum raporu: sadece oturumdaki kişinin kurumuna bağlı çiftçiler, sadece sayılar. Test kayıtları sayılmaz.
-- Gece, bittiği sabahın tarihiyle haftaya girer. (Bu, bölümün tarayıcıya açık tek fonksiyonudur; satır döndürmez.)
create or replace function public.kurum_don_ozeti(p_bas date, p_bit date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('gonderilen', count(*), 'sorulan', count(*) filter (where u.sabah_durum = 'gonderildi'), 'cevap', count(u.cevap),
    'vurdu', count(*) filter (where u.cevap = 'vurdu'), 'vurmadi', count(*) filter (where u.cevap = 'vurmadi'),
    'bilmiyor', count(*) filter (where u.cevap = 'bilmiyor'))
  from don_uyarilari u join tarlalar t on t.id = u.tarla_id
  where u.mod = 'canli' and u.durum = 'gonderildi' and u.gece between p_bas and p_bit
    and exists (select 1 from baglantilar b where b.ciftci_id = t.ciftci_id and b.kurum_id in (select benim_kurumlarim()))
$$;
revoke all on function public.kurum_don_ozeti(date, date) from public, anon;
grant execute on function public.kurum_don_ozeti(date, date) to authenticated;

-- Bot: kapat. Bot kaydı, uyarı geçmişi, sorular ve cevaplar silinir; kuruma bağlı çiftçide sadece otomatik uyarı durur.
create or replace function public.don_kapat(p_chat bigint) returns jsonb
language plpgsql volatile set search_path = public as $$
declare a int; k int;
begin
  delete from don_aboneleri where chat = p_chat;
  get diagnostics a = row_count;
  update ciftciler set don_uyarisi = false where telegram_chat = p_chat;
  get diagnostics k = row_count;
  delete from don_uyarilari u using tarlalar t, ciftciler c
  where u.tarla_id = t.id and t.ciftci_id = c.id and c.telegram_chat = p_chat;
  delete from don_donem_sorulari where chat = p_chat;
  return jsonb_build_object('abone', a, 'kurum', k);
end $$;

-- Supabase yeni fonksiyonları kendiliğinden anon'a açar; bunların hepsini kapat
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('don_denenebilir', 'don_is_listesi', 'don_sahiplen', 'don_gonderim_basla', 'don_sonuc',
      'don_gorev_basla', 'don_gorev_bitir', 'don_kurum_ac', 'don_abone_ac', 'don_abone_tasi', 'don_kapat',
      'don_sohbet_tarlalari', 'don_soru_sahiplen', 'don_soru_sonuc', 'don_acik_soru', 'don_donem_cevap',
      'don_uyari_sohbeti', 'don_sabah_sorulabilir', 'don_sabah_listesi', 'don_sabah_sahiplen', 'don_sabah_sonuc', 'don_sabah_cevap', 'don_sabah_bekleyen')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
