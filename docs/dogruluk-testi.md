# Doğruluk testi: don tahmini

**Soru:** Akşam 18.00'de elimizde olan tahminle, o gece don olup olmadığını ne kadar doğru bildik?

**Kısa cevap:** Henüz yeterince iyi değil. Don olan 139 gecenin 81'ini (%58) önceden bildik, 58'ini kaçırdık. Kaçan 58 gecenin hepsi ovadaki iki havalimanı istasyonunda. Üç şehir istasyonunda 44 donun hepsini yakaladık, ama 71 uyarının 27'si boş çıktı.

## Sonuç

5 istasyon, 2024-2026 ilkbaharları (1 Mart - 31 Mayıs), sayılan 1.189 gece. "Gece", bir istasyonun bir gecesidir.

| Eşik | Tahmin | Yakalanan / toplam don | Kaçan don | Boş / toplam uyarı (yanlış alarm) |
|---|---|---|---|---|
| 0 °C | Ham hava tahmini | 59 / 139 (%42) | 80 | 7 / 66 (%11) |
| 0 °C | Bizim sistem | **81 / 139 (%58)** | **58** | **29 / 110 (%26)** |
| -2,2 °C (çiçekteki elma) | Ham hava tahmini | 8 / 35 (%23) | 27 | 5 / 13 (%38) |
| -2,2 °C (çiçekteki elma) | Bizim sistem | **15 / 35 (%43)** | **20** | **18 / 33 (%55)** |

Gecenin en düşük sıcaklığında ortalama hata ikisinde de 1,9 °C. "Bizim sistem", ham tahmine `risk.js`'teki bitki seviyesi düzeltmesini ekler (açık ve rüzgârsız gecede -1,5 °C). İstasyonlara göre bizim sistem:

| İstasyon | Gece | Ham tahminin sapması | 0 °C: yakalanan | 0 °C: boş uyarı | -2,2 °C: yakalanan | -2,2 °C: boş uyarı |
|---|---|---|---|---|---|---|
| Burdur (şehir) | 156 | -0,4 °C | 6 / 6 | 5 / 11 | 2 / 2 | 1 / 3 |
| Isparta (şehir) | 244 | -1,4 °C | 9 / 9 | 14 / 23 | 0 / 0 | 6 / 6 |
| Afyon (şehir) | 245 | -0,8 °C | 29 / 29 | 8 / 37 | 7 / 8 | 9 / 16 |
| Süleyman Demirel Havalimanı (ova) | 272 | +1,6 °C | 28 / 48 | 2 / 30 | 5 / 13 | 2 / 7 |
| Çardak Havalimanı (ova) | 272 | +2,9 °C | 9 / 47 | 0 / 9 | 1 / 12 | 0 / 1 |

**Neden kaçırıyoruz?** Tahmin ovada geceyi fazla ılık gösteriyor. Muhtemel neden, gece ovaya çöken soğuk havayı hava modelinin yakalayamaması; bunu ayrıca sınamadık. Örnek tarlamız da Burdur ovasında, Süleyman Demirel Havalimanı'na yaklaşık 8 km.

**Bitki seviyesi düzeltmesi işe yarıyor mu?** Kanıtlayamadık. 0 °C'de 22 don daha yakaladı, 22 boş uyarı daha verdi; ortalama hata değişmedi. İstasyonlar 2 metreyi ölçer, çiçek yüksekliğinde ölçüm yok; asıl faydası bu veriyle ölçülemez. Yere en yakın ölçüm (çim seviyesi), açık ve rüzgârsız denen gecelerde 2 metreden 2,6 °C, diğer gecelerde 2,2 °C soğuktu. Yere yakın hava gerçekten daha soğuk, ama iki grubun farkı yakın: "yalnızca açık gecede düzelt" kuralını bu ölçüm pek desteklemiyor.

## Yöntem

- **Ölçüm:** NOAA GHCNh saatlik istasyon ölçümleri (NOAA bunu ISD'nin yerine koydu); model verisi yok. Gece, canlı sistemdeki gibi 18.00-10.00. Arada 2 saatten uzun boşluk varsa gece sayılmadı: 1.380 geceden 191'i, Burdur'da 2024'ün tamamı. Boşluk doldurulmadı.
- **Tahmin:** Open-Meteo Previous Runs API, her saat için en az 24 saat önce yayımlanmış değer, canlı sistemle aynı model ayarı. Bulut ve rüzgâr arşivi 19 Ocak 2024'te başlıyor; üç ilkbahar eksiksiz.
- **Hesap:** Canlı sistemin `donHesapla` ve `geceyeKes` fonksiyonları. Eşikler ve kurallar sonuca göre değiştirilmedi.
- **Tekrar:** `node dogruluk/olc.mjs`. Bütün geceler `dogruluk/sonuc.csv` içinde.

## Sınırlar

- Canlı sistem 18.00'de daha taze tahmin kullanıyor; onun sonucu farklı olabilir, ölçmedik.
- Örnek az: 139 don 60, 35 don 21 ayrı tarihte. 35 donun 28'i martta, yani takvimimize göre elma çiçek açmadan önce.
- Saatlik ölçüm en soğuk anı kaçırabilir. İstasyonların en düşük termometresiyle (986 gece) bizim sistem 0 °C'de 90 / 144 (%63), -2,2 °C'de 19 / 50 (%38) yakaladı.
- Havalimanları sıcaklığı çoğunlukla tam derece bildiriyor.

## Kaynak ve lisans

- Ölçüm: Menne ve ark. 2023, [GHCNh](https://doi.org/10.25921/jp3d-3v19), NOAA NCEI, CC0 1.0 (30 Aralık 2026'da indirildi). İstasyon konumları: WMO OSCAR; Çardak: NOAA.
- Tahmin: [Open-Meteo.com](https://open-meteo.com/en/docs/previous-runs-api), CC BY 4.0, ticari olmayan kullanım.
