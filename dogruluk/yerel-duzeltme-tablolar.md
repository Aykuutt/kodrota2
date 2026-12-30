# Yerel düzeltme denemesi: bütün tablolar

`node dogruluk/yerel-duzeltme.mjs` yazar, elle değiştirilmez. Açıklama: `docs/yerel-duzeltme.md`. Ortalama hata °C, gecenin en düşük sıcaklığı için.

## Bütün istasyonlar (1189 gece)

| Tahmin | Ort. hata | 0 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş | -2,2 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ham tahmin | 1,87 | 59 / 139 | 80 | 7 / 66 | 87 | 8 / 35 | 27 | 5 / 13 | 32 |
| Bugünkü sistem | 1,90 | 81 / 139 | 58 | 29 / 110 | 87 | 15 / 35 | 20 | 18 / 33 | 38 |
| Aynı istasyon, a) ortalama sapma | 1,35 | 88 / 139 | 51 | 10 / 98 | 61 | 14 / 35 | 21 | 8 / 22 | 29 |
| Aynı istasyon, a) ortalama sapma + bitki | 1,44 | 112 / 139 | 27 | 27 / 139 | 54 | 24 / 35 | 11 | 30 / 54 | 41 |
| Aynı istasyon, b) regresyon | 1,28 | 99 / 139 | 40 | 9 / 108 | 49 | 19 / 35 | 16 | 10 / 29 | 26 |
| Aynı istasyon, b) regresyon + bitki | 1,48 | 114 / 139 | 25 | 26 / 140 | 51 | 28 / 35 | 7 | 42 / 70 | 49 |
| En yakın başka istasyon, a) ortalama sapma | 2,70 | 57 / 139 | 82 | 44 / 101 | 126 | 11 / 35 | 24 | 24 / 35 | 48 |
| En yakın başka istasyon, a) ortalama sapma + bitki | 2,78 | 75 / 139 | 64 | 67 / 142 | 131 | 16 / 35 | 19 | 49 / 65 | 68 |
| En yakın başka istasyon, b) regresyon | 2,67 | 60 / 139 | 79 | 43 / 103 | 122 | 10 / 35 | 25 | 23 / 33 | 48 |
| En yakın başka istasyon, b) regresyon + bitki | 2,77 | 75 / 139 | 64 | 63 / 138 | 127 | 14 / 35 | 21 | 46 / 60 | 67 |
| Diğer dört istasyon, a) ortalama sapma | 2,21 | 65 / 139 | 74 | 25 / 90 | 99 | 10 / 35 | 25 | 13 / 23 | 38 |
| Diğer dört istasyon, a) ortalama sapma + bitki | 2,32 | 82 / 139 | 57 | 49 / 131 | 106 | 17 / 35 | 18 | 35 / 52 | 53 |
| Diğer dört istasyon, b) regresyon | 2,22 | 59 / 139 | 80 | 23 / 82 | 103 | 7 / 35 | 28 | 10 / 17 | 38 |
| Diğer dört istasyon, b) regresyon + bitki | 2,35 | 79 / 139 | 60 | 49 / 128 | 109 | 15 / 35 | 20 | 35 / 50 | 55 |

## Burdur (156 gece)

| Tahmin | Ort. hata | 0 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş | -2,2 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ham tahmin | 1,03 | 5 / 6 | 1 | 0 / 5 | 1 | 1 / 2 | 1 | 0 / 1 | 1 |
| Bugünkü sistem | 1,44 | 6 / 6 | 0 | 5 / 11 | 5 | 2 / 2 | 0 | 1 / 3 | 1 |
| Aynı istasyon, a) ortalama sapma | 1,04 | 5 / 6 | 1 | 0 / 5 | 1 | 1 / 2 | 1 | 0 / 1 | 1 |
| Aynı istasyon, a) ortalama sapma + bitki | 1,30 | 6 / 6 | 0 | 3 / 9 | 3 | 2 / 2 | 0 | 0 / 2 | 0 |
| Aynı istasyon, b) regresyon | 1,17 | 2 / 6 | 4 | 0 / 2 | 4 | 0 / 2 | 2 | 0 / 0 | 2 |
| Aynı istasyon, b) regresyon + bitki | 1,39 | 3 / 6 | 3 | 4 / 7 | 7 | 0 / 2 | 2 | 0 / 0 | 2 |
| En yakın başka istasyon, a) ortalama sapma | 2,10 | 6 / 6 | 0 | 8 / 14 | 8 | 2 / 2 | 0 | 3 / 5 | 3 |
| En yakın başka istasyon, a) ortalama sapma + bitki | 2,75 | 6 / 6 | 0 | 16 / 22 | 16 | 2 / 2 | 0 | 5 / 7 | 5 |
| En yakın başka istasyon, b) regresyon | 2,06 | 6 / 6 | 0 | 7 / 13 | 7 | 2 / 2 | 0 | 1 / 3 | 1 |
| En yakın başka istasyon, b) regresyon + bitki | 2,71 | 6 / 6 | 0 | 15 / 21 | 15 | 2 / 2 | 0 | 5 / 7 | 5 |
| Diğer dört istasyon, a) ortalama sapma | 1,36 | 5 / 6 | 1 | 3 / 8 | 4 | 1 / 2 | 1 | 1 / 2 | 2 |
| Diğer dört istasyon, a) ortalama sapma + bitki | 1,96 | 6 / 6 | 0 | 12 / 18 | 12 | 2 / 2 | 0 | 2 / 4 | 2 |
| Diğer dört istasyon, b) regresyon | 1,45 | 5 / 6 | 1 | 2 / 7 | 3 | 1 / 2 | 1 | 0 / 1 | 1 |
| Diğer dört istasyon, b) regresyon + bitki | 2,08 | 5 / 6 | 1 | 11 / 16 | 12 | 2 / 2 | 0 | 1 / 3 | 1 |

## Isparta (244 gece)

| Tahmin | Ort. hata | 0 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş | -2,2 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ham tahmin | 1,63 | 8 / 9 | 1 | 4 / 12 | 5 | 0 / 0 | 0 | 2 / 2 | 2 |
| Bugünkü sistem | 2,19 | 9 / 9 | 0 | 14 / 23 | 14 | 0 / 0 | 0 | 6 / 6 | 6 |
| Aynı istasyon, a) ortalama sapma | 1,11 | 5 / 9 | 4 | 0 / 5 | 4 | 0 / 0 | 0 | 1 / 1 | 1 |
| Aynı istasyon, a) ortalama sapma + bitki | 1,38 | 7 / 9 | 2 | 3 / 10 | 5 | 0 / 0 | 0 | 2 / 2 | 2 |
| Aynı istasyon, b) regresyon | 1,09 | 5 / 9 | 4 | 0 / 5 | 4 | 0 / 0 | 0 | 1 / 1 | 1 |
| Aynı istasyon, b) regresyon + bitki | 1,34 | 7 / 9 | 2 | 1 / 8 | 3 | 0 / 0 | 0 | 1 / 1 | 1 |
| En yakın başka istasyon, a) ortalama sapma | 3,05 | 9 / 9 | 0 | 18 / 27 | 18 | 0 / 0 | 0 | 8 / 8 | 8 |
| En yakın başka istasyon, a) ortalama sapma + bitki | 3,67 | 9 / 9 | 0 | 25 / 34 | 25 | 0 / 0 | 0 | 19 / 19 | 19 |
| En yakın başka istasyon, b) regresyon | 3,06 | 9 / 9 | 0 | 20 / 29 | 20 | 0 / 0 | 0 | 8 / 8 | 8 |
| En yakın başka istasyon, b) regresyon + bitki | 3,67 | 9 / 9 | 0 | 26 / 35 | 26 | 0 / 0 | 0 | 20 / 20 | 20 |
| Diğer dört istasyon, a) ortalama sapma | 2,51 | 9 / 9 | 0 | 14 / 23 | 14 | 0 / 0 | 0 | 5 / 5 | 5 |
| Diğer dört istasyon, a) ortalama sapma + bitki | 3,12 | 9 / 9 | 0 | 22 / 31 | 22 | 0 / 0 | 0 | 13 / 13 | 13 |
| Diğer dört istasyon, b) regresyon | 2,48 | 8 / 9 | 1 | 13 / 21 | 14 | 0 / 0 | 0 | 5 / 5 | 5 |
| Diğer dört istasyon, b) regresyon + bitki | 3,10 | 8 / 9 | 1 | 22 / 30 | 23 | 0 / 0 | 0 | 15 / 15 | 15 |

## Süleyman Demirel Hv. (272 gece)

| Tahmin | Ort. hata | 0 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş | -2,2 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ham tahmin | 1,93 | 14 / 48 | 34 | 0 / 14 | 34 | 0 / 13 | 13 | 1 / 1 | 14 |
| Bugünkü sistem | 1,60 | 28 / 48 | 20 | 2 / 30 | 22 | 5 / 13 | 8 | 2 / 7 | 10 |
| Aynı istasyon, a) ortalama sapma | 1,47 | 34 / 48 | 14 | 4 / 38 | 18 | 6 / 13 | 7 | 4 / 10 | 11 |
| Aynı istasyon, a) ortalama sapma + bitki | 1,50 | 38 / 48 | 10 | 10 / 48 | 20 | 12 / 13 | 1 | 13 / 25 | 14 |
| Aynı istasyon, b) regresyon | 1,45 | 35 / 48 | 13 | 4 / 39 | 17 | 8 / 13 | 5 | 4 / 12 | 9 |
| Aynı istasyon, b) regresyon + bitki | 1,62 | 37 / 48 | 11 | 8 / 45 | 19 | 12 / 13 | 1 | 16 / 28 | 17 |
| En yakın başka istasyon, a) ortalama sapma | 2,20 | 10 / 48 | 38 | 0 / 10 | 38 | 0 / 13 | 13 | 1 / 1 | 14 |
| En yakın başka istasyon, a) ortalama sapma + bitki | 1,79 | 25 / 48 | 23 | 1 / 26 | 24 | 5 / 13 | 8 | 1 / 6 | 9 |
| En yakın başka istasyon, b) regresyon | 2,24 | 12 / 48 | 36 | 0 / 12 | 36 | 0 / 13 | 13 | 0 / 0 | 13 |
| En yakın başka istasyon, b) regresyon + bitki | 1,86 | 23 / 48 | 25 | 0 / 23 | 25 | 4 / 13 | 9 | 0 / 4 | 9 |
| Diğer dört istasyon, a) ortalama sapma | 1,81 | 17 / 48 | 31 | 0 / 17 | 31 | 0 / 13 | 13 | 1 / 1 | 14 |
| Diğer dört istasyon, a) ortalama sapma + bitki | 1,53 | 30 / 48 | 18 | 2 / 32 | 20 | 6 / 13 | 7 | 2 / 8 | 9 |
| Diğer dört istasyon, b) regresyon | 1,83 | 16 / 48 | 32 | 0 / 16 | 32 | 0 / 13 | 13 | 0 / 0 | 13 |
| Diğer dört istasyon, b) regresyon + bitki | 1,60 | 29 / 48 | 19 | 3 / 32 | 22 | 7 / 13 | 6 | 1 / 8 | 7 |

## Çardak Hv. (272 gece)

| Tahmin | Ort. hata | 0 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş | -2,2 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ham tahmin | 3,12 | 5 / 47 | 42 | 0 / 5 | 42 | 1 / 12 | 11 | 0 / 1 | 11 |
| Bugünkü sistem | 2,52 | 9 / 47 | 38 | 0 / 9 | 38 | 1 / 12 | 11 | 0 / 1 | 11 |
| Aynı istasyon, a) ortalama sapma | 1,84 | 26 / 47 | 21 | 6 / 32 | 27 | 4 / 12 | 8 | 3 / 7 | 11 |
| Aynı istasyon, a) ortalama sapma + bitki | 1,66 | 36 / 47 | 11 | 8 / 44 | 19 | 6 / 12 | 6 | 9 / 15 | 15 |
| Aynı istasyon, b) regresyon | 1,55 | 33 / 47 | 14 | 3 / 36 | 17 | 6 / 12 | 6 | 3 / 9 | 9 |
| Aynı istasyon, b) regresyon + bitki | 1,74 | 39 / 47 | 8 | 7 / 46 | 15 | 10 / 12 | 2 | 14 / 24 | 16 |
| En yakın başka istasyon, a) ortalama sapma | 3,47 | 3 / 47 | 44 | 0 / 3 | 44 | 1 / 12 | 11 | 0 / 1 | 11 |
| En yakın başka istasyon, a) ortalama sapma + bitki | 2,84 | 6 / 47 | 41 | 0 / 6 | 41 | 1 / 12 | 11 | 0 / 1 | 11 |
| En yakın başka istasyon, b) regresyon | 3,39 | 4 / 47 | 43 | 0 / 4 | 43 | 1 / 12 | 11 | 0 / 1 | 11 |
| En yakın başka istasyon, b) regresyon + bitki | 2,77 | 8 / 47 | 39 | 0 / 8 | 39 | 1 / 12 | 11 | 0 / 1 | 11 |
| Diğer dört istasyon, a) ortalama sapma | 3,26 | 5 / 47 | 42 | 0 / 5 | 42 | 1 / 12 | 11 | 0 / 1 | 11 |
| Diğer dört istasyon, a) ortalama sapma + bitki | 2,64 | 8 / 47 | 39 | 0 / 8 | 39 | 1 / 12 | 11 | 0 / 1 | 11 |
| Diğer dört istasyon, b) regresyon | 3,20 | 3 / 47 | 44 | 0 / 3 | 44 | 1 / 12 | 11 | 0 / 1 | 11 |
| Diğer dört istasyon, b) regresyon + bitki | 2,61 | 10 / 47 | 37 | 0 / 10 | 37 | 1 / 12 | 11 | 0 / 1 | 11 |

## Afyon (245 gece)

| Tahmin | Ort. hata | 0 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş | -2,2 °C: yakalanan / don | kaçan | boş / uyarı | kaçan + boş |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ham tahmin | 1,18 | 27 / 29 | 2 | 3 / 30 | 5 | 6 / 8 | 2 | 2 / 8 | 4 |
| Bugünkü sistem | 1,56 | 29 / 29 | 0 | 8 / 37 | 8 | 7 / 8 | 1 | 9 / 16 | 10 |
| Aynı istasyon, a) ortalama sapma | 1,10 | 18 / 29 | 11 | 0 / 18 | 11 | 3 / 8 | 5 | 0 / 3 | 5 |
| Aynı istasyon, a) ortalama sapma + bitki | 1,25 | 25 / 29 | 4 | 3 / 28 | 7 | 4 / 8 | 4 | 6 / 10 | 10 |
| Aynı istasyon, b) regresyon | 1,05 | 24 / 29 | 5 | 2 / 26 | 7 | 5 / 8 | 3 | 2 / 7 | 5 |
| Aynı istasyon, b) regresyon + bitki | 1,24 | 28 / 29 | 1 | 6 / 34 | 7 | 6 / 8 | 2 | 11 / 17 | 13 |
| En yakın başka istasyon, a) ortalama sapma | 2,41 | 29 / 29 | 0 | 18 / 47 | 18 | 8 / 8 | 0 | 12 / 20 | 12 |
| En yakın başka istasyon, a) ortalama sapma + bitki | 2,97 | 29 / 29 | 0 | 25 / 54 | 25 | 8 / 8 | 0 | 24 / 32 | 24 |
| En yakın başka istasyon, b) regresyon | 2,33 | 29 / 29 | 0 | 16 / 45 | 16 | 7 / 8 | 1 | 14 / 21 | 15 |
| En yakın başka istasyon, b) regresyon + bitki | 2,90 | 29 / 29 | 0 | 22 / 51 | 22 | 7 / 8 | 1 | 21 / 28 | 22 |
| Diğer dört istasyon, a) ortalama sapma | 1,75 | 29 / 29 | 0 | 8 / 37 | 8 | 8 / 8 | 0 | 6 / 14 | 6 |
| Diğer dört istasyon, a) ortalama sapma + bitki | 2,28 | 29 / 29 | 0 | 13 / 42 | 13 | 8 / 8 | 0 | 18 / 26 | 18 |
| Diğer dört istasyon, b) regresyon | 1,80 | 27 / 29 | 2 | 8 / 35 | 10 | 5 / 8 | 3 | 5 / 10 | 8 |
| Diğer dört istasyon, b) regresyon + bitki | 2,33 | 27 / 29 | 2 | 13 / 40 | 15 | 5 / 8 | 3 | 18 / 23 | 21 |

## Test yılına göre kaçan + boş uyarı

| Tahmin | 0 °C: 2024 | 0 °C: 2025 | 0 °C: 2026 | -2,2 °C: 2024 | -2,2 °C: 2025 | -2,2 °C: 2026 |
| --- | --- | --- | --- | --- | --- | --- |
| Ham tahmin | 19 | 33 | 35 | 7 | 13 | 12 |
| Bugünkü sistem | 20 | 30 | 37 | 8 | 16 | 14 |
| Aynı istasyon, a) ortalama sapma | 19 | 25 | 17 | 6 | 15 | 8 |
| Aynı istasyon, a) ortalama sapma + bitki | 16 | 17 | 21 | 6 | 21 | 14 |
| Aynı istasyon, b) regresyon | 14 | 22 | 13 | 5 | 12 | 9 |
| Aynı istasyon, b) regresyon + bitki | 13 | 17 | 21 | 10 | 20 | 19 |
| En yakın başka istasyon, a) ortalama sapma | 34 | 43 | 49 | 10 | 22 | 16 |
| En yakın başka istasyon, a) ortalama sapma + bitki | 34 | 46 | 51 | 18 | 29 | 21 |
| En yakın başka istasyon, b) regresyon | 33 | 46 | 43 | 14 | 18 | 16 |
| En yakın başka istasyon, b) regresyon + bitki | 32 | 50 | 45 | 19 | 28 | 20 |
| Diğer dört istasyon, a) ortalama sapma | 23 | 38 | 38 | 8 | 17 | 13 |
| Diğer dört istasyon, a) ortalama sapma + bitki | 24 | 42 | 40 | 14 | 22 | 17 |
| Diğer dört istasyon, b) regresyon | 25 | 41 | 37 | 9 | 16 | 13 |
| Diğer dört istasyon, b) regresyon + bitki | 27 | 41 | 41 | 15 | 23 | 17 |

## Bir istasyonun düzeltmesi başka istasyonda, a) ortalama sapma: ortalama hata

| Uygulanan yer | Düzeltmesiz | Burdur düzeltmesi | Isparta düzeltmesi | Süleyman Demirel Hv. düzeltmesi | Çardak Hv. düzeltmesi | Afyon düzeltmesi |
| --- | --- | --- | --- | --- | --- | --- |
| Burdur | 1,03 | 1,04 (0 km, 0 m) | 1,32 (25 km, 40 m) | 2,10 (15 km, 88 m) | 3,48 (53 km, 105 m) | 1,04 (115 km, 77 m) |
| Isparta | 1,63 | 1,40 (25 km, 40 m) | 1,11 (0 km, 0 m) | 3,05 (19 km, 128 m) | 4,34 (76 km, 145 m) | 1,23 (106 km, 37 m) |
| Süleyman Demirel Hv. | 1,93 | 2,20 (15 km, 88 m) | 3,07 (19 km, 128 m) | 1,47 (0 km, 0 m) | 1,83 (58 km, 17 m) | 2,48 (100 km, 165 m) |
| Çardak Hv. | 3,12 | 3,47 (53 km, 105 m) | 4,39 (76 km, 145 m) | 2,11 (58 km, 17 m) | 1,84 (0 km, 0 m) | 3,78 (130 km, 182 m) |
| Afyon | 1,18 | 1,06 (115 km, 77 m) | 1,23 (106 km, 37 m) | 2,41 (100 km, 165 m) | 3,68 (130 km, 182 m) | 1,10 (0 km, 0 m) |

## Bir istasyonun düzeltmesi başka istasyonda, b) regresyon: ortalama hata

| Uygulanan yer | Düzeltmesiz | Burdur düzeltmesi | Isparta düzeltmesi | Süleyman Demirel Hv. düzeltmesi | Çardak Hv. düzeltmesi | Afyon düzeltmesi |
| --- | --- | --- | --- | --- | --- | --- |
| Burdur | 1,03 | 1,17 (0 km, 0 m) | 1,38 (25 km, 40 m) | 2,06 (15 km, 88 m) | 3,18 (53 km, 105 m) | 1,08 (115 km, 77 m) |
| Isparta | 1,63 | 1,45 (25 km, 40 m) | 1,09 (0 km, 0 m) | 3,06 (19 km, 128 m) | 4,16 (76 km, 145 m) | 1,28 (106 km, 37 m) |
| Süleyman Demirel Hv. | 1,93 | 2,24 (15 km, 88 m) | 3,06 (19 km, 128 m) | 1,45 (0 km, 0 m) | 1,69 (58 km, 17 m) | 2,50 (100 km, 165 m) |
| Çardak Hv. | 3,12 | 3,39 (53 km, 105 m) | 4,28 (76 km, 145 m) | 1,88 (58 km, 17 m) | 1,55 (0 km, 0 m) | 3,91 (130 km, 182 m) |
| Afyon | 1,18 | 1,20 (115 km, 77 m) | 1,30 (106 km, 37 m) | 2,33 (100 km, 165 m) | 3,45 (130 km, 182 m) | 1,05 (0 km, 0 m) |
