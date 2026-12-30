// Tanıtım sayfasındaki "Ne kadar tutuyoruz?": docs/dogruluk-testi.md'nin kısa hali. Sayılar elle yazıldı (Türkçe ekler sayıya
// göre değişir); testler/dogruluk-sayilari.test.mjs hepsini dogruluk/sonuc.csv'den yeniden sayıp karşılaştırır.
export const DOGRULUK = {
  giris: 'Don tahminimizi 5 hava istasyonunda, 1.189 gecede sınadık.',
  yerler: [
    { ad: 'Şehirdeki 3 istasyon', don: 44, bilinen: 44, sonuc: '44 donun hepsini bildik' },
    { ad: 'Ovadaki 2 istasyon', don: 95, bilinen: 37, sonuc: '95 donun 37’sini bildik, 58’ini bilemedik' },
  ],
  notlar: [
    'Ovada zayıfız: hava tahmini geceyi fazla ılık gösteriyor. Tarlan ovadaysa uyarı gelmemesi don olmayacak demek değildir.',
    'Boş uyarı da verdik: 110 uyarının 29’unda don olmadı.',
    'Çiçekteki elmanın zarar gördüğü −2,2\u00a0°C’de daha zayıfız: 35 gecenin 15’ini bildik.',
  ],
  kaynak: '2024–2026 ilkbaharları. En az 24 saat önceki tahmin, istasyonun ölçtüğü sıcaklıkla karşılaştırıldı; don, 0 °C ve altıdır. Ölçüm: NOAA GHCNh. Tahmin: Open-Meteo.com (CC BY 4.0).',
}
