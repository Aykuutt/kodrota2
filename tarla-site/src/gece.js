// Hangi saatlere bakılacağı. Gece akşamdan sabah 10.00'a kadar sürer: en soğuk an gün doğumu civarıdır, 07.00-10.00
// arasındaki don da "bu gece"nin donudur. Otomatik uyarı, bot ve çiftçi paneli aynı tanımı kullanır.

export const GECE_BITIS = 'T10:00'
export const gunEkle = (gun, n) => new Date(Date.parse(gun + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)

// Akşam görevinin baktığı gecenin bittiği günün tarihi, Türkiye saatine göre (hep UTC+3). 10.00'a kadar içinde olunan gece.
export function geceTarihi(simdi = new Date()) {
  const t = new Date(+simdi + 3 * 36e5).toISOString()
  return t.slice(10, 16) < GECE_BITIS ? t.slice(0, 10) : gunEkle(t.slice(0, 10), 1)
}

// Hava verisini iki saat arasına kısaltır (uçlar dahil). Sadece sondan kesildiği için "simdi" konumu değişmez;
// başlangıç "bas" ile bildirilir. Eksik ölçüm varsa hata verir: boş sıcaklık hesapta 0 °C sayılır, yanlış karar çıkar.
export function araligaKes(hava, ilk, son) {
  const bitis = hava.saatler.findIndex((s) => s.t > son)
  const saatler = bitis < 0 ? hava.saatler : hava.saatler.slice(0, bitis)
  const bas = Math.max(hava.simdi, saatler.findIndex((s) => s.t >= ilk))
  const ileri = saatler.slice(bas)
  if (!ileri.length || saatler.at(-1).t !== son) throw new Error('Hava verisi bu geceyi kapsamıyor')
  if (ileri.some((s) => ![s.sicaklik, s.bulut, s.ruzgar].every(Number.isFinite))) throw new Error('Hava verisinde eksik saat var')
  return { ...hava, saatler, bas }
}

// Şu andan verilen gecenin sonuna kadar
export const geceyeKes = (hava, gece) => araligaKes(hava, hava.saatler[hava.simdi].t, gece + GECE_BITIS)

// Gün söylenmeyince akla gelen gece: 07.00'ye kadar içinde olunan gece, sonrasında gelen gece (sabahın kalan
// saatleriyle birlikte)
export function buGece(hava) {
  const ilk = hava.saatler[hava.simdi].t, bugun = ilk.slice(0, 10)
  return { ad: 'Bu gece', ilk, son: (+ilk.slice(11, 13) < 7 ? bugun : gunEkle(bugun, 1)) + GECE_BITIS }
}
