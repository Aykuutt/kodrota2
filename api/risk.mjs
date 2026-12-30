// Vercel fonksiyonu: GET /api/risk?kod=<telegram kodu>&soru=<çiftçinin sorusu>
// Telegram botu (n8n) bunu çağırır. Sitedeki kuralların aynısı (tarla-site/src/risk.js) sunucuda çalışır.
// Dönüş: { konu, yazi, ses } -> yazi Telegram mesajı, ses Piper'a okutulacak metin.
// Dil modeli kullanılmaz: cevap tamamen o tarlanın gerçek verisinden ve açıklanabilir kurallardan gelir.

import { coz } from '../tarla-site/src/telegramKodu.js'
import { havaGetir, riskleriHesapla, donHesapla, ilacAraliklari, ekimKarari, SEVIYE_ADI, yagisTuru } from '../tarla-site/src/risk.js'
import { URUNLER, PASIF, varsayilanProfil } from '../tarla-site/src/urunler.js'
import { gunEkle, araligaKes, buGece, GECE_BITIS } from '../sunucu/gece.mjs'
import { soruyuAnla } from '../sunucu/soru.mjs'
import { tarlaBasligi, koordinat } from '../sunucu/yer.mjs'

// kod yoksa "konum=enlem,boylam" de kabul edilir (çiftçi Telegram'dan konum paylaştıysa); profil varsayılan olur
export function tarlaOf(q) {
  if (q.kod) return coz(q.kod)
  const [lat, lon] = String(q.konum || '').split(',').map(Number)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) {
    throw new Error('Tarla kodu ya da konumu gerekli.')
  }
  return { lat, lon, profil: varsayilanProfil(), varsayilan: true }
}

const KONULAR = [
  ['don', /don|ayaz|soğuk|soguk|kırağı|kiragi|buz|dondur/],
  ['sulama', /sula|su ver|sulayay|sulama|kuru|nem/],
  ['yagmur', /yağmur|yagmur|yağış|yagis|ilaç|ilac|hasat|biç|bic/],
  ['hastalik', /hastal|mantar|leke|kurt|böcek|bocek|zararlı|zararli|çürü|curu/],
]

export function konuBul(soru) {
  const s = (soru || '').toLocaleLowerCase('tr-TR')
  for (const [konu, re] of KONULAR) if (re.test(s)) return konu
  return 'genel'
}

// Sesli okuma için: semboller ve ondalıklar kulağa doğal gelsin
export function sesMetni(metin) {
  return metin
    .replace(/(-?)(\d+(?:,\d+)?)\s*°C/g, (_, eksi, n) => {
      // Buçuk söylenir: "-1,5 °C" eşiği "eksi 1 derece" diye okunursa çiftçi yanlış duyar
      const v = parseFloat(n.replace(',', '.')), tam = Math.floor(v)
      const okunus = v - tam === 0.5 ? (tam ? `${tam} buçuk` : 'yarım') : Math.round(v)
      return `${eksi && okunus ? 'eksi ' : ''}${okunus} derece`
    })
    .replace(/%\s?(\d+(?:,\d+)?)/g, (_, n) => `yüzde ${Math.round(parseFloat(n.replace(',', '.')))}`)
    .replace(/(\d+(?:,\d+)?)\s*km\/s/g, (_, n) => `saatte ${Math.round(parseFloat(n.replace(',', '.')))} kilometre`)
    .replace(/(\d+),(\d+)\s*mm/g, (_, a, b) => (+a === 0 ? '1 milimetreden az' : `${Math.round(parseFloat(`${a}.${b}`))} milimetre`))
    .replace(/(\d+)\s*mm/g, '$1 milimetre')
    .replace(/derece'(\p{L}+)/gu, 'derece$1') // "derece'ye" -> "dereceye"
    .replace(/\s*\(([^)]*)\)/g, ', $1') // "(yarın)" -> ", yarın"
    .replace(/\s*[·–—]\s*/g, ', ')
    .replace(/\s*,\s*([;.:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

// ---------- Gerçek veriden ek sorular ----------
// Open-Meteo saatlik verisi (son 2 gün + 5 gün): sıcaklık, nem, rüzgâr, yağış ve olasılığı, toprak nemi, buharlaşma (ET0).
// Her cevap kuraldan gelir ve "Neden?" listesiyle hangi veriye dayandığını söyler.

const GUN_ADI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']
const r1 = (v) => (Math.round(v * 10) / 10).toLocaleString('tr-TR')
const C = (v) => `${r1(v)} °C`
const mm = (v) => `${r1(v)} mm`
const saat = (t) => t.slice(11, 16)
const bitis = (t) => `${t.slice(11, 13)}:59`
const toplam = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0)
const buyukHarf = (s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1)

// Saatlik veriyi günlere böl: dün, bugün, yarın, ...
function gunlereBol(hava) {
  const bugun = hava.saatler[hava.simdi].t.slice(0, 10)
  const m = new Map()
  for (const s of hava.saatler) {
    const g = s.t.slice(0, 10)
    if (!m.has(g)) m.set(g, [])
    m.get(g).push(s)
  }
  return [...m].map(([tarih, sa]) => {
    const fark = Math.round((Date.parse(tarih) - Date.parse(bugun)) / 864e5)
    const gunAdi = GUN_ADI[new Date(tarih + 'T12:00:00').getDay()]
    const ad = fark === 0 ? 'bugün' : fark === 1 ? 'yarın' : fark === -1 ? 'dün' : fark === -2 ? 'evvelsi gün' : gunAdi
    const sic = sa.map((s) => s.sicaklik)
    const enSicak = sa.reduce((a, b) => (b.sicaklik > a.sicaklik ? b : a))
    return {
      tarih, fark, ad, gunAdi, saatler: sa,
      min: Math.min(...sic), max: Math.max(...sic), enSicakSaat: saat(enSicak.t),
      yagis: toplam(sa, (s) => s.yagis), olasilik: Math.max(...sa.map((s) => s.yagisOlasilik ?? 0)),
      ruzgar: Math.max(...sa.map((s) => s.ruzgar ?? 0)), nem: toplam(sa, (s) => s.nem) / sa.length, et0: toplam(sa, (s) => s.et0),
    }
  })
}

// Sorudaki gün: "yarın", "öbür gün", "cuma"... Yoksa null
function gunSec(s, gunler) {
  let fark = null
  if (/öbür gün|obur gun|ertesi gün|yarından sonra|yarindan sonra/.test(s)) fark = 2
  else if (/yarın|yarin/.test(s)) fark = 1
  else if (/bugün|bugun|bu gece|bu akşam|bu aksam|şimdi|simdi|şu an|su an/.test(s)) fark = 0
  else if (/evvelsi gün/.test(s)) fark = -2
  else if (/(^|\s)(dün|dun)(\s|$|[?.,!])|geçen gece|gecen gece/.test(s)) fark = -1
  else {
    // "cumartesi" "cuma"dan, "pazartesi" "pazar"dan önce bakılmalı
    for (const [ad, i] of [['cumartesi', 6], ['pazartesi', 1], ['salı', 2], ['sali', 2], ['çarşamba', 3], ['carsamba', 3], ['perşembe', 4], ['persembe', 4], ['cuma', 5], ['pazar', 0]]) {
      if (s.includes(ad)) return gunler.find((x) => x.fark >= 0 && new Date(x.tarih + 'T12:00:00').getDay() === i) || null
    }
  }
  return fark == null ? null : gunler.find((g) => g.fark === fark) || null
}

// Sorulan gün 5 günlük tahminin dışındaysa adı ("Cuma"), değilse null
function tahminDisi(s, gunler) {
  for (const [ad, i] of [['cumartesi', 6], ['pazartesi', 1], ['salı', 2], ['sali', 2], ['çarşamba', 3], ['carsamba', 3], ['perşembe', 4], ['persembe', 4], ['cuma', 5], ['pazar', 0]]) {
    if (s.includes(ad)) return gunler.some((x) => x.fark >= 0 && new Date(x.tarih + 'T12:00:00').getDay() === i) ? null : GUN_ADI[i]
  }
  return null
}

// Hasat / biçim mevsimi: ürünün dönemine (ve zeytinde aya) göre. Mevsim dışındaysa hava ne olursa olsun "hasat zamanı değil".
// Pencereler Türkiye için genel değerlerdir; bölgeye ve çeşide göre birkaç hafta kayabilir.
const HASAT = {
  elma: { uygun: (d) => d === 'meyve', ne: 'hasat', zaman: 'genelde Ağustos–Ekim, meyve olgunlaşınca' },
  kiraz: { uygun: (d) => d === 'meyve', ne: 'hasat', zaman: 'genelde Haziran–Temmuz' },
  zeytin: { uygun: (d, ay) => ay >= 10 || ay <= 1, ne: 'hasat', zaman: 'genelde Ekim–Ocak' },
  yonca: { uygun: (d) => d === 'buyume', ne: 'biçim', zaman: 'genelde Mayıs–Ekim arası, her 30–40 günde bir' },
  pancar: { uygun: (d) => d === 'hasat', ne: 'hasat', zaman: 'genelde Ekim–Kasım' },
}

const gunBasligi = (g) => (g.fark >= -1 && g.fark <= 1 ? `${buyukHarf(g.ad)} (${g.gunAdi})` : g.gunAdi)

const EK_KONULAR = [
  ['yardim', /neler sor|ne sorabil|yardım|yardim|nasıl kullan|nasil kullan|komut|neler yapabil/],
  ['ilac', /ilaç|ilac|püskürt|puskurt|zirai mücadele/],
  ['gubre', /gübre|gubre/],
  // "ekim" ay adı da olabilir ("29 ekim", "ekim ayında don olur mu"): sadece ekme işinden söz ediliyorsa
  ['ekim', /(^|(?<!\d)\s)(ekim|dikim)[ie]? (yap|et|için|icin|zaman|uygun|olur|ertele|başla|basla|ne zaman|m[ıi])|^\W*(ekim|dikim)\W*$|(^|\s)(ek|dik)(eyim|elim|ebilir|sem|sek|meli|ecem|icem|ece[ğg]im|iyim|ilir)|tohum(u|ları)? (at|ek|saç|sac)|(fide|fidan)(yi|leri|ları)? (dik|şaşırt|sasirt)/],
  ['bicim', /biç|bicim|biçme|hasat|hasad|toplayay|toplama|balya|ot kes/],
  ['don', /(^|\s)don(\s|$|[?.,!])|don var|don ol|dondur|ayaz|kırağı|kiragi|buz tut/],
  ['hastalik', /hastal|mantar|leke|kurt|böcek|bocek|zararlı|zararli|çürü|curu/],
  ['su_miktari', /ne kadar su|kaç ton|kac ton|su ihtiyac|buharlaş|buharlas|kaç litre|kac litre/],
  ['toprak', /toprak nem|toprağın nem|topragin nem|toprak kuru|toprak ıslak|toprak islak|toprak ne durumda/],
  ['sulama', /sula|su ver|sulayay|sulama/],
  ['ruzgar', /rüzgar|rüzgâr|ruzgar|fırtına|firtina|esinti|eser mi/],
  ['yagmur_zaman', /yağmur|yagmur|yağış|yagis|yağacak|yagacak|yağar|yagar|ıslan|islan|sağanak|saganak|dolu/],
  ['haftalik', /hafta|5 gün|beş gün|bes gun|günlük tahmin|önümüzdeki gün|onumuzdeki gun|tahmin/],
  ['gecmis', /(^|\s)(dün|dun)(\s|$|[?.,!])|geçen gece|gecen gece|evvelsi gün/],
  ['nem', /(^|\s)nem(\s|$|[?.,!])|nemli|rutubet|hava nemi/],
  ['sicaklik', /sıcaklık|sicaklik|derece|sıcak|sicak|serin|soğuk|soguk|hava nasıl|hava nasil|hava durumu|hava/],
]

function ekKonuBul(s) {
  for (const [konu, re] of EK_KONULAR) if (re.test(s)) return konu
  return 'genel'
}

// Her ek cevap: { yazi: [satırlar], ses: "kısa okunacak metin", nedenler?: [...] }
const EK = {
  yardim: () => ({
    yazi: ['Bana tarlanla ilgili şunları sorabilirsin (sesli ya da yazılı):', '',
      '❄ "Bu gece don var mı?"', '💧 "Sulayayım mı?" · "Ne kadar su lazım?" · "Toprak nemi ne durumda?"',
      '🧪 "Ne zaman ilaç atayım?" · "Yarın ilaç atabilir miyim?"', '🌿 "Gübre atayım mı?"', '🚜 "Ne zaman biçeyim?" · "Hasat için hava uygun mu?"',
      '🌧 "Ne zaman yağmur yağacak?"', '🌡 "Yarın hava kaç derece?" · "Cuma hava nasıl?"', '🌬 "Rüzgâr nasıl?"',
      '📅 "Bu hafta hava nasıl?"', '🕓 "Dün gece kaç derece oldu?"', '🍄 "Hastalık riski var mı?"'],
    ses: 'Bana don, sulama, ilaçlama, gübre, biçim, yağmur, sıcaklık, rüzgâr ve hastalık hakkında soru sorabilirsin. Örneğin: ne zaman ilaç atayım, ya da yarın hava kaç derece.',
  }),

  sicaklik: (hava, gunler, s) => {
    const g = gunSec(s, gunler) || gunler.find((x) => x.fark === 0)
    const simdi = g.fark === 0 ? `Şu an ${C(hava.anlik)}. ` : ''
    const yag = g.yagis >= 0.2 ? `${mm(g.yagis)} yağış ${g.fark < 0 ? `düştü (${yagisTuru(g.yagis)})` : `bekleniyor (${yagisTuru(g.yagis)}, en yüksek olasılık %${g.olasilik})`}.` : `Yağış ${g.fark < 0 ? 'olmadı' : 'beklenmiyor'}.`
    const ozet = `${simdi}${gunBasligi(g)} en düşük ${C(g.min)}, en yüksek ${C(g.max)} (en sıcak ${g.enSicakSaat}). ${yag}`
    return { yazi: [ozet, `Rüzgâr en fazla ${r1(g.ruzgar)} km/s, ortalama nem %${Math.round(g.nem)}.`], ses: ozet }
  },

  gecmis: (hava, gunler, s) => {
    const secilen = gunSec(s, gunler)
    const g = secilen && secilen.fark < 0 ? secilen : gunler.find((x) => x.fark === -1)
    // O gece: o gün 18:00 – ertesi gün 08:00 arası en soğuk an
    const ertesi = gunler.find((y) => y.fark === g.fark + 1)?.tarih
    const gece = hava.saatler.slice(0, hava.simdi + 1).filter((x) => (x.t.slice(0, 10) === g.tarih && +x.t.slice(11, 13) >= 18) || (x.t.slice(0, 10) === ertesi && +x.t.slice(11, 13) <= 8))
    const enSoguk = gece.length ? gece.reduce((a, b) => (b.sicaklik < a.sicaklik ? b : a)) : null
    const ozet = `${gunBasligi(g)} en düşük ${C(g.min)}, en yüksek ${C(g.max)} oldu. ${g.yagis >= 0.2 ? `Toplam ${mm(g.yagis)} yağış düştü.` : 'Yağış olmadı.'}`
    const gecesi = enSoguk && `O gece en soğuk an ${saat(enSoguk.t)}: ${C(enSoguk.sicaklik)}.`
    return { yazi: [ozet, gecesi || ''], ses: [ozet, gecesi].filter(Boolean).join(' ') }
  },

  yagmur_zaman: (hava, gunler, s) => {
    const g = gunSec(s, gunler)
    if (g && g.fark >= 0) {
      const yagisli = g.saatler.filter((x) => x.yagis >= 0.2)
      const ozet = yagisli.length
        ? `${gunBasligi(g)} ${mm(g.yagis)} yağmur bekleniyor (${yagisTuru(g.yagis)}), en çok saat ${saat(yagisli[0].t)} ile ${bitis(yagisli.at(-1).t)} arası (olasılık %${g.olasilik}).`
        : `${gunBasligi(g)} yağmur beklenmiyor (en yüksek olasılık %${g.olasilik}).`
      return { yazi: [ozet], ses: ozet }
    }
    const ilk = hava.saatler.slice(hava.simdi).find((x) => x.yagis >= 0.2 && (x.yagisOlasilik ?? 100) >= 40)
    const gelecek = gunler.filter((x) => x.fark >= 0)
    if (!ilk) {
      const ozet = `Önümüzdeki ${gelecek.length} günde kayda değer yağmur beklenmiyor (en yüksek olasılık %${Math.max(...gelecek.map((x) => x.olasilik))}).`
      return { yazi: [ozet], ses: ozet }
    }
    const ilkGun = gunler.find((x) => x.tarih === ilk.t.slice(0, 10))
    const top = toplam(gelecek, (x) => x.yagis)
    const ozet = `İlk yağmur ${ilkGun.ad} ${saat(ilk.t)} civarı bekleniyor (olasılık %${ilk.yagisOlasilik}). ${gelecek.length} günde toplam ${mm(top)}, ${yagisTuru(top)}${top >= 1 ? `, dönüm başına ~${Math.round(top)} ton su` : ''}.`
    return {
      yazi: [ozet, '', ...gelecek.filter((x) => x.yagis >= 0.2).map((x) => `• ${buyukHarf(x.ad)}: ${mm(x.yagis)}, ${yagisTuru(x.yagis)} (olasılık %${x.olasilik})`)],
      ses: ozet, nedenler: ['1 mm = metrekareye 1 litre = dönüm başına 1 ton su', 'Olasılık: o gün içinde yağış görülme ihtimalinin en yüksek saati (Open-Meteo)'],
    }
  },

  // Uygun saatler risk.js'te hesaplanır; sitedeki "Bugün ne yapayım?" kartı da aynı hesabı kullanır
  ilac: (hava, gunler, s, profil) => {
    const secilen = gunSec(s, gunler)
    const g = secilen?.fark >= 0 ? secilen : null // "dün ilaç attım, yine atayım mı" geçmişi değil önümüzdeki günleri sorar
    const h = hava.saatler
    const { araliklar: iyi, engel } = ilacAraliklari(hava, g?.tarih)
    const donemNotu = profil.donem === 'bos' ? '🌱 Tarlan şu an boş: ilaçlanacak bitki yok, aşağıdaki saatler sadece hava açısından uygun.'
      : PASIF.has(profil.donem) ? `🌳 ${URUNLER[profil.urun].ad} ${URUNLER[profil.urun].donemler[profil.donem].ad.toLocaleLowerCase('tr-TR')} döneminde: bu dönemde sadece kış ilaçlaması yapılır, gerekip gerekmediğini mühendisine sor.` : ''
    const nedenler = ['Kural: gündüz, rüzgâr en fazla 15 km/s (ilaç sürüklenmesin), sıcaklık 8–27 °C, o saatte ve sonraki 6 saatte yağmur yok (ilaç yıkanmasın)']
    if (!iyi.length) {
      const ozet = `${g ? gunBasligi(g) : 'Önümüzdeki 3 günde'} ilaçlamaya uygun 2 saatlik bir aralık yok; en büyük engel: ${engel}.`
      return { yazi: [donemNotu, ozet, '👉 Yeni tahmin gelince tekrar sor, yeniden bakarım.'], ses: ozet, nedenler }
    }
    const en = iyi[0]
    const parca = h.slice(en.bas, en.bit + 1)
    const gunAd = (i) => gunler.find((x) => x.tarih === h[i].t.slice(0, 10)).ad
    const ozet = `İlaç için en uygun zaman ${gunAd(en.bas)} ${saat(h[en.bas].t)}–${bitis(h[en.bit].t)} arası.`
    const detay = `Rüzgâr ${r1(Math.min(...parca.map((x) => x.ruzgar)))}–${r1(Math.max(...parca.map((x) => x.ruzgar)))} km/s, sıcaklık ${C(Math.min(...parca.map((x) => x.sicaklik)))} ile ${C(Math.max(...parca.map((x) => x.sicaklik)))} arası, sonraki 6 saatte yağmur yok.`
    const diger = iyi.slice(1, 3).map((b) => `${gunAd(b.bas)} ${saat(h[b.bas].t)}–${bitis(h[b.bit].t)}`)
    return {
      yazi: [donemNotu, ozet, detay, diger.length ? `Diğer uygun aralıklar: ${diger.join(', ')}.` : '', '⚠ İlacın etiketindeki koşullara ve mühendisinin önerisine uy.'],
      ses: `İlaç için en uygun zaman ${gunAd(en.bas)} saat ${+h[en.bas].t.slice(11, 13)} ile ${+h[en.bit].t.slice(11, 13) + 1} arası. Rüzgâr hafif, saatte en fazla ${Math.round(Math.max(...parca.map((x) => x.ruzgar)))} kilometre; sonraki 6 saatte yağmur yok.`,
      nedenler,
    }
  },

  // Sitedeki "Bugün ne yapayım?" kartının ekim / dikim satırıyla aynı karar (risk.js ekimKarari)
  ekim: (hava, gunler, s, profil) => {
    const k = ekimKarari(hava, profil, null)
    if (!k) {
      const u = URUNLER[profil.urun]
      const ozet = `Ekim ve dikim için sadece tarla boşken ya da fide dönemindeyken karar verebiliyorum. Sende kayıtlı olan: ${u.ad}, ${u.donemler[profil.donem].ad.toLocaleLowerCase('tr-TR')}.`
      return { yazi: [ozet, '👉 Tarlanda farklıysa sitede ürününü ve dönemini güncelleyip "Telegram\'a bağla"ya yeniden bas.'], ses: ozet }
    }
    const zaman = k.zaman ? `${buyukHarf(k.zaman)} · ` : ''
    return { yazi: [`Ekim / dikim: ${k.karar}`, `${zaman}${k.neden}`], ses: `Ekim ve dikim: ${k.karar}. ${zaman}${k.neden}`, nedenler: k.nedenler }
  },

  // Biçim/hasat: art arda kuru günler (yonca için 3, diğerleri için 2)
  bicim: (hava, gunler, s, profil) => {
    const urun = URUNLER[profil.urun], donem = urun.donemler[profil.donem]
    const takvim = HASAT[profil.urun]
    const ay = new Date(hava.saatler[hava.simdi].t.slice(0, 10) + 'T12:00:00').getMonth() + 1
    if (takvim && !takvim.uygun(profil.donem, ay)) {
      const ozet = `${urun.ad} şu an ${donem.ad.toLocaleLowerCase('tr-TR')} döneminde; ${takvim.ne} zamanı değil. ${buyukHarf(takvim.ne)} ${takvim.zaman}.`
      return { yazi: [ozet], ses: ozet, nedenler: [`Ürünün dönemi: ${donem.ad} (tarihe göre ya da profilinde seçtiğin)`, `${buyukHarf(takvim.ne)} mevsimi: ${takvim.zaman}`] }
    }
    const n = profil.urun === 'yonca' ? 3 : 2
    const gelecek = gunler.filter((x) => x.fark >= 0)
    const kuru = (x) => x.yagis < 1 && x.olasilik < 50
    let bas = -1
    for (let i = 0; i + n <= gelecek.length; i++) if (gelecek.slice(i, i + n).every(kuru)) { bas = i; break }
    const isi = profil.urun === 'yonca' ? 'Biçim' : 'Hasat'
    const nedenler = [`Kural: ${n} gün art arda yağış 1 mm'den az ve olasılık %50'nin altında${profil.urun === 'yonca' ? ' (biçilen yonca tarlada kurur, yağmur yerse kalitesi düşer)' : ''}`,
      ...gelecek.map((x) => `${buyukHarf(x.ad)}: ${x.yagis >= 0.2 ? mm(x.yagis) : 'yağış yok'} (%${x.olasilik})`)]
    if (bas < 0) {
      const ozet = `Önümüzdeki ${gelecek.length} günde ${n} gün art arda kuru hava yok. ${isi} için şimdilik bekle.`
      return { yazi: [ozet], ses: ozet, nedenler }
    }
    const ozet = `${isi} için uygun: ${gelecek[bas].ad} başlarsan ${n} gün kuru hava var.`
    return { yazi: [ozet, `👉 ${buyukHarf(gelecek[bas].ad)} çiy kalktıktan sonra başla.`], ses: ozet, nedenler }
  },

  gubre: (hava, gunler) => {
    const uc = gunler.filter((x) => x.fark >= 0 && x.fark <= 2)
    const top = toplam(uc, (x) => x.yagis)
    const yagisli = uc.filter((x) => x.yagis >= 0.2)
    const nedenler = [`3 günde beklenen yağış: ${mm(top)}`, 'Kural: 2–15 mm hafif yağmur gübreyi toprağa işler; 20 mm üstü sağanak yıkayıp götürür']
    let ozet, oneri
    if (top > 20) { ozet = `3 gün içinde ${mm(top)} sağanak bekleniyor; gübre yıkanabilir.`; oneri = 'Yağmur geçtikten sonra at.' }
    else if (top >= 2) { ozet = `${buyukHarf(yagisli[0].ad)} ${mm(yagisli[0].yagis)} hafif yağmur bekleniyor; gübre için iyi zaman.`; oneri = 'Gübreyi yağmurdan önce at, yağmur toprağa işlesin.' }
    else { ozet = '3 gün içinde yağmur beklenmiyor.'; oneri = 'Gübre atarsan ardından sula, yoksa toprağa işlemez.' }
    return { yazi: [ozet, `👉 ${oneri}`], ses: `${ozet} ${oneri}`, nedenler }
  },

  ruzgar: (hava, gunler, s) => {
    const g = gunSec(s, gunler)
    const liste = g ? [g] : gunler.filter((x) => x.fark >= 0)
    const sert = liste.filter((x) => x.ruzgar > 30)
    const ozet = g
      ? `${gunBasligi(g)} rüzgâr en fazla ${r1(g.ruzgar)} km/s.`
      : `Şu an rüzgâr ${r1(hava.saatler[hava.simdi].ruzgar)} km/s. ${sert.length ? `${sert.map((x) => x.ad).join(', ')} sert rüzgâr (30 km/s üstü) bekleniyor.` : 'Önümüzdeki günlerde sert rüzgâr beklenmiyor.'}`
    return {
      yazi: [ozet, '', ...liste.map((x) => `• ${buyukHarf(x.ad)}: en fazla ${r1(x.ruzgar)} km/s`), sert.length ? '👉 Sert rüzgârda ilaçlama yapma, örtü ve fileleri sağlamlaştır.' : ''],
      ses: ozet,
    }
  },

  haftalik: (hava, gunler) => {
    const gelecek = gunler.filter((x) => x.fark >= 0)
    const satir = (x) => `• ${buyukHarf(x.ad)}: ${Math.round(x.min)}° / ${Math.round(x.max)}°${x.yagis >= 0.2 ? `, 🌧 ${mm(x.yagis)}` : ''}${x.ruzgar > 30 ? ', 🌬 sert rüzgâr' : ''}`
    const enSoguk = gelecek.reduce((a, b) => (b.min < a.min ? b : a))
    const yagisli = gelecek.filter((x) => x.yagis >= 0.2)
    const ozet = `Önümüzdeki ${gelecek.length} günde en soğuk gün ${enSoguk.ad}, ${C(enSoguk.min)}. ${yagisli.length ? `Yağmur: ${yagisli.map((x) => x.ad).join(', ')}.` : 'Yağmur beklenmiyor.'}`
    return { yazi: [ozet, '', ...gelecek.map(satir)], ses: ozet }
  },

  nem: (hava, gunler) => {
    const b = gunler.find((x) => x.fark === 0)
    const ozet = `Hava nemi şu an %${Math.round(hava.saatler[hava.simdi].nem)}, bugün ortalama %${Math.round(b.nem)}.`
    const ek = b.nem >= 80 ? 'Nem yüksek: mantar hastalıkları için uygun ortam, yaprakları kontrol et.' : b.nem <= 40 ? 'Hava kuru: buharlaşma fazla, toprak çabuk kurur.' : 'Nem normal seviyede.'
    return { yazi: [ozet, ek], ses: `${ozet} ${ek}` }
  },

  toprak: (hava) => {
    const h = hava.saatler
    const simdi = h[hava.simdi].toprakNem, once = h[Math.max(0, hava.simdi - 48)].toprakNem
    if (simdi == null) return { yazi: ['Bu konum için toprak nemi verisi yok.'], ses: 'Bu konum için toprak nemi verisi yok.' }
    const yuzde = Math.round(simdi * 100), fark = Math.round((simdi - (once ?? simdi)) * 100)
    const durum = simdi < 0.15 ? 'kuru' : simdi < 0.25 ? 'orta' : 'nemli'
    const ozet = `Toprağın 3–9 cm katmanında nem %${yuzde} (hacimce), yani ${durum}. Son 2 günde ${fark === 0 ? 'değişmedi' : fark > 0 ? `%${fark} arttı` : `%${-fark} azaldı`}.`
    return { yazi: [ozet], ses: ozet.replace('3–9 cm katmanında', 'üst katmanında').replace(' (hacimce)', ''), nedenler: ['Kaynak: Open-Meteo toprak nemi modeli (ölçüm değil, tahmin); kabaca %15 altı kuru, %25 üstü nemli'] }
  },

  // Su ihtiyacı: referans buharlaşma (ET0) eksi beklenen yağış, 3 gün. 1 mm = dönüm başına 1 ton su
  su_miktari: (hava, gunler, s, profil) => {
    const uc = gunler.filter((x) => x.fark >= 0 && x.fark <= 2)
    const et = toplam(uc, (x) => x.et0), yag = toplam(uc, (x) => x.yagis)
    const acik = Math.max(0, et - yag)
    const hesap = `3 günde toprak ve bitkiden yaklaşık ${mm(et)} su buharlaşacak, ${mm(yag)} yağmur bekleniyor; fark ${mm(acik)} (dönüm başına ~${r1(acik)} ton).`
    // Sulama kararı "Sulayayım mı?" sorusuyla aynı kuraldan gelir (dönem, toprak nemi, yağmur)
    const sulama = riskleriHesapla(hava, profil, null).liste.find((r) => r.id === 'sulama')
    const gerekli = sulama.seviye === 'yuksek' || sulama.seviye === 'orta'
    const ozet = sulama.seviye === 'bilgi' ? 'Toprak nemi ya da yağış verisi eksik; ne kadar su gerektiğini bilmiyorum.'
      : PASIF.has(profil.donem) ? `${URUNLER[profil.urun].donemler[profil.donem].ad} döneminde bitki neredeyse su kullanmaz; sulamaya gerek yok. ${hesap}`
        : gerekli ? `Sulama gerekli: önümüzdeki 3 gün için dönüm başına yaklaşık ${r1(acik)} ton su ver. ${hesap}`
          : `Şu an sulamaya gerek yok. ${hesap}`
    return {
      yazi: [ozet, `💧 Sulama kararı: ${sulama.ozet}`],
      ses: ozet, nedenler: ['ET0 (referans buharlaşma) Open-Meteo\'dan; gerçek bitki tüketimi ürüne ve döneme göre bunun %50–110\'u kadar', '1 mm su = dönüm başına 1 ton (1000 litre)'],
    }
  },
}

// Don sorusundaki zaman -> { ad, ilk, son }. Gün söylenmediyse en yakın gece. null: bütün günler ("bu hafta")
// Sabah 10.00'a kadar olan saatler geceye dahildir: "bu gece" yarın sabahın donunu da kapsar.
function donAraligi(s, hava, gunler) {
  const simdi = hava.saatler[hava.simdi].t, bugun = simdi.slice(0, 10), saati = +simdi.slice(11, 13)
  if (/hafta|önümüzdeki gün|onumuzdeki gun|\d+ gün|günlerde/.test(s)) return null
  if (/bu sabah/.test(s) && saati < 10) return { ad: 'Bu sabah', ilk: simdi, son: bugun + GECE_BITIS }
  const g = gunSec(s, gunler)
  if (!g || g.fark === 0) return buGece(hava)
  const gunu = g.fark === 1 ? 'Yarın' : g.gunAdi
  if (/gece|akşam|aksam/.test(s)) return { ad: g.fark === 1 ? 'Yarın gece' : `${gunu} gecesi`, ilk: `${g.tarih}T18:00`, son: gunEkle(g.tarih, 1) + GECE_BITIS }
  if (/sabah/.test(s)) return { ad: g.fark === 1 ? 'Yarın sabah' : `${gunu} sabahı`, ilk: `${g.tarih}T00:00`, son: g.tarih + GECE_BITIS }
  return { ad: g.fark === 1 ? gunu : `${gunu} günü`, ilk: `${g.tarih}T00:00`, son: `${g.tarih}T23:00` }
}

const GUNU = ['pazarı', 'pazartesiyi', 'salıyı', 'çarşambayı', 'perşembeyi', 'cumayı', 'cumartesiyi']
const GUNE = ['pazara', 'pazartesiye', 'salıya', 'çarşambaya', 'perşembeye', 'cumaya', 'cumartesiye']
// Gecenin bittiği günün tarihinden: "çarşambayı perşembeye bağlayan gece"
function baglayanGece(tarih) {
  const gun = new Date(tarih + 'T12:00:00').getDay()
  return `${GUNU[(gun + 6) % 7]} ${GUNE[gun]} bağlayan gece`
}

// Emin değilsek (yazım tahminle düzeltildi ya da hangi gece olduğu söylenmedi) cevabın ilk cümlesi: hangi geceyi
// anlattığımız. Eminsek null; cevabın içinde zaten yazar.
function geceNotu(s, tahminler, hava, gunler, gecmis) {
  const g = gunSec(s, gunler), aralik = gecmis ? null : donAraligi(s, hava, gunler)
  const ikiAnlamli = /yarın/.test(s) && +hava.saatler[hava.simdi].t.slice(11, 13) < 5 // gece yarısından sonra "yarın"
  const belli = gecmis || !aralik || /bu gece|bu akşam|bu sabah|bugün/.test(s) || (g && !/şimdi|simdi|şu an|su an/.test(s) && !ikiAnlamli)
  if (belli && !tahminler.length) return null
  let hangi
  if (gecmis) {
    const dun = g?.fark < 0 ? g : gunler.find((x) => x.fark === -1)
    hangi = `${dun.fark === -1 ? 'Dün' : 'Evvelsi'} gece (${baglayanGece(gunEkle(dun.tarih, 1))})`
  } else if (!aralik) hangi = 'Önümüzdeki 4 gün'
  else if (/gece/.test(aralik.ad)) hangi = `${aralik.ad} (${baglayanGece(aralik.son.slice(0, 10))})`
  else hangi = g?.fark === 1 ? `${aralik.ad} (${g.gunAdi})` : aralik.ad
  const anladim = tahminler.length ? `${tahminler.map(([y, a]) => `“${y}” sözünü “${a}”`).join(', ')} diye anladım. ` : ''
  return `${anladim}${hangi} için söylüyorum.`
}

const SEVIYE_SIRA = { dusuk: 0, orta: 1, yuksek: 2, kritik: 3 }
const riskli = (r) => r.seviye === 'yuksek' || r.seviye === 'kritik'

// Önce sorulan zamanı cevaplar; dışında daha büyük risk varsa tek cümleyle ekler
function donCevabi(hava, gunler, s, profil) {
  const dort = donHesapla(hava, profil, null)
  const gunListesi = `Önümüzdeki günler: ${dort.gunler.map((g) => `${g.etiket} ${Math.round(g.en.sicaklik)}°`).join(', ')}`
  const aralik = donAraligi(s, hava, gunler)
  if (aralik && aralik.son > hava.saatler.at(-1).t) {
    const ozet = `${aralik.ad} için tahmin henüz tamamlanmadı; bir gün sonra tekrar sor.`
    return { yazi: [ozet, '', gunListesi], ses: ozet }
  }
  let r = dort, ek = ''
  if (aralik) {
    const kesit = araligaKes(hava, aralik.ilk, aralik.son)
    r = donHesapla({ ...kesit, aralik: aralik.ad }, profil, null)
    const sonra = kesit.saatler.length < hava.saatler.length ? donHesapla({ ...hava, bas: kesit.saatler.length }, profil, null) : null
    const once = kesit.bas > hava.simdi ? donHesapla({ ...hava, saatler: hava.saatler.slice(0, kesit.bas) }, profil, null) : null
    // Sorulandan önceki don her zaman, sonraki günlerin donu sorulandan büyükse söylenir
    const diger = once && riskli(once) ? once
      : sonra && SEVIYE_SIRA[sonra.seviye] > SEVIYE_SIRA[r.seviye] ? sonra : null
    if (diger) ek = `${diger === once ? 'Ondan önce de dikkat' : 'Sonraki günlerde risk daha büyük'}: ${diger.enSoguk.ad} civarı ${C(diger.hesap[0].deger)} bekleniyor (${SEVIYE_ADI[diger.seviye].toLocaleLowerCase('tr-TR')}).`
  }
  return {
    yazi: [`Don · ${aralik?.ad || '4 gün'}: ${SEVIYE_ADI[r.seviye]}`, r.ozet, r.oneri && `👉 ${buyukHarf(r.oneri)}`, ek && `⚠ ${ek}`, '', gunListesi].filter((x) => x != null && x !== false),
    ses: [r.ozet, r.oneri, ek].filter(Boolean).join(' '), nedenler: r.nedenler,
  }
}

// tarla: { ad, yer } (varsa) cevabın başında görünür
export function cevapYaz(hava, profil, soru, tarla = {}) {
  const { s, tahminler } = soruyuAnla(soru)
  const gunler = gunlereBol(hava)
  let ekKonu = ekKonuBul(s)
  // "Soğuk vurur mu, zarar görür mü" gibi don kelimesi geçmeyen sorular da don cevabına gider
  if (ekKonu === 'genel' && konuBul(s) === 'don') ekKonu = 'don'
  // "Dün gece don var mıydı", öğlen sorulan "bu sabah don oldu mu"
  const gecmisDon = ekKonu === 'don' && (gunSec(s, gunler)?.fark < 0 || (/bu sabah/.test(s) && +hava.saatler[hava.simdi].t.slice(11, 13) >= 10))
  const not = ekKonu === 'don' && !tahminDisi(s, gunler) ? geceNotu(s, tahminler, hava, gunler, gecmisDon) : null
  if (gecmisDon) ekKonu = 'gecmis'
  const baslik = `🌱 ${tarlaBasligi({ ad: tarla.ad, yer: tarla.yer, profil })}`
  if (EK[ekKonu] || ekKonu === 'don') {
    const disari = ['sicaklik', 'yagmur_zaman', 'ilac', 'ruzgar', 'don'].includes(ekKonu) && tahminDisi(s, gunler)
    const sonGun = gunler.at(-1).gunAdi
    const c = disari
      ? { yazi: [`${disari} için henüz tahmin yok; elimdeki tahmin ${sonGun} gününe kadar. ${sonGun} sonrasını bir iki gün sonra tekrar sor.`], ses: `${disari} için henüz tahmin yok, tahmin ${sonGun} gününe kadar.` }
      : (EK[ekKonu] || donCevabi)(hava, gunler, s, profil)
    const t10 = gecmisDon && URUNLER[profil.urun].donemler[profil.donem].t10
    if (t10 != null && t10 !== false) c.yazi.push(`Bu dönemde zarar ${C(t10)} ve altında başlar. Sıcaklıklar hava modelinden; tarlanda ölçülmüş değer değil.`)
    const yazi = [...(not ? [`📅 ${not}`, ''] : []), baslik, '', ...c.yazi, ...(c.nedenler?.length ? ['', 'Neden?', ...c.nedenler.map((n) => `• ${n}`)] : [])].join('\n')
    return { konu: ekKonu, yazi: yazi.replace(/\n{3,}/g, '\n\n').trim(), ses: sesMetni([not, c.ses].filter(Boolean).join(' ')) }
  }
  // Hastalık, sulama ve genel özet: sitedeki risk kurallarının cevabı
  return riskCevabi(hava, profil, konuBul(ekKonu === 'genel' ? s : ekKonu), baslik)
}

function riskCevabi(hava, profil, konu, baslik) {
  const { liste, oncelikli } = riskleriHesapla(hava, profil, null)
  const bul = (id) => liste.find((r) => r.id === id)

  let yazi, ses
  if (konu === 'genel') {
    yazi = [baslik, '', oncelikli.ozet, oncelikli.oneri && `👉 ${oncelikli.oneri}`, '', ...liste.map((r) => `• ${r.ad}: ${r.seviyeAdi || SEVIYE_ADI[r.seviye]}`)].join('\n')
    ses = [oncelikli.ozet, oncelikli.oneri, ...liste.filter((r) => r !== oncelikli).map((r) => `${r.ad}: ${r.seviyeAdi || SEVIYE_ADI[r.seviye]}.`)].join(' ')
  } else {
    const r = bul(konu)
    yazi = [baslik, '', `${r.ad}: ${r.seviyeAdi || SEVIYE_ADI[r.seviye]}`, r.ozet, r.oneri && `👉 ${r.oneri}`, '', 'Neden?', ...r.nedenler.map((n) => `• ${n}`)].join('\n')
    ses = [r.ozet, r.oneri].filter(Boolean).join(' ')
  }
  return { konu, yazi: yazi.replace(/\n{3,}/g, '\n\n'), ses: sesMetni(ses) }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  let tarla
  try {
    tarla = tarlaOf(req.query)
  } catch (e) {
    return res.status(400).json({ hata: e.message })
  }
  try {
    const hava = await havaGetir(tarla.lat, tarla.lon)
    const c = cevapYaz(hava, tarla.profil, req.query.soru, { yer: koordinat(tarla.lat, tarla.lon) })
    if (tarla.varsayilan) c.yazi += '\n\nNot: Profilin bilinmediği için elma varsaydım. Ürününü seçmek için sitede tarlanı seçip "Telegram\'a bağla"ya bas.'
    return res.status(200).json({ ...c, konum: [tarla.lat, tarla.lon] })
  } catch (e) {
    console.error(`[risk] ${e.message}`)
    return res.status(500).json({ hata: 'Hava verisi alınamadı. Biraz sonra tekrar dene.' })
  }
}
