# Don eşikleri: kaynak tablosu

`tarla-site/src/urunler.js` dosyasındaki her don eşiği için kaynağı açıp okuduk: sayı orada gerçekten yazıyor mu? Tarih: 30 Aralık 2026. **Hiçbir eşik değiştirilmedi.**

- **%10 eşiği:** zararın başladığı sıcaklık. Don uyarısını bu başlatır.
- **%90 eşiği:** ağır zarar. Ekranda "Yüksek" ile "Çok yüksek" arasındaki sınırdır.

## Kısa sonuç

5 üründe 37 sayı var.

| Sonuç | Kaç sayı | Anlamı |
|---|---|---|
| Var | 21 | Kaynakta aynı ürün ve dönem için aynı sayı yazıyor (en çok 0,2 °C yuvarlama farkıyla). 12'si kodda adı geçen kaynakta, 9'u sonradan bulduğumuz bir kaynakta. |
| Farklı | 3 | Kodda adı geçen kaynakta başka bir sayı yazıyor. |
| Doğrulanamadı | 13 | Bu ürün ve dönem için bu sayıyı veren kaynak bulamadık. 5'inde sayı bir kaynakta var ama başka bir şeyi anlatıyor. |

- En sağlam ürün elma (11 sayının 9'u var), en zayıf ürün şeker pancarı (6 sayının 1'i var).
- Kodda 19 sayının kaynağı yalnızca "genel tarım yayım kaynakları". Bunların 8'ine adı belli bir kaynak bulduk, 11'i doğrulanamadı.

## Önce bunlara bakılmalı

1. **Tomurcuk uyanması eşiği geç kalabilir.** Elmadaki -7,8 ve kirazdaki -3,9 yalnızca tomurcuğun ucunun yeşerdiği an için. Aynı WSU tablolarında tomurcuk açıldıkça eşik yükseliyor: elmada önce -5,0, sonra -2,8; kirazda önce -3,3, sonra -2,8. Biz bütün dönem için ilk sayıyı kullanıyoruz. Meteoroloji'nin (MGM) eşiği ikisinde de -2. İki örnek (ikisi de kodla, düz bir tarla için denendi):
   - Elma: tomurcukları salkım halinde belirmiş ağaçta, açık ve sakin bir gecede -4 °C beklense ekranda "Düşük" yazıyor.
   - Kiraz: 31 Mart 2014'te Uluborlu'da en düşük -3,4 °C ölçüldü; 0900 Ziraat'ta patlayan tomurcukların ve ilk çiçeklerin %90'ı zarar gördü ([Karamürsel ve ark. 2021][karamursel]). Aynı sıcaklıkta bizim sistem açık ve sakin gecede uyarır, bulutlu ya da rüzgârlı gecede uyarmaz.
2. **Kirazın kış eşiği (-15) de geç kalabilir.** Isparta'da Ocak 2013'te sıcaklık -12 °C'ye indi, 0900 Ziraat tomurcuklarının bölgeye göre %14 ile %57'si zarar gördü ([Erdem ve ark. 2016][erdem]).
3. **Meyve tutumunda MGM daha temkinli:** MGM -1, biz -2,2.
4. **Kirazın üç %90 sayısı kaynağına uymuyor.** Kaynakta -8,9 yerine -10,0; -2,8 ve -2,5 yerine -3,9 yazıyor. Bizimkiler daha temkinli. Uyarının gidip gitmemesi değişmiyor; yalnızca "Çok yüksek" yazısı ve "önlem yetmeyebilir" uyarısı daha erken çıkıyor.
5. **İki yerde sayı başka bir şeyi anlatıyor.** Yoncanın kış eşiği (-15) kaynakta toprak sıcaklığı; biz hava sıcaklığıyla karşılaştırıyoruz. Şeker pancarının hasat eşikleri kaynakta sökülmüş pancar için; topraktaki pancar donsa da genelde zarar görmüyor.

## Tablolar

"Kaynakta var mı?" sütununda ilk söz %10, ikinci söz %90 eşiği içindir.

### Elma

| Dönem | Eşiğimiz (%10 / %90) | Kaynakta var mı? | Kaynak ve orada yazan | MGM eşiği |
|---|---|---|---|---|
| Kış uykusu | -15 / yok | **Doğrulanamadı** | [MGM makalesi][mgm]: -15 °C'den sonra ağacın gövde ve kabuğu çatlamaya başlar. Tomurcuk için değil. Kanada'da kış ortasında tomurcukların yarısı ancak -28 ile -32 °C arasında zarar gördü ([Perennia 2023][perennia]). | yok |
| Tomurcuk uyanması | -7,8 / -12,2 | Var / var | [WSU EB0913][wsu-elma]: "yeşil uç" aşaması. Sonraki aşamalar: yarım inç yeşil -5,0, sıkı salkım -2,8. | -2 |
| Pembe tomurcuk | -2,2 / -4,4 | Var / var | [WSU EB0913][wsu-elma]: "ilk pembe" aşaması. | yok |
| Çiçeklenme | -2,2 / -3,9 | Var / var | [WSU EB0913][wsu-elma]: "tam çiçek" aşaması. [Bakanlığın elma kitabı][bak-elma]: açmış çiçek -2,2 ile -2,3 °C'ye dayanır. | -2 |
| Meyve tutumu | -2,2 / -3,9 | Var / var | [WSU EB0913][wsu-elma]: "çiçek sonrası" aşaması. [Bakanlığın elma kitabı][bak-elma]: küçük meyve -1,1 ile -2,2 °C'ye dayanır. | -1 |
| Meyve gelişimi | -2 / -4 | Var / **doğrulanamadı** | [Penn State][psu]: elma -1,9 ile -2,2 °C arasında donmaya başlar (hasat zamanı). -4 için kaynak bulamadık. | yok |

### Kiraz

| Dönem | Eşiğimiz (%10 / %90) | Kaynakta var mı? | Kaynak ve orada yazan | MGM eşiği |
|---|---|---|---|---|
| Kış uykusu | -15 / yok | **Doğrulanamadı** | [MGM makalesi][mgm]: elmadaki cümlenin aynısı, gövde ve kabuk için. Isparta'da tomurcuklar -12 °C'de zarar gördü ([Erdem ve ark. 2016][erdem]). | yok |
| Tomurcuk uyanması | -3,9 / -8,9 | Var / **farklı** | [WSU EB1128][wsu-kiraz]: "yeşil uç" aşaması -3,9 / **-10,0**. Sonraki aşamalar: sıkı salkım -3,3, ilk beyaz -2,8. | -2 |
| Çiçeklenme | -2,2 / -2,8 | Var / **farklı** | [WSU EB1128][wsu-kiraz]: "tam çiçek" aşaması -2,2 / **-3,9**. [Bakanlığın kiraz kitabı][bak-kiraz]: çiçekte sıcaklık uzun süre -2 ile -4 °C'nin altına inmemeli. | -2 |
| Meyve tutumu | -2,2 / -2,5 | Var / **farklı** | [WSU EB1128][wsu-kiraz]: "çiçek sonrası" aşaması -2,2 / **-3,9**. [KOP kiraz rehberi][kop]: küçük meyve -1,1 °C'de donar. | -1 |
| Meyve gelişimi | -2 / -4 | Var / **doğrulanamadı** | [FAO][fao], Tablo 4.4: toplanmış tatlı kiraz en erken -2,1 °C'de donar. -4 için kaynak bulamadık. | yok |

### Zeytin

MGM zeytin için tek eşik veriyor: -1.

| Dönem | Eşiğimiz (%10 / %90) | Kaynakta var mı? | Kaynak ve orada yazan |
|---|---|---|---|
| Kış dinlenmesi | -7 / -10 | Var / var | -7 MGM makalesinde yok, [Bakanlığın zeytin kitabında][bak-zeytin] var: ağacın dayanabildiği en düşük sıcaklık -7 °C. -10: [MGM makalesi][mgm], ağaç en fazla 1-2 saatte ölür. |
| Sürgün ve çiçek | -2 / -4 | Var / var | [Petruccelli ve ark. 2022][petruccelli]: yaprak -2 ile -3 °C'de zarar görür; ilkbaharda -3 ile -4 °C'nin altı çiçeğe ciddi zarar verir. Çiçek daha hassas olabilir: İtalya'da en düşük -0,7 °C ölçülen yerde çiçek salkımları zarar gördü ([OlivoNews 2024][olivonews]). |
| Meyve gelişimi | -2 / -5 | **Doğrulanamadı** / **doğrulanamadı** | En yakın bulduklarımız: taze zeytin en erken -1,4 °C'de donar ([FAO][fao], Tablo 4.4); hasattan önce -0,4 ile -3 °C arası taneyi buruşturur ya da dondurur ([Petruccelli ve ark. 2022][petruccelli]). |

### Yonca

MGM listesinde yonca yok.

| Dönem | Eşiğimiz (%10 / %90) | Kaynakta var mı? | Kaynak ve orada yazan |
|---|---|---|---|
| Kış dinlenmesi | -15 / yok | **Doğrulanamadı** | Sayı var ama toprak sıcaklığı için: uykudaki kök boğazı -12 ile -15 °C toprağa dayanır ([Iowa State 2017][isu]). |
| İlkbahar sürgünü | -2 / -4,5 | Var / var | [Kentucky AGR-236][uky]: -2,2 °C'nin altında yapraklar etkilenebilir. [Wisconsin 2017][uw]: -4,4 °C ve altında 4 saat, büyüme noktasını dondurur. |
| Büyüme / biçim | -3 / -6 | Var / **doğrulanamadı** | [Kentucky AGR-236][uky]: -2,8 ile -3,3 °C arası orta zarar, -3,3 °C'nin altı ağır zarar. -6 için kaynak bulamadık; ağır zarar daha erken başlıyor. |

### Şeker pancarı

MGM'nin çimlenme eşiği -7. Bizim fide eşiğimiz daha temkinli.

| Dönem | Eşiğimiz (%10 / %90) | Kaynakta var mı? | Kaynak ve orada yazan |
|---|---|---|---|
| Tarla boş (ekim öncesi) | yok | Gerekmiyor | Tarlada zarar görecek bitki yok. |
| Fide (ilk yapraklar) | -1,5 / -3 | **Doğrulanamadı** / var | [Bitki Koruma 2015][entofito]: fide toprağı deldiği anda -3 °C'de çok zarar görür, sonra -5 °C'ye dayanır. Kaynaklar çelişiyor: [Nebraska G2045][unl] "-2 °C ve altına hassas" diyor; [Eskişehir Osmangazi Üniversitesi][ogu] denemesinde -3 °C'de fide ölmedi, kritik sıcaklık -5 °C çıktı. |
| Gelişme | -3 / -6 | **Doğrulanamadı** / **doğrulanamadı** | Bu dönem için derece veren kaynak bulamadık. En yakın: 3-4 yapraklı bitki -10 °C'de tamamen ölür ([Sugar Tech 2024][sugartech]). |
| Hasat dönemi | -3 / -5 | **Doğrulanamadı** / **doğrulanamadı** | Sayılar var ama sökülüp bekletilen pancar için ([agrarheute 2024][agrarheute]). Topraktaki pancar tamamen donsa da genelde zarar görmez ([DZZ 2020][dzz]). |

## Okurken dikkat

- WSU sayıları Red Delicious elma ve Bing kiraz için. Türkiye'deki çeşitlerde farklı olabilir.
- Yalnızca WSU ve FAO yüzde veriyor. Zeytin, yonca ve pancar kaynakları "hafif" ya da "ağır zarar" diyor; bunları %10 ve %90'a biz eşledik.
- FAO'ya göre bu tür sayılar soğuk odada ölçülüyor; tarlada biraz daha yüksek eşik kullanılmalı.
- MGM de makalesinde eşiklerin Türkiye koşullarında araştırılması gerektiğini yazıyor.
- "MGM eşiği", 30 Aralık 2026'da [MGM Zirai Don Uyarı Sistemi][zdus] sayfasının bitki listesinden okundu. Sonuç ekranı o gün hata verdi. MGM yüzde vermiyor.
- Şeker pancarı için Bakanlık ya da şeker enstitüsü kaynağı bulamadık.

## Ziraat mühendisine sorular

1. Tomurcuk uyanması tek eşikle mi kalsın, aşamalara mı bölünsün? (Bizde elma -7,8, kiraz -3,9; MGM'de ikisi de -2)
2. 0900 Ziraat kirazda patlayan tomurcuk kaç derecede zarar görmeye başlar?
3. Kış uykusundaki elma ve kiraz tomurcuğu kaç derecede zarar görür? (Bizde ikisi de -15)
4. Çiçekten sonraki küçük elma ve kiraz için eşik -1 mi, -2,2 mi olmalı?
5. Zeytinde çiçek ve hasat öncesi tane kaç derecede zarar görür? (Bizde ikisi de -2)
6. Yoncada biçimden sonraki taze sürgün kaç derecede zarar görür? (Bizde -3) Kışın hava sıcaklığına mı, toprak sıcaklığına mı bakmalıyız?
7. Şeker pancarında çıkış anı, çenek yaprak ve 4 yapraktan sonrası için eşikler ne olmalı? (Bizde fide -1,5, gelişme -3)
8. Henüz sökülmemiş pancar için don uyarısı gerekir mi, yoksa yalnızca sökülüp bekleyen pancar için mi?

## Kaynakların tam adı

- [WSU EB0913][wsu-elma]: Ballard, Proebsting, Tukey. *Critical Temperatures for Blossom Buds: Apples.* Washington State University, 1981 (1998 baskısı).
- [WSU EB1128][wsu-kiraz]: Ballard, Proebsting, Tukey. *Critical Temperatures for Blossom Buds: Cherries.* Washington State University, 1982 (1997 baskısı).
- [MGM makalesi][mgm]: Şimşek, Nadaroğlu, Ayvacı. *Zirai Don Uyarı Sistemi.* Meteoroloji Genel Müdürlüğü.
- [MGM Zirai Don Uyarı Sistemi][zdus]: Meteoroloji'nin çalışan sistemi.
- Bakanlığın [elma][bak-elma], [kiraz][bak-kiraz] ve [zeytin][bak-zeytin] kitapları: Gıda ve Kontrol Genel Müdürlüğü, Çiftçi Eğitim Serisi.
- [Karamürsel ve ark. 2021][karamursel]: "Eğirdir Gölü Havzası'nda Yetiştirilen Bazı Sert Çekirdekli Meyve Türlerinde İlkbahar Donlarının Zarar Düzeyinin Tespiti". *Meyve Bilimi* 8(1), 17-22.
- [Erdem ve ark. 2016][erdem]: "Kayısı ve Kiraz Çiçek Tomurcukları Üzerine Kış Donlarının Etkileri". *Meyve Bilimi* 3(1), 45-50.
- [KOP kiraz rehberi][kop]: *Üretici Rehberi: Kiraz* (konyadayatirim.gov.tr).
- [FAO][fao]: Snyder, de Melo-Abreu. *Frost Protection: fundamentals, practice and economics*, 4. bölüm, 2005.
- [Penn State][psu]: *Fruit Harvest: Handling of Frozen Apples.*
- [Perennia 2023][perennia]: Willick. *Winter 2023 Apple Post Freeze Report.* Kanada.
- [Petruccelli ve ark. 2022][petruccelli]: "Cold Stress, Freezing Adaptation, Varietal Susceptibility of Olea europaea L.: A Review". *Plants* 11(10), 1367.
- [OlivoNews 2024][olivonews]: "Returns of cold in spring: damage to olive inflorescences". Marche, İtalya.
- [Kentucky AGR-236][uky]: Teutsch ve ark. *Managing Frost Damaged Alfalfa Stands.* University of Kentucky.
- [Wisconsin 2017][uw]: *Frosted alfalfa.* University of Wisconsin.
- [Iowa State 2017][isu]: *Plan to Scout Alfalfa Stands for Winter Survival.*
- [Bitki Koruma 2015][entofito]: *Şeker Pancarı Fizyolojik Hastalıkları* (entofito.com).
- [Nebraska G2045][unl]: Harveson, Yonts. *Abiotic Diseases of Sugarbeets in Nebraska.*
- [Eskişehir Osmangazi Üniversitesi][ogu]: çimlenme sonrası dönemde pancar çeşitlerinin don denemesi (2021).
- [Sugar Tech 2024][sugartech]: "Evaluation of Frost Tolerance in Sugar Beet Cultivars During Early Growth Stages".
- [agrarheute 2024][agrarheute] ve [DZZ 2020][dzz]: Almanca tarım yayınları, pancarda hasat ve don.

Açamadığımız iki yerli kaynak: Meyvecilik Araştırma Enstitüsü'nün (Eğirdir, Isparta) elma ve kiraz don zararı broşürleri. Bakanlık sitesinden kalkmış; enstitüden istenebilir.

[wsu-elma]: https://s3.wp.wsu.edu/uploads/sites/2071/2013/12/critical-temp-bud-apples-eb0913.pdf
[wsu-kiraz]: https://s3.wp.wsu.edu/uploads/sites/2071/2013/12/critical-temp-bud-cherries-eb1128e.pdf
[mgm]: https://www.mgm.gov.tr/FILES/genel/makale/ziraidon.pdf
[zdus]: https://zdus.mgm.gov.tr/
[bak-elma]: https://www.tarimorman.gov.tr/GKGM/Belgeler/Uretici_Bilgi_Kosesi/Dokumanlar/elma.pdf
[bak-kiraz]: https://www.tarimorman.gov.tr/GKGM/Belgeler/Uretici_Bilgi_Kosesi/Dokumanlar/kiraz.pdf
[bak-zeytin]: https://www.tarimorman.gov.tr/GKGM/Belgeler/Uretici_Bilgi_Kosesi/Dokumanlar/zeytin.pdf
[karamursel]: https://dergipark.org.tr/en/download/article-file/1784867
[erdem]: https://dergipark.org.tr/tr/download/article-file/182861
[kop]: https://www.konyadayatirim.gov.tr/assets/upload/dosyalar/kiraz-uretici-rehberi-kop.pdf
[fao]: https://www.fao.org/4/y7223e/y7223e0a.htm
[psu]: https://extension.psu.edu/fruit-harvest-handling-of-frozen-apples
[perennia]: https://www.perennia.ca/wp-content/uploads/2023/06/Post-freeze-report-Ian-WIllick_2023-05-31.pdf
[petruccelli]: https://www.mdpi.com/2223-7747/11/10/1367
[olivonews]: https://olivonews.it/en/infiorescenze-olivo/
[uky]: https://publications.ca.uky.edu/sites/publications.ca.uky.edu/files/AGR236.pdf
[uw]: https://cropsandsoils.extension.wisc.edu/articles/frosted-alfalfa
[isu]: https://crops.extension.iastate.edu/cropnews/2017/03/plan-scout-alfalfa-stands-winter-survival
[entofito]: https://www.entofito.com/seker-pancari-fizyolojik-hastaliklari/
[unl]: https://extensionpubs.unl.edu/publication/g2045/2011/html/view
[ogu]: https://avesis.ogu.edu.tr/yayin/45dfd74c-a530-4c91-95ba-9982e0bdf803/cimlenme-sonrasi-buyume-doneminde-dusuk-sicaklik-stresine-toleransli-seker-pancari-beta-vulgaris-l-cesitlerinin-belirlenmesi
[sugartech]: https://link.springer.com/article/10.1007/s12355-024-01398-w
[agrarheute]: https://www.agrarheute.com/pflanze/achtung-ernte-zuckerrueben-frost-droht-naechste-woche-628459
[dzz]: https://www.dzz-online.de/dzz/aktuelles/332.Kampagne-2020.html
