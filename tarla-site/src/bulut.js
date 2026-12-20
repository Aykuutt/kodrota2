// Sunucu (Supabase) bağlantısı: çiftçinin kuruma bağlanması ve verisinin eşitlenmesi, kurum paneli oturumu.
// Çiftçi bir kuruma bağlanmadıkça hiçbir şey sunucuya gitmez; her şey eskisi gibi bu cihazda kalır.
// Ayarlar: tarla-site/.env içinde VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY (bkz. docs/kurum-paneli-kurulum.md).
import { hesapOku, tarlalariOku, defterOku, gecmisOku } from './hesap.js'

const ADRES = import.meta.env.VITE_SUPABASE_URL
const ANAHTAR = import.meta.env.VITE_SUPABASE_ANON_KEY
export const bulutVar = !!(ADRES && ANAHTAR)

export const KURUM_TURU = {
  kooperatif: 'Kooperatif',
  oda: 'Ziraat odası',
  firma: 'Firma (sözleşmeli üretim)',
  mudurluk: 'Tarım müdürlüğü',
  danisman: 'Danışmanlık / mühendislik bürosu',
}

// Çiftçi ve kurum oturumları aynı tarayıcıda karışmasın diye ayrı istemciler (ayrı saklama anahtarı)
const istemciler = {}
export async function istemci(rol) {
  if (!bulutVar) return null
  if (!istemciler[rol]) {
    istemciler[rol] = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(ADRES, ANAHTAR, {
        auth: { storageKey: `tarla-${rol}`, persistSession: true, autoRefreshToken: true, detectSessionInUrl: rol === 'kurum', flowType: 'pkce' },
      }))
  }
  return istemciler[rol]
}

// ---------- Çiftçi tarafı ----------
const BAG = 'kurumBaglantisi'
export function baglantiOku() {
  try { return JSON.parse(localStorage.getItem(BAG)) } catch { return null }
}

// Telegram botunu kurum kaydına bağlamak için cihaza özel anahtar (12 karakter, a-z0-9).
// Site "Telegram'a bağla" linkinin sonuna _k<anahtar> ekler; köprü bunu Supabase'e yazar (telegram_bagla).
function telegramToken() {
  let t = localStorage.getItem('telegramToken')
  if (!/^[a-z0-9]{12}$/.test(t || '')) {
    const b = crypto.getRandomValues(new Uint8Array(12))
    t = Array.from(b, (x) => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('')
    localStorage.setItem('telegramToken', t)
  }
  return t
}
export const telegramEki = () => (bulutVar && baglantiOku() ? `_k${telegramToken()}` : '')

// Çiftçinin şifresiz (anonim) oturumu: bu cihaza özel bir kimlik
async function ciftciOturumu() {
  const sb = await istemci('ciftci')
  const { data } = await sb.auth.getSession()
  if (data.session) return { sb, uid: data.session.user.id, yeni: false }
  const { data: d, error } = await sb.auth.signInAnonymously()
  if (error) throw new Error('Sunucuya bağlanılamadı. İnternet bağlantını kontrol et.')
  return { sb, uid: d.user.id, yeni: true }
}

const hataMetni = (e) => (e?.message?.includes('bulunamadı') ? 'Bu davet kodu bulunamadı. Kodu kontrol et.' : 'Sunucuya bağlanılamadı. Biraz sonra tekrar dene.')

// Rıza ekranından önce: kod hangi kuruma ait?
export async function kurumBul(kod) {
  const { sb } = await ciftciOturumu()
  const { data, error } = await sb.rpc('kurum_adi', { p_kod: kod })
  if (error) throw new Error(hataMetni(error))
  if (!data) throw new Error('Bu davet kodu bulunamadı. Kodu kontrol et.')
  return data
}

export async function kurumaKatil(kod) {
  const { sb } = await ciftciOturumu()
  const { data, error } = await sb.rpc('kuruma_katil', { p_kod: kod })
  if (error) throw new Error(hataMetni(error))
  const b = { ...data, kod: kod.trim().toUpperCase(), tarih: new Date().toISOString() }
  localStorage.setItem(BAG, JSON.stringify(b))
  await esitle()
  return b
}

// Bağlantıyı kaldır: çiftçinin sunucudaki satırı silinir, tarlaları ve bağlantısı da onunla gider
export async function kurumdanAyril() {
  if (bulutVar) {
    const sb = await istemci('ciftci')
    const { data } = await sb.auth.getSession()
    if (data.session) {
      const { error } = await sb.from('ciftciler').delete().eq('id', data.session.user.id)
      if (error) throw new Error('Sunucudaki bilgiler silinemedi. Biraz sonra tekrar dene.')
      await sb.auth.signOut()
    }
  }
  localStorage.removeItem(BAG)
}

// Bu cihazdaki hesap ve tarlaları sunucuya yaz. Sıraya alınır, aynı anda iki eşitleme çalışmaz.
let sira = Promise.resolve()
export function esitle() {
  sira = sira.then(esitleHemen).catch((e) => console.warn('Eşitleme yapılamadı:', e.message))
  return sira
}

async function esitleHemen() {
  const b = baglantiOku()
  if (!bulutVar || !b) return
  const { sb, uid, yeni } = await ciftciOturumu()
  // Oturum kaybolduysa (tarayıcı temizlendi vb.) kayıtlı kodla yeniden bağlan
  if (yeni) {
    const { error } = await sb.rpc('kuruma_katil', { p_kod: b.kod })
    if (error) throw error
  }
  const simdi = new Date().toISOString()
  const h = hesapOku() || {}
  const kisi = await sb.from('ciftciler').upsert({
    id: uid, ad: h.ad || null, soyad: h.soyad || null, telefon: h.telefon || null, guncellendi: simdi,
    defter: defterOku().slice(0, 100), uyari_gecmisi: gecmisOku().slice(-120), telegram_token: telegramToken(),
  })
  if (kisi.error) throw kisi.error

  // Her tarlaya kalıcı bir sunucu kimliği ver (bir kez)
  let l = tarlalariOku()
  if (l.some((t) => !t.bulutId)) {
    l = l.map((t) => (t.bulutId ? t : { ...t, bulutId: crypto.randomUUID() }))
    localStorage.setItem('tarlalar', JSON.stringify(l)) // tarlalariYaz değil: yeniden eşitleme tetiklemesin
  }
  // Örnek tarla (Burdur) gerçek bir tarla değil, paylaşılmaz
  const satirlar = l.filter((t) => !t.ornek && t.noktalar?.length >= 3 && t.merkez).map((t) => ({
    id: t.bulutId, ciftci_id: uid, ad: t.ad || null, il: t.il || null, ilce: t.ilce || null, mahalle: t.mahalle || null,
    noktalar: t.noktalar, merkez: t.merkez, alan_m2: t.alanM2 ?? null, profil: t.profil ?? null, uydu: t.uydu ?? null, guncellendi: simdi,
  }))
  if (satirlar.length) {
    const r = await sb.from('tarlalar').upsert(satirlar)
    if (r.error) throw r.error
  }
  // Bu cihazda silinen tarlalar sunucudan da silinsin
  let sil = sb.from('tarlalar').delete().eq('ciftci_id', uid)
  if (satirlar.length) sil = sil.not('id', 'in', `(${satirlar.map((s) => s.id).join(',')})`)
  const s = await sil
  if (s.error) throw s.error
}

// hesap.js her kayıtta bu olayı yayar; kuruma bağlıysa kısa bir beklemeden sonra eşitlenir
let bekle
if (typeof window !== 'undefined') {
  window.addEventListener('tarla-kaydi', () => {
    if (!baglantiOku()) return
    clearTimeout(bekle)
    bekle = setTimeout(esitle, 1500)
  })
}
