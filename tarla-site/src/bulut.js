// Sunucu (Supabase) bağlantısı: çiftçinin kuruma bağlanması ve verisinin eşitlenmesi, kurum paneli oturumu.
// Çiftçi bir kuruma bağlanmadıkça hiçbir şey sunucuya gitmez; her şey eskisi gibi bu cihazda kalır.
// (Botta "uyarıları aç" onayı ayrıdır: onu site değil bot yazar, bkz. sunucu/don-abonelik.mjs.)
// Ayarlar: tarla-site/.env içinde VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY (bkz. docs/kurum-paneli-kurulum.md).
import { hesapOku, defterOku, gecmisOku, tarlalaraKimlikVer, hepsiniSil } from './hesap.js'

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
let sira = Promise.resolve() // sunucuya yazan işler sırayla çalışır (eşitleme, bağlantıyı kaldırma)
export function baglantiOku() {
  try { return JSON.parse(localStorage.getItem(BAG)) } catch { return null }
}

// Telegram botunu kurum kaydına bağlayan anahtar. "Telegram'a bağla"ya her basışta sunucu yenisini üretir: 15 dakika geçerli,
// tek kullanımlık, kurum göremez (sema.sql telegram_anahtarlari). Site onu linkin sonuna _k<anahtar> diye ekler, bot kullanır (telegram_bagla).
// Sohbet numarasını site yazamaz: çiftçinin yazabildiği sütunlar supabase/sema.sql "Sütun izinleri" bölümündedir.
export const kurumaBagli = () => bulutVar && !!baglantiOku()
export async function telegramAnahtari() {
  await esitle() // oturum, çiftçinin kaydı ve son tarlası sunucuda hazır olsun; bot tarlanın adını oradan okur
  const sb = await istemci('ciftci')
  const { data, error } = await sb.rpc('telegram_anahtari_al')
  if (error || !data) throw new Error('Telegram bağlantısı şu an hazırlanamadı. Biraz sonra yeniden bas.')
  return data
}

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

// Bağlantıyı kaldır: çiftçinin sunucudaki satırı silinir, tarlaları ve bağlantısı da onunla gider.
// Eşitleme sırasına girer: yoldaki bir eşitleme, silinen satırı geri yazmasın.
// Dönüş: false ise bu cihazın sunucu oturumu kaybolmuş, sunucudaki kayıt buradan silinemedi.
export function kurumdanAyril() {
  const is = sira.then(ayrilHemen)
  sira = is.catch(() => {})
  return is
}

async function ayrilHemen() {
  const hata = 'Sunucudaki bilgiler silinemedi. İnternetini kontrol edip tekrar dene.'
  let silindi = true
  if (bulutVar) {
    const sb = await istemci('ciftci')
    const { data, error: oturumHata } = await sb.auth.getSession()
    if (oturumHata) throw new Error(hata)
    if (data.session) {
      const { error } = await sb.from('ciftciler').delete().eq('id', data.session.user.id)
      if (error) throw new Error(hata)
      await sb.auth.signOut()
    } else silindi = false
  }
  localStorage.removeItem(BAG)
  return silindi
}

// "Kayıtlarımı sil": önce sunucudaki kopya, sonra bu cihazdakiler. Sunucudan silinemezse hata fırlatır ve
// cihazdakilere dokunmaz; yoksa çiftçi sunucudaki bilgisini bir daha silemez.
export async function tumKayitlariSil() {
  const silindi = baglantiOku() ? await kurumdanAyril() : true
  hepsiniSil()
  return silindi
}
export const SILINEMEDI = 'Bu cihazdaki kayıtların silindi. Ama sunucu oturumun kaybolduğu için kurumundaki kopya silinememiş olabilir; kurumuna haber ver.'

// Bu cihazdaki hesap ve tarlaları sunucuya yaz. Sıraya alınır, aynı anda iki eşitleme çalışmaz.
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
  // Örnek tarla (Burdur) gerçek bir tarla değil, paylaşılmaz
  const tarlalar = tarlalaraKimlikVer().filter((t) => !t.ornek && t.noktalar?.length >= 3 && t.merkez)
  // Her tarlanın kendi geçmişi (tarla kimliğiyle), tarla başına son 120 kayıt
  const gecmis = gecmisOku()
  const uyari_gecmisi = tarlalar.flatMap((t) => gecmis.filter((x) => x.tarla === t.bulutId).slice(-120))
  const kisi = await sb.from('ciftciler').upsert({
    id: uid, ad: h.ad || null, soyad: h.soyad || null, telefon: h.telefon || null, guncellendi: simdi,
    defter: defterOku().slice(0, 100), uyari_gecmisi,
  })
  if (kisi.error) throw kisi.error

  const satirlar = tarlalar.map((t) => ({
    id: t.bulutId, ciftci_id: uid, ad: t.ad || null, il: t.il || null, ilce: t.ilce || null, mahalle: t.mahalle || null, ada: t.ada || null, parsel: t.parsel || null,
    noktalar: t.noktalar, merkez: t.merkez, alan_m2: t.alanM2 ?? null, profil: t.profil ?? null, uydu: t.uydu ?? null, guncellendi: simdi,
  }))
  if (satirlar.length) {
    let r = await sb.from('tarlalar').upsert(satirlar)
    // Veritabanında ada/parsel sütunları henüz yoksa (sema.sql yeniden çalıştırılmadıysa) gerisi yine de gitsin
    if (r.error?.code === 'PGRST204') r = await sb.from('tarlalar').upsert(satirlar.map(({ ada, parsel, ...t }) => t))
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
