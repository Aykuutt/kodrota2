// Botta "uyarıları aç / kapat". Kuruma bağlı olmayan çiftçinin kaydı ancak açık onaydan sonra sunucuya yazılır.
import { rpc, gizliAnahtarVar } from './supabase.mjs'
import { uyariKullanabilir } from './uyari-modu.mjs'
import { coz } from '../tarla-site/src/telegramKodu.js'
import { tarlaBasligi } from './yer.mjs'

const ONAY = '✅ Onaylıyorum, uyarıları aç'
const VAZGEC = 'Vazgeç'
const KAPALI_KLAVYE = { remove_keyboard: true }

// 'onay' | 'vazgec' | 'kapat' | 'ac' | null
export function uyariKomutu(metin) {
  const m = (metin || '').trim()
  if (m === ONAY) return 'onay'
  if (m === VAZGEC) return 'vazgec'
  const s = m.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\s]/gu, ' ')
  if (!/(^|\s)uyar[ıi]/.test(s)) return null
  // "kapatma" ve "kapattım mı" kapatma isteği değildir; "kapatmak istiyorum" isteğidir
  if (/(^|\s)(kapat(?!t|ma(?!k))|durdur(?!d|ma(?!k))|istemiyorum)/.test(s)) return 'kapat'
  if (/(^|\s)(aç|ac|açın|açar|açmak|başlat)(\s|$)/.test(s)) return 'ac'
  return null
}

const HAZIR_DEGIL = 'Otomatik don uyarıları henüz deneme aşamasında, şimdilik açılamıyor. Bana istediğin an "Bu gece don var mı?" diye sorabilirsin.'

// tarlaOku: sabitlenmiş mesajdaki tarla ({ kod } | { konum } | null)
export async function uyariIsle(komut, { chat, ozel, tarlaOku, yaz }) {
  if (komut === 'vazgec') return yaz(chat, 'Tamam, bir şey kaydetmedim.', KAPALI_KLAVYE)
  if (!gizliAnahtarVar()) return yaz(chat, HAZIR_DEGIL, KAPALI_KLAVYE)
  try {
    if (komut === 'kapat') {
      const s = await rpc('don_kapat', { p_chat: chat })
      if (s.kurum) return await yaz(chat, 'Otomatik don uyarıların kapandı. Uyarı geçmişin ve cevapların silindi. Kurumundaki kaydın duruyor; mühendisin sana yine elle uyarı gönderebilir.\n\nYeniden açmak için "uyarıları aç" yaz.', KAPALI_KLAVYE)
      return await yaz(chat, s.abone ? 'Otomatik don uyarıların kapandı. Kaydın, uyarı geçmişin ve cevapların sunucudan silindi.\n\nYeniden açmak için "uyarıları aç" yaz.' : 'Otomatik uyarın zaten kapalı, sunucuda kaydın yok.', KAPALI_KLAVYE)
    }

    if (!uyariKullanabilir(chat)) return await yaz(chat, HAZIR_DEGIL, KAPALI_KLAVYE)
    if (!ozel) return await yaz(chat, 'Otomatik uyarıyı grupta açamam. Bana özel mesajdan "uyarıları aç" yaz.')
    if (await rpc('don_kurum_ac', { p_chat: chat })) {
      return await yaz(chat, 'Otomatik don uyarıların açık ✅\nKurumunda kayıtlı tarlalarını her akşam kontrol ediyorum; sadece don riski varsa yazarım.\n\nKapatmak için "uyarıları kapat" yaz.', KAPALI_KLAVYE)
    }

    const tarla = await tarlaOku()
    if (!tarla?.kod) {
      return await yaz(chat, tarla
        ? 'Ürününü bilmiyorum, bu yüzden otomatik uyarı yanlış çıkabilir. Önce tarla-ajani.vercel.app adresinde tarlanı ve ürününü seçip "Telegram\'a bağla"ya bas, sonra "uyarıları aç" yaz.'
        : 'Önce tarlanı tanımam lazım: tarla-ajani.vercel.app adresinde tarlanı seçip "Telegram\'a bağla"ya bas, sonra "uyarıları aç" yaz.', KAPALI_KLAVYE)
    }
    const { profil } = coz(tarla.kod)
    if (komut === 'ac') {
      return await yaz(chat, `Her akşam 18.00–20.00 arasında tarlanı (${tarlaBasligi({ ad: tarla.ad, profil, yer: tarla.yer })}) otomatik kontrol ederim. O gece don riski varsa buradan yazarım, yoksa yazmam. Uyarı gelmemesi don olmayacağı anlamına gelmez, özellikle ovada.\n\nBunun için sunucuda şunlar saklanır:\n• Telegram sohbet numaran\n• Tarlanın konumu ve yer adı (il, ilçe)\n• Ürün, dönem, don ekipmanı ve sulama bilgisi\n• Onay tarihin, sana giden uyarı ve sorular ile verdiğin cevaplar\n\nYer adını bulmak için tarlanın yaklaşık konumu, tarlanı bağlarken bir kez OpenStreetMap'e gönderilir. Hava tahmini için tarlanın konumu Open-Meteo'ya gönderilir; adın, telefonun ve sohbet numaran gitmez.\n\nUyarı giden gecenin sabahında "Dün gece don vurdu mu?" diye sorarım; cevap vermek zorunda değilsin. Bilgilerini sadece uyarı göndermek ve uyarıların ne kadar tuttuğunu ölçmek için kullanırız. "Uyarıları kapat" yazınca hepsi silinir.\n\nOnaylıyor musun?`,
        { keyboard: [[{ text: ONAY }], [{ text: VAZGEC }]], resize_keyboard: true, one_time_keyboard: true })
    }
    await rpc('don_abone_ac', { p_chat: chat, p_kod: tarla.kod, p_yer: tarla.yer ?? null })
    return await yaz(chat, 'Otomatik don uyarıların açıldı ✅\nDon riski olmayan akşam mesaj gelmez.\n\nKapatmak için "uyarıları kapat" yaz.', KAPALI_KLAVYE)
  } catch (e) {
    console.error(`[telegram] uyarı ayarı: ${e.message}`)
    return yaz(chat, 'Şu an ayarını değiştiremedim. Biraz sonra tekrar yazar mısın?')
  }
}

// Çiftçi yeni tarla bağladı ya da konum gönderdi: karşılama mesajına eklenecek uyarı bilgisi
export async function uyariNotu({ chat, kod, yer = null, kurumda }) {
  if (!gizliAnahtarVar()) return ''
  try {
    if (!kod) return (await rpc('don_abone_tasi', { p_chat: chat, p_kod: null, p_yer: null })) ? '\n\n❄️ Otomatik don uyarın önceki tarlan için açık kalıyor. Bu konuma geçirmek için sitede ürününü seçip "Telegram\'a bağla"ya bas.' : ''
    if (await rpc('don_abone_tasi', { p_chat: chat, p_kod: kod, p_yer: yer })) return '\n\n❄️ Otomatik don uyarın artık bu tarla için çalışıyor. Kapatmak için "uyarıları kapat" yaz.'
    if (!uyariKullanabilir(chat)) return ''
    return kurumda
      ? '\n\n❄️ Kurumuna bağlı tarlaların her akşam otomatik kontrol edilir; don riski varsa buradan yazarım. Kapatmak için "uyarıları kapat" yaz.'
      : '\n\n❄️ Don riski olan akşamlarda kendiliğinden haber vermemi istersen "uyarıları aç" yaz.'
  } catch (e) {
    console.error(`[telegram] uyarı notu: ${e.message}`)
    return ''
  }
}
