// İl, ilçe, mahalle ve köy listesi: TurkiyeAPI (turkiyeapi.dev, açık kaynak). TKGM'ye bağlı değildir.
const ADRES = 'https://api.turkiyeapi.dev/v1/'
const onbellek = new Map()

async function liste(yol) {
  if (onbellek.has(yol)) return onbellek.get(yol)
  let j
  try {
    const res = await fetch(ADRES + yol, { signal: AbortSignal.timeout(15000) })
    if (res.status === 404) j = { data: [] } // ör. köyü olmayan ilçe
    else if (!res.ok) throw new Error()
    else j = await res.json()
  } catch {
    throw new Error('Yer listesi alınamadı. İnternetini kontrol edip sayfayı yenile.')
  }
  const l = j.data.map((y) => ({ id: y.id, ad: y.name })).sort((a, b) => a.ad.localeCompare(b.ad, 'tr'))
  onbellek.set(yol, l)
  return l
}

export const iller = () => liste('provinces?fields=id,name')
export const ilceler = (ilId) => liste(`districts?provinceId=${ilId}&fields=id,name`)
export async function mahalleler(ilceId) {
  const [m, k] = await Promise.all(['neighborhoods', 'villages'].map((t) => liste(`${t}?districtId=${ilceId}&fields=id,name&limit=1000`)))
  return [...m.map((y) => ({ ...y, id: `m${y.id}` })), ...k.map((y) => ({ id: `k${y.id}`, ad: `${y.ad} (köy)`, yalin: y.ad }))]
    .sort((a, b) => a.ad.localeCompare(b.ad, 'tr'))
}

// Yer adını haritada bulur (OpenStreetMap / Nominatim). Bulamazsa null.
export async function yerBul(q) {
  const u = new URL('https://nominatim.openstreetmap.org/search')
  u.search = new URLSearchParams({ format: 'json', limit: 1, countrycodes: 'tr', 'accept-language': 'tr', q })
  const res = await fetch(u)
  if (!res.ok) throw new Error('Arama yapılamadı.')
  const [y] = await res.json()
  return y ? [+y.lat, +y.lon] : null
}
