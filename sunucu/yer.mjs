// Tarlanın yer adı ("Burdur Merkez"). Tarla bota bağlanırken bir kez bulunur ve sabitlenen mesaja yazılır;
// her soruda dış servise sorulmaz. Kaynak: © OpenStreetMap (Nominatim).
import { adresCoz, yerAdi } from '../tarla-site/src/yerAdi.js'
import { urunBilgisi } from '../tarla-site/src/urunler.js'

export const koordinat = (lat, lon) => `${lat.toFixed(4)}, ${lon.toFixed(4)}`

// Yaklaşık konum (3 basamak, ~100 m) gönderilir. Bulunamazsa koordinat yazılır.
export async function yerBul(lat, lon) {
  try {
    const u = new URL('https://nominatim.openstreetmap.org/reverse')
    u.search = new URLSearchParams({ format: 'json', lat: lat.toFixed(3), lon: lon.toFixed(3), zoom: 14, 'accept-language': 'tr' })
    const r = await fetch(u, { headers: { 'User-Agent': 'frost-alert-bot/1.0' }, signal: AbortSignal.timeout(5000) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const ad = yerAdi(adresCoz((await r.json()).address))
    if (ad) return ad.replace(/\s+/g, ' ').slice(0, 80)
  } catch (e) {
    console.error(`[yer] ad bulunamadı: ${e.message}`)
  }
  return koordinat(lat, lon)
}

// "Tarlam · Elma · Çiçeklenme · Burdur Merkez"
export function tarlaBasligi({ ad, profil, yer }) {
  const u = urunBilgisi(profil)
  return [ad, u.ad, u.donemler[profil.donem].ad, yer].filter(Boolean).join(' · ')
}

export const metre = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180))
