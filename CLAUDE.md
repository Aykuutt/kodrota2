# Tarla Ajanı

## Bağlam
- 3 kişilik bir ekibiz.
- Bu klasördeki çalışma bir ön deneme: araçları öğrenmek ve fikri test etmek için.

## Fikir: Tarla Ajanı
- Çiftçiye sesli konuşan, kararlarını açıklayabilen (explainable AI) bir tarla risk asistanı.
- Kapsam: don riski, hastalık riski ve sulama.
- Kullanıcı Telegram botu üzerinden konuşuyor; demo için ayrıca 3D bir web sitesi var.

## Teknik plan
- 3D site: React + Vite + Three.js.
- Hava verisi: Open-Meteo ücretsiz API (ticari olmayan kullanım, günde 10.000 çağrının altı, CC BY 4.0, kaynak gösterilmeli).

## Açık sorular
- Konuşmayı yazıya çevirme için hangi araç?
- Hastalık riski için eşik değerler neler?
- Demo için bölge ve don gecesi senaryosu, rol dağılımı.

## Uydu verisi ve NDVI (planlanan)
Tarlanın konumu (enlem/boylam ya da çizilmiş sınır) verildiğinde sistem:
1. Tarlanın güncel uydu görüntüsünü getirecek.
2. Bitki sağlığı için NDVI değerini ve zaman içindeki değişimini hesaplayacak.
3. Sonucu hem Telegram botunda hem 3D sitede kullanılabilecek bir veri olarak döndürecek.
4. 3D sitede tarla 3D arazi olarak görünecek:
   - Uydu görüntüsü arazinin üstüne doku olarak kaplanacak.
   - NDVI renk katmanı olacak: sağlıklı yerler yeşil, sorunlu yerler sarı/kırmızı.
   - Katmanlar arasında geçiş düğmesi olacak.
   - Tarihe göre değişimi gösteren bir kaydırıcı olacak.
   - Arazi yüksekliği için ücretsiz bir yükseklik verisi kaynağı kullanılacak.

İlk adım: ücretsiz seçenekleri karşılaştır (Sentinel-2 için Copernicus Data Space / Sentinel Hub, Google Earth Engine vb.).
- Hesap gerekiyor mu, kullanım limiti ve lisansı ne, ticari olmayan bir projeye uyuyor mu?
- Türkçe kısa bir karşılaştırma yaz ve hangisini önerdiğini söyle.
- Yükseklik verisi için de ücretsiz kaynak öner.
- **Onay almadan bu iş için kod yazma ve hesap açma.**

Kararlar:
- Uydu verisi: Copernicus Data Space (CDSE), Sentinel Hub API'leri (Process + Statistical). Ücretsiz hesap, aylık ~10.000 istek / 10.000 PU (resmi kota sayfasından doğrulanacak).
- Yükseklik: Copernicus DEM GLO-30 (30 m), AWS açık kopyasından (copernicus-dem-30m, hesapsız) `uydu-servis/dem30.mjs` ile. CDSE'de GLO-30 hâlâ 403 veriyor (CCM onayı geldikten sonra da); AWS alınamazsa GLO-90'a düşülür.
- Örnek tarla: Burdur ovası, 30.35023,37.77823 – 30.35159,37.77895 (~120 x 80 m). NDVI Haziran 0.32 → Ağustos 0.85 → Aralık 0.22 (yaz ürünü). Ekibin gerçek tarlası gelince `uydu-servis/uydu.mjs` içindeki TARLA değişir, `node site-verisi.mjs` çalıştırılır.
- Copernicus'ta bazen tek sahne bozuk olup tüm isteği düşürüyor (HTTP 500/403); `ndviSerisi` aralığı bölerek sadece bozuk günü atlıyor.
- DEM kaynak notu (lisans gereği): "Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved."
- Yedek: Element84 Earth Search (hesapsız, NDVI'yı kendimiz hesaplarız).
- Kaynak notu: "Contains modified Copernicus Sentinel data [yıl]".
- CDSE hesabını ekip kendisi açar; client secret sohbete yazılmaz, sadece .env dosyasında durur.

## Kurum paneli (iş modeli: kuruma satış)
- Kooperatif / ziraat odası / firma `#kurum` sayfasından davet koduyla bağlanan çiftçilerin gerçek tarlalarını görür. Sahte veri kullanılmaz.
- Veri saklama: Supabase (`supabase/sema.sql`, RLS). Çiftçi kuruma bağlanmadıkça verisi sunucuya gitmez; bağlantıyı kaldırınca silinir. İstisna: botta açık onayla "uyarıları aç" (kapatınca silinir).
- Otomatik don uyarısı: `api/don-uyarisi.mjs` her akşam çalışır, `DON_UYARI_MODU=canli` olmadıkça test modundadır. Gizli anahtar (`SUPABASE_SECRET_KEY`) sadece Vercel ortam değişkeninde.
- Sabah sorusu: `api/sabah-sorusu.mjs`, uyarı giden tarlaya ertesi sabah "Dün gece don vurdu mu?" diye bir kez sorar; cevap `don_uyarilari`'nda durur.
- Telegram bağlama anahtarı `telegram_anahtarlari` tablosunda: "Telegram'a bağla"ya her basışta üretilir, 15 dakika geçerli, tek kullanımlık, kurum okuyamaz.
- Kayıtlı dönem mevsimle eskir (kural: `tarla-site/src/urunler.js` `donemCoz`). Testler: `cd testler && npm test`.
- Çiftçi `ciftciler` tablosunda sadece `sema.sql` "Sütun izinleri" bölümündeki sütunları yazabilir; siteye yeni sütun eklenirse oraya da yazılmalı.
- Kurulum ve akış: `docs/kurum-paneli-kurulum.md`. Supabase hesabını ekip açar; anahtarlar sadece `tarla-site/.env` ve Vercel ortam değişkenlerinde.

## Saha görüşmesi
- Bursa İnegöl'de meyve bahçesi ve yonca yetiştiren bir çiftçiyle görüşme: `docs/saha-gorusmesi-yusuf-erim.md`. Öncelik sırası don, hastalık, yağmur, sulama. Don eşiği ürüne, döneme ve bölgeye göre olmalı.

## Benimle nasıl çalış
- Türkçe konuş, kısa ve sade anlat.
- Bir şeyi değiştirmeden önce ne yapacağını söyle.
