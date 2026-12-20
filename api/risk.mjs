// Vercel fonksiyonu: GET /api/risk?kod=<telegram kodu>&soru=<çiftçinin sorusu>
// Telegram botu (n8n) bunu çağırır. Sitedeki kuralların aynısı (tarla-site/src/risk.js) sunucuda çalışır.
// Dönüş: { konu, yazi, ses } -> yazi Telegram mesajı, ses Piper'a okutulacak metin.
// Dil modeli kullanılmaz: cevap tamamen o tarlanın gerçek verisinden ve açıklanabilir kurallardan gelir.

import { coz } from '../tarla-site/src/telegramKodu.js'
import { havaGetir, riskleriHesapla, SEVIYE_ADI } from '../tarla-site/src/risk.js'
import { URUNLER, varsayilanProfil } from '../tarla-site/src/urunler.js'

// kod yoksa "konum=enlem,boylam" de kabul edilir (çiftçi Telegram'dan konum paylaştıysa); profil varsayılan olur
function tarlaOf(q) {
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
    .replace(/(-?\d+(?:,\d+)?)\s*°C/g, (_, n) => {
      const v = Math.round(parseFloat(n.replace(',', '.')))
      return `${v < 0 ? 'eksi ' : ''}${Math.abs(v)} derece`
    })
    .replace(/%\s?(\d+(?:,\d+)?)/g, (_, n) => `yüzde ${Math.round(parseFloat(n.replace(',', '.')))}`)
    .replace(/(\d+(?:,\d+)?)\s*km\/s/g, (_, n) => `saatte ${Math.round(parseFloat(n.replace(',', '.')))} kilometre`)
    .replace(/(\d+),(\d+)\s*mm/g, (_, a) => `${a} milimetre`)
    .replace(/(\d+)\s*mm/g, '$1 milimetre')
    .replace(/derece'(\p{L}+)/gu, 'derece$1') // "derece'ye" -> "dereceye"
    .replace(/\s*\(([^)]*)\)/g, ', $1') // "(yarın)" -> ", yarın"
    .replace(/\s*[·–—]\s*/g, ', ')
    .replace(/\s*,\s*([;.:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function cevapYaz(hava, profil, soru) {
  const konu = konuBul(soru)
  const { liste, oncelikli } = riskleriHesapla(hava, profil, null)
  const urun = URUNLER[profil.urun]
  const baslik = `${urun.ad} · ${urun.donemler[profil.donem].ad}`
  const bul = (id) => liste.find((r) => r.id === id)

  let yazi, ses
  if (konu === 'genel') {
    yazi = [`🌱 ${baslik}`, '', oncelikli.ozet, oncelikli.oneri && `👉 ${oncelikli.oneri}`, '', ...liste.map((r) => `• ${r.ad}: ${r.seviyeAdi || SEVIYE_ADI[r.seviye]}`)].join('\n')
    ses = [oncelikli.ozet, oncelikli.oneri, ...liste.filter((r) => r !== oncelikli).map((r) => `${r.ad}: ${r.seviyeAdi || SEVIYE_ADI[r.seviye]}.`)].join(' ')
  } else {
    const r = bul(konu)
    const ek = konu === 'don' && r.gunler
      ? `\nÖnümüzdeki günler: ${r.gunler.map((g) => `${g.etiket} ${Math.round(g.en.sicaklik)}°`).join(', ')}`
      : ''
    yazi = [`🌱 ${baslik}`, '', `${r.ad}: ${r.seviyeAdi || SEVIYE_ADI[r.seviye]}`, r.ozet, r.oneri && `👉 ${r.oneri}`, ek, '', 'Neden?', ...r.nedenler.map((n) => `• ${n}`)].join('\n')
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
    const c = cevapYaz(hava, tarla.profil, req.query.soru)
    if (tarla.varsayilan) c.yazi += '\n\nNot: Profilin bilinmediği için elma varsaydım. Ürününü seçmek için sitede tarlanı seçip "Telegram\'a bağla"ya bas.'
    return res.status(200).json({ ...c, konum: [tarla.lat, tarla.lon] })
  } catch (e) {
    console.error(`[risk] ${e.message}`)
    return res.status(500).json({ hata: 'Hava verisi alınamadı. Biraz sonra tekrar dene.' })
  }
}
