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
- Kuruma bağlanmamış çiftçinin verisi sunucuya hiç gitmez.

**Çiftçi kimliği:** Çiftçi şifre girmez. Cihazına özel anonim bir oturum açılır. Tarayıcı verisi silinirse cihazdaki kayıtlar da gider. Kayıtlar duruyor ama oturum kaybolmuşsa, kayıtlı davet koduyla kendiliğinden yeniden bağlanır.

## Panelde neler var?
- **Tarlalar:** harita (risk rengi), en riskliden sıralı liste (ürün, dönem, 4 günün en düşük sıcaklığı), tarla detayı (risklerin nedenleri, NDVI değişimi, uyarı geçmişi, tarla defteri, çiftçinin telefonu).
- **Toplu uyarı:** "Riskli N tarlaya Telegram uyarısı gönder" ile her çiftçiye kendi tarlasının riski, önerisi ve mühendisin notu gider (`api/bildirim.mjs`).
- **Rapor:** ürün dağılımı, bölgelere göre riskli tarla, gönderilen uyarılar ve uyarıdan sonra tarla defterine işlem yazan çiftçi sayısı.
- **Ekip:** yönetici "EK-…" ekip kodunu mühendislere verir; mühendis aynı sayfadan hesap açıp "Ekibe katıl" der. Yönetici tarla detayından çiftçiyi bir mühendise atar; mühendis "Bana atanan" filtresiyle kendi çiftçilerini görür.

## Telegram toplu uyarısı nasıl ulaşır?
1. Çiftçi kuruma bağlıyken uygulamadaki "Telegram'a bağla" linki sonuna cihaza özel bir anahtar ekler (`_k...`).
2. Çiftçi botu bu linkle açınca `telegram-bot/telegram-kopru.mjs` sohbet numarasını Supabase'deki çiftçi kaydına yazar (`telegram_bagla`). Köprü Supabase bilgisini `tarla-site/.env` dosyasından okur. Köprünün bu anda çalışıyor olması gerekir.
3. Kurum uyarı gönderince Vercel fonksiyonu mesajı doğrudan Telegram'a iletir; köprünün çalışması gerekmez.

## Kurulum (bir kez, ekipten biri yapar)
1. supabase.com'da ücretsiz hesap aç, **New project** de. Bölge olarak Frankfurt (eu-central-1) seç.
2. **SQL Editor** › `supabase/sema.sql` dosyasının tamamını yapıştır › **Run**. Dosya her güncellendiğinde tamamını yeniden çalıştır; veri silinmez, eksikler eklenir.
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
   - Anon anahtar tarayıcıya gider, gizli değildir. **service_role anahtarını hiçbir yere yazma.**

## Deneme
1. `#kurum` › hesap aç › kurum oluştur › davet kodunu kopyala.
2. Başka bir tarayıcıda (ya da gizli pencerede) `#giris` › çiftçi olarak tarla seç ve kaydet. Hesabım'a ad ve telefon yaz.
3. Profil › Kurumum ve mühendisim › kodu yaz › onayla.
4. Kurum panelinde **Yenile**: tarla haritada ve listede görünür.

## Sonraki adımlar
- Riskli tarlalara Telegram'dan toplu uyarı (n8n + kurum notu).
- Her akşam bütün tarlaların riskini sunucuda hesaplayıp saklamak (panel daha hızlı açılır, geçmiş tutulur).
- Kuruma mühendis ekleme ve çiftçileri mühendislere paylaştırma (`kurum_uyeleri.rol = 'muhendis'`).
- Anonim girişi kötüye kullanıma karşı Supabase'de CAPTCHA (Turnstile).
