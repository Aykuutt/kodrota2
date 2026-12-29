// DON_UYARI_MODU açıkça "canli" yazılmadıkça test modu: sadece TEST_CHAT_ID sohbetine bakılır ve yazılır.
export const uyariModu = () => ((process.env.DON_UYARI_MODU || '').trim() === 'canli' ? 'canli' : 'test')
export const testSohbeti = () => {
  const n = Number((process.env.TEST_CHAT_ID || '').trim() || NaN)
  return Number.isSafeInteger(n) ? n : null
}
// Bu sohbet şu an otomatik uyarı alabilir mi?
export const uyariKullanabilir = (chat) => uyariModu() === 'canli' || (testSohbeti() !== null && chat === testSohbeti())
