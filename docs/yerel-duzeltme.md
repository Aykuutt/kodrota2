# Yerel düzeltme denemesi

**Soru:** Ham tahmini bir istasyonun geçmiş hatasıyla düzeltirsek donu daha iyi bilir miyiz?

**Kısa cevap:** İstasyonun kendi yerinde evet, başka yerde hayır. Düzeltme aynı istasyonun geçmişinden öğrenilince 0 °C'de yakalanan don 81'den 99'a çıktı (139 donda), boş uyarı 29'dan 9'a indi. Başka istasyondan öğrenilince sonuç bugünkü sistemden iyi olmadı. Çiftçinin tarlasında geçmiş ölçüm olmadığı için bu haliyle canlıya uygun değil. Canlı sistem değiştirilmedi.

## Sonuç

`docs/dogruluk-testi.md`'deki aynı 1.189 gece. Ortalama hata °C, gecenin en düşük sıcaklığı için.

| Tahmin | Ort. hata | 0 °C: yakalanan / don | kaçan | boş / uyarı | -2,2 °C: yakalanan / don | kaçan | boş / uyarı |
|---|---|---|---|---|---|---|---|
| Ham tahmin | 1,87 | 59 / 139 | 80 | 7 / 66 | 8 / 35 | 27 | 5 / 13 |
| **Bugünkü sistem** | 1,90 | 81 / 139 | 58 | 29 / 110 | 15 / 35 | 20 | 18 / 33 |
| Aynı istasyon, a) ortalama sapma | 1,35 | 88 / 139 | 51 | 10 / 98 | 14 / 35 | 21 | 8 / 22 |
| Aynı istasyon, b) regresyon | 1,28 | 99 / 139 | 40 | 9 / 108 | 19 / 35 | 16 | 10 / 29 |
| En yakın başka istasyon, a) ortalama sapma | 2,70 | 57 / 139 | 82 | 44 / 101 | 11 / 35 | 24 | 24 / 35 |
| En yakın başka istasyon, b) regresyon | 2,67 | 60 / 139 | 79 | 43 / 103 | 10 / 35 | 25 | 23 / 33 |
| Diğer dört istasyon, a) ortalama sapma | 2,21 | 65 / 139 | 74 | 25 / 90 | 10 / 35 | 25 | 13 / 23 |
| Diğer dört istasyon, b) regresyon | 2,22 | 59 / 139 | 80 | 23 / 82 | 7 / 35 | 28 | 10 / 17 |

Ölçütümüz, önceden belirlediğimiz gibi, kaçan ile boş uyarının toplamı:

- **Aynı istasyon:** 0 °C'de 87'den 61'e (a) ve 49'a (b), -2,2 °C'de 38'den 29'a (a) ve 26'ya (b) indi. Üç test yılının üçünde de azaldı.
- **Başka istasyon:** 0 °C'de 99-126'ya çıktı, -2,2 °C'de 38'in altına inmedi.

## İstasyon istasyon (düzeltme aynı istasyondan)

| İstasyon | Tahmin | Ort. hata | 0 °C: yakalanan / don | kaçan | boş / uyarı | -2,2 °C: yakalanan / don | kaçan | boş / uyarı |
|---|---|---|---|---|---|---|---|---|
| Burdur | Bugünkü | 1,44 | 6 / 6 | 0 | 5 / 11 | 2 / 2 | 0 | 1 / 3 |
|  | a) | 1,04 | 5 / 6 | 1 | 0 / 5 | 1 / 2 | 1 | 0 / 1 |
|  | b) | 1,17 | 2 / 6 | 4 | 0 / 2 | 0 / 2 | 2 | 0 / 0 |
| Isparta | Bugünkü | 2,19 | 9 / 9 | 0 | 14 / 23 | 0 / 0 | 0 | 6 / 6 |
|  | a) | 1,11 | 5 / 9 | 4 | 0 / 5 | 0 / 0 | 0 | 1 / 1 |
|  | b) | 1,09 | 5 / 9 | 4 | 0 / 5 | 0 / 0 | 0 | 1 / 1 |
| Afyon | Bugünkü | 1,56 | 29 / 29 | 0 | 8 / 37 | 7 / 8 | 1 | 9 / 16 |
|  | a) | 1,10 | 18 / 29 | 11 | 0 / 18 | 3 / 8 | 5 | 0 / 3 |
|  | b) | 1,05 | 24 / 29 | 5 | 2 / 26 | 5 / 8 | 3 | 2 / 7 |
| Süleyman Demirel Hv. | Bugünkü | 1,60 | 28 / 48 | 20 | 2 / 30 | 5 / 13 | 8 | 2 / 7 |
|  | a) | 1,47 | 34 / 48 | 14 | 4 / 38 | 6 / 13 | 7 | 4 / 10 |
|  | b) | 1,45 | 35 / 48 | 13 | 4 / 39 | 8 / 13 | 5 | 4 / 12 |
| Çardak Hv. | Bugünkü | 2,52 | 9 / 47 | 38 | 0 / 9 | 1 / 12 | 11 | 0 / 1 |
|  | a) | 1,84 | 26 / 47 | 21 | 6 / 32 | 4 / 12 | 8 | 3 / 7 |
|  | b) | 1,55 | 33 / 47 | 14 | 3 / 36 | 6 / 12 | 6 | 3 / 9 |

Kazanç ovadaki iki havalimanından geliyor: b yöntemiyle 95 donda yakalanan 37'den 68'e çıktı. Şehirlerde ise bir bedeli var: boş uyarı 27'den 2'ye indi, ama 44 donda kaçan 0'dan 13'e çıktı.

## Bitki seviyesi düzeltmesi üstüne eklenince

| Düzeltme | Ort. hata | 0 °C: kaçan | 0 °C: boş uyarı | -2,2 °C: kaçan | -2,2 °C: boş uyarı |
|---|---|---|---|---|---|
| Aynı istasyon, a) ortalama sapma | 1,35 → 1,44 | 51 → 27 | 10 → 27 | 21 → 11 | 8 → 30 |
| Aynı istasyon, b) regresyon | 1,28 → 1,48 | 40 → 25 | 9 → 26 | 16 → 7 | 10 → 42 |
| En yakın başka istasyon, a) ortalama sapma | 2,70 → 2,78 | 82 → 64 | 44 → 67 | 24 → 19 | 24 → 49 |
| En yakın başka istasyon, b) regresyon | 2,67 → 2,77 | 79 → 64 | 43 → 63 | 25 → 21 | 23 → 46 |
| Diğer dört istasyon, a) ortalama sapma | 2,21 → 2,32 | 74 → 57 | 25 → 49 | 25 → 18 | 13 → 35 |
| Diğer dört istasyon, b) regresyon | 2,22 → 2,35 | 80 → 60 | 23 → 49 | 28 → 20 | 10 → 35 |

Genel olarak iyileşmiyor. Kaçan don hep azalıyor, ama 12 durumun 11'inde boş uyarı en az o kadar artıyor; ortalama hata da hep büyüyor. Tek istisna aynı istasyonda a yöntemi, 0 °C: toplam 61'den 54'e indi. Yine de aynı istasyonda "b + bitki", 0 °C'de bugünkü sistemi iki yönden de geçti: 114 / 139 yakaladı, 140 uyarının 26'sı boştu. Ölçüm 2 metrede olduğu için bitki yüksekliğindeki gerçek fayda burada da ölçülemiyor.

## Tarla ne kadar uzakta ve ne kadar farklı yükseklikte olabilir? Bilmiyoruz

Bir istasyonun düzeltmesini (a) başka istasyona uygulayınca ortalama hata. Kalın: düzeltmesizden iyi.

| Uygulanan yer | Düzeltmesiz | Burdur düzeltmesi | Isparta düzeltmesi | Afyon düzeltmesi | Süleyman Demirel Hv. düzeltmesi | Çardak Hv. düzeltmesi |
|---|---|---|---|---|---|---|
| Burdur | 1,03 | kendisi 1,04 | 1,32 (25 km, 40 m) | 1,04 (115 km, 77 m) | 2,10 (15 km, 88 m) | 3,48 (53 km, 105 m) |
| Isparta | 1,63 | **1,40 (25 km, 40 m)** | kendisi 1,11 | **1,23 (106 km, 37 m)** | 3,05 (19 km, 128 m) | 4,34 (76 km, 145 m) |
| Afyon | 1,18 | **1,06 (115 km, 77 m)** | 1,23 (106 km, 37 m) | kendisi 1,10 | 2,41 (100 km, 165 m) | 3,68 (130 km, 182 m) |
| Süleyman Demirel Hv. | 1,93 | 2,20 (15 km, 88 m) | 3,07 (19 km, 128 m) | 2,48 (100 km, 165 m) | kendisi 1,47 | **1,83 (58 km, 17 m)** |
| Çardak Hv. | 3,12 | 3,47 (53 km, 105 m) | 4,39 (76 km, 145 m) | 3,78 (130 km, 182 m) | **2,11 (58 km, 17 m)** | kendisi 1,84 |

- En yakın çift 15 km ve 88 m; orada düzeltme iki yönde de zarar verdi. Daha yakın çift yok.
- 58 km uzaktaki iki ova istasyonu (17 m fark) birbirini iyileştirdi. Yani uzaklık tek başına belirlemiyor.
- Yükseklik farkı 88 m ve üstü olan altı çiftin hepsinde iki yöntem de zarar verdi. Ama ova istasyonları aynı zamanda en alçak olanlar: farkı yükseklik mi yapıyor, ova olması mı, beş istasyonla ayıramayız.
- Örnek tarlamız Süleyman Demirel Havalimanı'na 8 km uzakta ve 8 m yüksekte. Tarlada ölçüm olmadığı için düzeltmenin orada işe yarayıp yaramayacağını bilmiyoruz.

## Nasıl ölçtük

- Kurallar sonuca bakılmadan sabitlendi, ayar seçilmedi. Hepsi yazıldı, kötü çıkanlar da.
- a) Eğitim gecelerindeki ortalama hata tahmine eklendi. b) En küçük kareler: ham tahmin, açık/rüzgârsız gece, bulut, rüzgâr, ay.
- İki yılla öğrenildi, kalan yıl tahmin edildi, üç yıl için tekrarlandı. Başka istasyondan öğrenirken de test yılı dışarıda kaldı.
- Gecenin bütün saatleri aynı miktar kaydırıldı; bitki seviyesi ve uyarı `risk.js` ile hesaplandı.
- `node dogruluk/yerel-duzeltme.mjs` ile tekrar çalışır. Bütün tablolar `dogruluk/yerel-duzeltme-tablolar.md`, geceler `dogruluk/yerel-duzeltme.csv` içinde.

## Sınırlar

- Burdur'un 2024 verisi sayılmadığı için orada tek yılla öğrenildi; b yöntemi 6 donun yalnızca 2'sini yakaladı.
- Örnek az: 139 don 60, 35 don 21 ayrı tarihte.
- Veri kaynakları, lisanslar ve diğer sınırlar `docs/dogruluk-testi.md` ile aynı.
