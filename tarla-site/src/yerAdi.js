// OpenStreetMap (Nominatim) adresinden il / ilçe / mahalle ve kısa yer adı. Site ve bot ortak kullanır.
export const adresCoz = (a = {}) => ({
  il: a.province || a.state || '',
  ilce: a.town || a.county || a.city_district || a.city || '',
  mahalle: a.village || a.suburb || a.neighbourhood || a.quarter || a.hamlet || '',
})

// "Burdur Merkez", "İnegöl, Bursa"; bilinmiyorsa boş metin
export function yerAdi({ il, ilce } = {}) {
  if (!il || !ilce) return il || ilce || ''
  const k = (s) => s.toLocaleLowerCase('tr-TR')
  if (k(ilce) === 'merkez' || k(ilce) === k(il)) return `${il} Merkez`
  return k(ilce).startsWith(`${k(il)} `) ? ilce : `${ilce}, ${il}`
}
