// Çiftçi hesabı, tarla kaydı, bildirim ayarları, tarla defteri ve uyarı geçmişi.
// Şimdilik hepsi bu tarayıcıda (localStorage) tutulur; gerçek hesap sistemi gelince bu dosyanın
// içi sunucuya bağlanır, ekranlar aynı kalır.
// Tarlalar bir liste olarak tutulur (birden fazla tarla desteği için hazır); şu an ekran tek tarla gösterir.

const oku = (k, v) => {
  try {
    const x = JSON.parse(localStorage.getItem(k))
    return x ?? v
  } catch {
    return v
  }
}
const yaz = (k, v) => localStorage.setItem(k, JSON.stringify(v))
// Hesap ya da tarlalar değişince yayılır; kuruma bağlı çiftçide bulut.js sunucuya eşitler
const degisti = () => window.dispatchEvent(new Event('tarla-kaydi'))

// ---- Hesap ----
export const varsayilanHesap = () => ({ ad: '', soyad: '', telefon: '', yaziBuyuk: false, sesli: true, kayit: new Date().toISOString() })
export const hesapOku = () => oku('ciftciHesap', null)
export const hesapYaz = (h) => { yaz('ciftciHesap', h); degisti() }

// Oturum: çıkış yapınca kayıtlar silinmez, sadece oturum kapanır
export const oturumAcikMi = () => localStorage.getItem('ciftciOturum') === '1'
export const oturumAc = () => localStorage.setItem('ciftciOturum', '1')
export const oturumKapat = () => localStorage.removeItem('ciftciOturum')

// ---- Tarlalar ----
export const tarlalariOku = () => oku('tarlalar', [])
export const tarlalariYaz = (l) => { yaz('tarlalar', l); degisti() }
export const aktifTarla = () => {
  const l = tarlalariOku()
  const i = Math.min(+(localStorage.getItem('aktifTarla') || 0), l.length - 1)
  return l[i] || null
}
export function aktifTarlaYaz(t) {
  const l = tarlalariOku()
  const i = Math.min(+(localStorage.getItem('aktifTarla') || 0), Math.max(0, l.length - 1))
  l[i] = { bulutId: l[i]?.bulutId, ...t } // sunucudaki kimliği korunsun
  tarlalariYaz(l)
}
export const aktifIndex = () => Math.max(0, Math.min(+(localStorage.getItem('aktifTarla') || 0), tarlalariOku().length - 1))
// Yeni tarlayı listenin sonuna ekler ve onu aktif yapar
export function tarlaEkle(t) {
  const l = tarlalariOku()
  l.push(t)
  tarlalariYaz(l)
  localStorage.setItem('aktifTarla', String(l.length - 1))
  return t
}
// Kayıtlı tarlalar arasında geçiş
export function aktifTarlaSec(i) {
  const l = tarlalariOku()
  if (!l[i]) return null
  localStorage.setItem('aktifTarla', String(i))
  return l[i]
}
export function tarlaSil(i) {
  const l = tarlalariOku()
  l.splice(i, 1)
  tarlalariYaz(l)
  const a = +(localStorage.getItem('aktifTarla') || 0)
  localStorage.setItem('aktifTarla', String(Math.max(0, Math.min(a >= i ? a - 1 : a, l.length - 1))))
}

// Sınırı aynı olan kayıtlı tarlaya ek bilgi yaz (ör. uydu analizinin özeti). Hangi tarla açık olursa olsun doğru tarlaya gider.
export function tarlayiGuncelle(noktalar, ek) {
  const l = tarlalariOku()
  const i = l.findIndex((t) => JSON.stringify(t.noktalar) === JSON.stringify(noktalar))
  if (i < 0) return
  l[i] = { ...l[i], ...ek }
  tarlalariYaz(l)
}

// Sınır noktalarından (lon, lat) alan: m² (küçük alanlarda düzlem yaklaşımı yeterli)
export function alanHesapla(noktalar) {
  if (!noktalar || noktalar.length < 3) return 0
  const lat0 = (noktalar.reduce((s, p) => s + p[1], 0) / noktalar.length) * (Math.PI / 180)
  const xy = noktalar.map(([lon, lat]) => [lon * 111320 * Math.cos(lat0), lat * 110574])
  let a = 0
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a / 2)
}
export const donum = (m2) => m2 / 1000

// Koordinattan il / ilçe / mahalle (OpenStreetMap Nominatim)
export async function adresBul(lat, lon) {
  const u = new URL('https://nominatim.openstreetmap.org/reverse')
  u.search = new URLSearchParams({ format: 'json', lat, lon, zoom: 14, 'accept-language': 'tr' })
  const j = await (await fetch(u)).json()
  const a = j.address || {}
  return {
    il: a.province || a.state || '',
    ilce: a.town || a.county || a.city_district || a.city || '',
    mahalle: a.village || a.suburb || a.neighbourhood || a.quarter || a.hamlet || '',
  }
}

// ---- Bildirim ayarları ----
export const varsayilanBildirim = () => ({
  kanal: { telegram: true, sms: false, arama: false },
  riskler: { don: true, hastalik: true, yagmur: true, sulama: true },
  esik: 'yuksek', // 'yuksek': sadece dikkat ve üstü, 'hepsi': her gün
  sabahOzeti: true,
  sessiz: { acik: false, bas: '22:00', bit: '07:00', donIstisna: true },
  konum: false,
  kvkk: false,
  muhendisPaylas: false,
})
export const bildirimOku = () => ({ ...varsayilanBildirim(), ...oku('bildirimAyar', {}) })
export const bildirimYaz = (b) => yaz('bildirimAyar', b)

// ---- Mühendis / kooperatif ----
export const muhendisOku = () => oku('muhendis', null)
export const muhendisYaz = (m) => (m ? yaz('muhendis', m) : localStorage.removeItem('muhendis'))

// ---- Tarla defteri ----
export const DEFTER_TUR = { sulama: 'Sulama', ilac: 'İlaçlama', gubre: 'Gübreleme', hasat: 'Hasat', not: 'Not' }
export const DEFTER_SIMGE = { sulama: '💧', ilac: '🧪', gubre: '🌱', hasat: '🧺', not: '📝' }
export const defterOku = () => oku('tarlaDefteri', [])
export const defterYaz = (l) => { yaz('tarlaDefteri', l); degisti() }

// ---- Uyarı geçmişi ----
// Her gün her risk için bir kayıt; aynı gün tekrar hesaplanırsa güncellenir.
export const gecmisOku = () => oku('uyariGecmisi', [])
export function gecmiseEkle(liste) {
  const gun = new Date().toISOString().slice(0, 10)
  const g = gecmisOku().filter((x) => x.gun !== gun)
  for (const r of liste) g.push({ gun, risk: r.id, ad: r.ad, seviye: r.seviye, seviyeAdi: r.seviyeAdi, ozet: r.ozet })
  yaz('uyariGecmisi', g.slice(-240))
  degisti()
}
export const geriBildirimOku = () => oku('geriBildirimler', [])

// Bu cihazdaki tüm çiftçi kayıtlarını sil
export function hepsiniSil() {
  for (const k of ['ciftciHesap', 'ciftciOturum', 'tarlalar', 'aktifTarla', 'bildirimAyar', 'muhendis', 'tarlaDefteri', 'uyariGecmisi', 'geriBildirimler', 'tarlaProfili', 'kurumBaglantisi', 'tarla-ciftci', 'telegramToken']) localStorage.removeItem(k)
  for (const k of Object.keys(localStorage)) if (k.startsWith('oy:')) localStorage.removeItem(k)
  sessionStorage.removeItem('ciftciAdi')
}
