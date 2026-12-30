# Kurum paneli: kurulum ve çalışma şekli

Kooperatif, ziraat odası ya da firma (kurum) `#kurum` sayfasından, davet koduyla bağlanan çiftçilerin **gerçek** tarlalarını görür. Veri Supabase'de durur.

## Nasıl çalışır?
1. Kurum `#kurum` sayfasında e-postayla hesap açar ve kurumunu oluşturur. Ona bir davet kodu verilir (ör. `TA-3F9A1C`).
2. Çiftçi uygulamada **Profil › Kurumum ve mühendisim** sayfasına kodu yazar. Kurumun adını ve paylaşılacak bilgileri görür, onay verir (açık rıza).
3. Çiftçinin adı, soyadı, telefonu, tarlaları (ad, adres, ada/parsel, sınır, konum, ürün profili, uydu özeti), tarla defteri, uyarı geçmişi ve bağladıysa Telegram sohbet numarası sunucuya yazılır. Aynı liste onay ekranında gösterilir (`ProfilPaneli.jsx` PAYLASILAN). Tarla ekleyip sildikçe sunucu da güncellenir. Örnek tarla (Burdur) paylaşılmaz.
4. Kurum panelinde tarlalar haritada risk rengiyle görünür. Liste en riskliden başlar. Riskler çiftçi panelindeki aynı kurallarla (`risk.js`, Open-Meteo) canlı hesaplanır.
5. Çiftçi bağlantıyı kaldırınca sunucudaki bütün bilgisi silinir.

**Kim neyi görür?** Bunu veritabanının satır bazlı yetkisi (RLS) belirler, kurallar `supabase/sema.sql` dosyasında.
- Çiftçi sadece kendi verisini görür.
- Kurum sadece kendisine bağlanmış çiftçileri görür.
- Kuruma bağlanmamış çiftçinin verisi sunucuya gitmez. Tek istisna: botta açık onayla otomatik uyarıyı açarsa (aşağıda).

**Çiftçi kimliği:** Çiftçi şifre girmez. Cihazına özel anonim bir oturum açılır. Tarayıcı verisi silinirse cihazdaki kayıtlar da gider. Kayıtlar duruyor ama oturum kaybolmuşsa, kayıtlı davet koduyla kendiliğinden yeniden bağlanır.

## Panelde neler var?
- **Tarlalar:** harita (risk rengi), en riskliden sıralı liste (ürün, dönem, 4 günün en düşük sıcaklığı), tarla detayı (risklerin nedenleri, NDVI değişimi, uyarı geçmişi, tarla defteri, çiftçinin telefonu).
- **Toplu uyarı:** "Riskli N tarlaya Telegram uyarısı gönder" ile her çiftçiye kendi tarlasının riski, önerisi ve mühendisin notu gider (`api/bildirim.mjs`).
- **Rapor:** ürün dağılımı, bölgelere göre riskli tarla, gönderilen uyarılar, uyarıdan sonra tarla defterine işlem yazan çiftçi sayısı ve otomatik don uyarılarının tutup tutmadığı.
- **Ekip:** yönetici "EK-…" ekip kodunu mühendislere verir; mühendis aynı sayfadan hesap açıp "Ekibe katıl" der. Yönetici tarla detayından çiftçiyi bir mühendise atar; mühendis "Bana atanan" filtresiyle kendi çiftçilerini görür.

## Telegram toplu uyarısı nasıl ulaşır?
1. Kuruma bağlı çiftçi "Telegram'a bağla"ya (ya da "QR kodu göster"e) her bastığında sunucu yeni bir anahtar üretir (`telegram_anahtari_al`). Anahtar 15 dakika geçerlidir, bir kez kullanılır; yenisi öncekini geçersiz yapar. Site onu linkin sonuna ekler (`_k...`).
2. Çiftçi botu bu linkle açınca bot (`api/telegram.mjs`) sohbet numarasını Supabase'deki çiftçi kaydına yazar (`telegram_bagla`). Bu fonksiyon tarayıcıya kapalıdır, sadece Vercel'deki `SUPABASE_SECRET_KEY` ile çalışır. Çiftçi sohbet numarasını siteden yazamaz (sema.sql, "Sütun izinleri").
   - Anahtarlar `telegram_anahtarlari` tablosundadır. Tablo tarayıcıya tamamen kapalıdır: kurum üyesi ve başka çiftçi göremez. İçinde anahtarın kendisi değil özeti (sha256) durur.
   - Eski `ciftciler.telegram_token` anahtarları geçersizdir. O anahtarla daha önce bağlanan sohbetler bağlı kalır.
3. Kurum uyarı gönderince Vercel fonksiyonu mesajı doğrudan Telegram'a iletir.

## Otomatik don uyarısı
Her akşam 18.00–18.59 arasında `api/don-uyarisi.mjs` kayıtlı tarlalara bakar; o gece (sabah 10.00'a kadar) seviye "yüksek" ya da "çok yüksek" ise çiftçiye Telegram'dan yazar. 19.00–19.59 arasındaki ikinci çalışma sadece bakılmamış ya da hata vermiş tarlaları dener.
- Kural `risk.js`'tedir, burada kopyası yoktur.
- Kuruma bağlı çiftçide baştan açıktır (onay ekranında yazar). Diğer çiftçi botta "uyarıları aç" yazıp onaylar. İkisi de "uyarıları kapat" ile kapatır.
- **Kayıtlar:** `don_gorevleri` her çalışmanın özeti (`tur`: aksam / sabah), `don_uyarilari` tarla başına sonuç. O akşam `don_gorevleri`'nde satır yoksa görev çalışmamıştır.
- **RLS:** Mevcut kurallar değişmedi. Görev `sb_secret_...` anahtarıyla çalışır; `don_*` tabloları ve fonksiyonları tarayıcıya kapalıdır.
- **Çift mesaj:** Tarla + gece için tek kayıt açılır. Gittiği kesin olan mesaj tekrarlanmaz. Yanıt alınamadıysa bir kez daha denenir ve mesajda "ikinci kez gelmiş olabilir" yazar.

**Dönem eskimesin:** Kayıtlı dönem mevsimle değişir (kural: `urunler.js` `donemCoz`).
- Listedeki ürünlerde elle seçilen dönem 14 gün korunur, sonra takvime dönülür. Takvimdeki dönem soğuğa daha dayanıklıysa önce bir kez sorulur ("Ağaçların hâlâ çiçekte mi?"); cevap gelene kadar, en çok 21 gün, hassas dönem korunur. Elle seçilen kış uykusu, takvim uykuyu bitirince kullanılmaz.
- Çiftçinin kendi ekranında soru cevaplanana kadar durur, dönem kendiliğinden değişmez. Kurum paneli sorunun cevabını göremez; seçimden 14 + 21 gün sonra takvimi gösterir.
- Elle yazılan üründe (ör. ceviz) eskiyen dönemin eşiği kullanılmaz: sonuç "degerlendirilemedi" olur ve çiftçiye güncellemesi için bir mesaj gider.
- Sorular ve cevaplar `don_donem_sorulari` tablosundadır; "uyarıları kapat" onları da siler.

**Yer adı:** Tarla bota bağlanırken bir kez OpenStreetMap'e (Nominatim) sorulur ve sabitlenen mesaja yazılır; bulunamazsa koordinat yazılır. Site de bot da tam konumu değil yaklaşığını (3 basamak, ~100 m) gönderir; bu, onay ve gizlilik metinlerinde yazar. Kurumdaki tarlada il ve ilçe çiftçinin kaydından gelir. Akşam görevi yer servisine hiç sormaz.

**Sabah sorusu:** Uyarı giden gecenin sabahı 09.00–09.59 arasında `api/sabah-sorusu.mjs` aynı sohbete bir kez "Dün gece don vurdu mu?" diye sorar (Evet, vurdu / Hayır / Bilmiyorum).
- Cevap `don_uyarilari` satırına yazılır (`cevap`, `cevap_zamani`). Yalnızca uyarının gittiği sohbetten kabul edilir, sonradan değiştirilebilir. Cevap gelmezse yeniden sorulmaz.
- Düğmeler için webhook'un `callback_query` alması gerekir: `node telegram-bot/webhook-ayarla.mjs` bir kez çalıştırılır, `--durum` ile kontrol edilir. Kapalıysa soru gönderilmez, görev hata yazar.
- Haftalık rapordaki "Don uyarıları tuttu mu?" bölümü `kurum_don_ozeti` fonksiyonundan yalnızca sayıları alır; test kayıtları sayılmaz, 30'dan az net cevapta yüzde yazılmaz.
- **Sınırı:** Yalnızca uyarı giden gecelere sorulur; kaçırılan donları bu yöntem göstermez.
- Bot kaydı olan çiftçiler dahil bütün cevaplar (SQL Editor): `select cevap, count(*) from don_uyarilari where mod = 'canli' and durum = 'gonderildi' group by 1;`

Ayarlar (Vercel › Settings › Environment Variables, Production; değiştirince yeniden deploy et):
- `SUPABASE_SECRET_KEY`: Supabase › Settings › API Keys › yeni secret key.
- `CRON_SECRET`: en az 16 rastgele karakter.
- `TEST_CHAT_ID`: bota `/sohbetno` yazınca gelen numara.
- `DON_UYARI_MODU`: `canli` yazılmadıkça test modudur; sadece `TEST_CHAT_ID` sohbetinin tarlalarına bakılır.

`/api/saglik` adresi ayarların tanımlı olup olmadığını gösterir (değerleri göstermez).

## Kurulum (bir kez, ekipten biri yapar)
1. supabase.com'da ücretsiz hesap aç, **New project** de. Bölge olarak Frankfurt (eu-central-1) seç.
2. **SQL Editor** › `supabase/sema.sql` dosyasının tamamını yapıştır › **Run**. Dosya her güncellendiğinde tamamını yeniden çalıştır; veri silinmez, eksikler eklenir (tek istisna: artık kullanılmayan eski `telegram_token` sütunu kaldırılır). Kod da değiştiyse **önce Vercel deploy'u bitsin, sonra SQL'i çalıştır**: ters sırada, deploy bitene kadar Telegram bağlantısı kurulamaz ve çiftçinin değişiklikleri kuruma gitmez.
3. **Authentication › Sign In / Providers**:
   - **Allow anonymous sign-ins**: aç (çiftçiler için).
   - **Email**: açık kalsın. Demo için **Confirm email** kapatılabilir. Açıksa kurum e-postasındaki bağlantıya tıklamalı.
4. **Authentication › URL Configuration**:
   - Site URL: `https://tarla-ajani.vercel.app`
   - Redirect URLs: `https://tarla-ajani.vercel.app/**` ve `http://localhost:5173/**`
5. **Vercel › tarla-ajani › Settings › Environment Variables**: `TELEGRAM_BOT_TOKEN` (BotFather'dan alınan bot anahtarı; Production + Preview). Toplu uyarı için gerekir; bot anahtarı tarayıcıya hiç gitmez.
6. **Project Settings › API**: "Project URL" ve "anon public" anahtarını al.
   - Yerelde: `tarla-site/.env` dosyasına yaz (örnek: `tarla-site/.env.example`).
   - Vercel'de: proje `tarla-ajani` › Settings › Environment Variables › `VITE_SUPABASE_URL` ve `VITE_SUPABASE_ANON_KEY` (Production + Preview). Sonra yeniden deploy et.
   - Anon anahtar tarayıcıya gider, gizli değildir. Eski **service_role anahtarını hiçbir yere yazma.** Otomatik uyarının `sb_secret_...` anahtarı yalnızca Vercel'deki `SUPABASE_SECRET_KEY` değişkenine yazılır; `VITE_` ile başlayan değişkene, koda ve sohbete yazılmaz.

## Deneme
1. `#kurum` › hesap aç › kurum oluştur › davet kodunu kopyala.
2. Başka bir tarayıcıda (ya da gizli pencerede) `#giris` › çiftçi olarak tarla seç ve kaydet. Hesabım'a ad ve telefon yaz.
3. Profil › Kurumum ve mühendisim › kodu yaz › onayla.
4. Kurum panelinde **Yenile**: tarla haritada ve listede görünür.

## Sonraki adımlar
- Riskli tarlalara Telegram'dan toplu uyarı (n8n + kurum notu).
- Kuruma mühendis ekleme ve çiftçileri mühendislere paylaştırma (`kurum_uyeleri.rol = 'muhendis'`).
- Anonim girişi kötüye kullanıma karşı Supabase'de CAPTCHA (Turnstile).
