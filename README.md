# Verimo

Çiftçiye don, hastalık, yağmur ve sulama riskini önceden söyleyen, kararının nedenini de açıklayan sesli tarla asistanı.

**Canlı:** [tarla-ajani.vercel.app](https://tarla-ajani.vercel.app) · **Telegram:** [@TarlaAjaniBot](https://t.me/TarlaAjaniBot)

![Çiftçi panelinde "Bugün ne yapayım?" kartı ve tarlanın 3D görünümü](docs/ekran/bugun-ne-yapayim.png)

*Örnek tarla (Burdur ovası), 30 Aralık 2026, canlı hava verisi. Tarlanın şekli gerçek, bitkiler temsili.*

## Ne yapar?

- **Bugün ne yapayım?** Don, ilaçlama saati, sulama ve ekim için tek kelimelik karar, saat ve kısa neden. Veri yoksa "Bilmiyorum" yazar.
- **Telegram botu:** Sesli ya da yazılı sorulur: "Bu gece don var mı?", "Ekim yapayım mı?". Yazım hatasını tolere eder; emin değilse hangi geceyi anlattığını söyler.
- **Don uyarısı:** İsteyen çiftçiye riskli gecenin akşamında mesaj atar, ertesi sabah "Don vurdu mu?" diye sorar.
- **3D tarla:** Uydu görüntüsü, bitki sağlığı (NDVI) ve arazi yüksekliği bir arada.
- **Kurum paneli:** Kooperatif, davet koduyla ve onay vererek bağlanan çiftçilerin tarlalarını tek ekranda görür.

## Nasıl çalışır?

1. Çiftçi haritadan tarlasını, ürününü ve dönemini seçer.
2. O noktanın saatlik hava tahmini alınır (Open-Meteo). Uydu görüntüsü Sentinel-2'den, yükseklik Copernicus DEM'den gelir.
3. Kararı dil modeli değil, açık kurallar verir ([`risk.js`](tarla-site/src/risk.js)). Örneğin gecenin en düşük sıcaklığı, ürünün o dönemdeki zarar eşiğiyle karşılaştırılır ([`urunler.js`](tarla-site/src/urunler.js)). Yapay zekâ, sesi yazıya ve yazıyı sese çevirmek için kullanılır.
4. Site ve bot aynı kuralları kullanır; karar cevaplarının altında "Neden?" listesi vardır.

## Ne kadar tutuyor?

Don tahminini 5 hava istasyonunda, 2024-2026 ilkbaharlarından 1.189 gecede sınadık: 139 don gecesinin 81'ini (%58) önceden bildik, 58'ini bilemedik.

| | Bilinen don | Boş çıkan uyarı |
|---|---|---|
| Şehirdeki 3 istasyon | 44 donun 44'ü | 71 uyarının 27'si |
| Ovadaki 2 istasyon | 95 donun 37'si | 39 uyarının 2'si |
| Toplam | 139 donun 81'i | 110 uyarının 29'u |

Çiçekteki elmanın zarar eşiğinde (-2,2 °C) sonuç daha zayıf: 35 gecenin 15'ini bildik. Yöntem ve bütün geceler: [doğruluk testi](docs/dogruluk-testi.md).

## Sınırlar

- **Ovada don kaçabilir.** Bilemediğimiz 58 donun hepsi ovadaki iki istasyonda. Uyarı gelmemesi don olmayacak demek değildir.
- Tarlada ölçüm yok; sıcaklık ve toprak nemi hava modelinden gelir. Hastalık, sulama ve ilaçlama kararlarının doğruluğunu henüz ölçmedik.
- Zarar eşikleri yaklaşıktır, çeşide ve bölgeye göre değişir; ziraat mühendisiyle doğrulanmalıdır.
- Hangi ilacın atılacağını söylemez.
- Otomatik don uyarısı Aralık 2026'da hâlâ deneme aşamasında.

## Çalıştırma

```bash
# Site: http://localhost:5173 (anahtar gerekmez, "Örnek tarlayı göster" düğmesi yeter)
cd tarla-site
npm install
npm run dev

# Testler (depo kökünden)
cd testler
npm install
npm test
```

Kendi tarlanın uydu verisi, bot ve kurum paneli için ayrıca hesap ve anahtar gerekir: [kurulum](docs/kurum-paneli-kurulum.md).

## Kaynaklar

Hava: [Open-Meteo.com](https://open-meteo.com) (CC BY 4.0, ücretsiz API ticari olmayan kullanım içindir). Uydu: Contains modified Copernicus Sentinel data 2026. Yükseklik: Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Tarla sınırları: Fields of The World (CC BY 4.0). Yer adları: © OpenStreetMap. Ölçüm: NOAA GHCNh. 3D modeller: Quaternius ve Kenney (CC0).
