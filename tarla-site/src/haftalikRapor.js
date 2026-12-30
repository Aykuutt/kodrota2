// Haftalık kurum raporu: hesaplar (ekran KurumPaneli.jsx'te). Sadece gerçek kayıtlar kullanılır:
//  * uyari_gecmisi ve defter: çiftçinin uygulamasından gelir (uygulama açıldığı günler kayıtlıdır)
//  * bildirimler: kurumun gönderdiği toplu uyarılar
//  * riskler: şu anki 4 günlük tahmin, çiftçi panelindeki kurallarla (risk.js)
//  * hava: o haftanın günlük sıcaklık ve yağışı (Open-Meteo)
//  * don özeti: otomatik don uyarıları ve "Dün gece don vurdu mu?" cevapları (sema.sql kurum_don_ozeti, sadece sayılar)
// Kayıt yoksa sıfır gibi gösterilmez; "kayıt yok" denir.

const GUN_MS = 864e5
const iki = (n) => String(n).padStart(2, '0')
export const gunStr = (d) => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`

// Pazartesi-pazar. geri: 0 bu hafta, 1 geçen hafta...
export function hafta(geri = 0, bugun = new Date()) {
  const bas = new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate() - ((bugun.getDay() + 6) % 7) - 7 * geri)
  const bit = new Date(bas.getFullYear(), bas.getMonth(), bas.getDate() + 6)
  const ay = { month: 'long' }
  const ayni = bas.getMonth() === bit.getMonth()
  const ad = `${bas.getDate()}${ayni ? '' : ` ${bas.toLocaleDateString('tr-TR', ay)}${bas.getFullYear() === bit.getFullYear() ? '' : ` ${bas.getFullYear()}`}`} – ${bit.getDate()} ${bit.toLocaleDateString('tr-TR', ay)} ${bit.getFullYear()}`
  return { geri, bas: gunStr(bas), bit: gunStr(bit), ad }
}

// Uyarıdan sonra çiftçi deftere işlem yazdı mı? Kaydın numarası yazıldığı andır (Date.now), aynı gün de doğru ayrılır.
const ONLEM = new Set(['sulama', 'ilac', 'gubre', 'not'])
const sonraYazdi = (c, bildirim) => {
  const an = Date.parse(bildirim.tarih), gun = gunStr(new Date(an))
  return (c?.defter || []).some((d) => ONLEM.has(d.tur) && d.tarih >= gun && (d.id > 1e12 ? d.id >= an : true))
}
// Uyarının gönderildiği çiftçiler ve sonrasında deftere işlem yazanlar (ciftci_id kümeleri)
export function uyariSonrasi(bildirim, tarlalar) {
  const hedef = new Map()
  for (const t of tarlalar) if (bildirim.tarlalar.includes(t.id)) hedef.set(t.ciftci_id, t.ciftciler)
  return { ciftciler: [...hedef.keys()], yazanlar: [...hedef].filter(([, c]) => sonraYazdi(c, bildirim)).map(([id]) => id) }
}

const SIRA = { kritik: 0, yuksek: 1, orta: 2, bilgi: 3, dusuk: 4 }
export const yuksekMi = (s) => s === 'kritik' || s === 'yuksek'

// Bitki örtüsü belirgin azalan tarla: son 14 günde bakılmış, önceden bitki varmış (NDVI 0,3+), 0,1 ve üstü düşmüş
export function ndviDustu(t, simdi = Date.now()) {
  const e = t.uydu?.egilim
  return !!e && simdi - Date.parse(t.uydu.guncellendi) < 14 * GUN_MS && e.once >= 0.3 && e.degisim <= -0.1
}

export function haftaHesapla({ tarlalar, riskler, bildirimler, baglantilar, h, simdi = Date.now() }) {
  const icinde = (gun) => gun >= h.bas && gun <= h.bit
  const buHafta = h.geri === 0
  const ciftciler = new Map()
  for (const t of tarlalar) {
    if (!ciftciler.has(t.ciftci_id)) ciftciler.set(t.ciftci_id, { id: t.ciftci_id, c: t.ciftciler, tarlalar: [] })
    ciftciler.get(t.ciftci_id).tarlalar.push(t)
  }

  // Çiftçilerin deftere yazdığı işler
  const isler = []
  for (const { id, c } of ciftciler.values()) {
    for (const d of c?.defter || []) if (icinde(d.tarih)) isler.push({ ...d, ciftci_id: id, c })
  }
  isler.sort((a, b) => a.tarih.localeCompare(b.tarih))

  // Hafta içinde kaydedilen riskler (tarla başına; kimliksiz eski kayıt ancak tek tarlalı çiftçide sayılır)
  const riskTur = { don: null, hastalik: null, yagmur: null, sulama: null }
  for (const k in riskTur) riskTur[k] = { id: k, yuksek: new Set(), dikkat: new Set() }
  const bakilan = new Set()
  for (const { c, tarlalar: tl } of ciftciler.values()) {
    for (const x of c?.uyari_gecmisi || []) {
      const tarla = x.tarla || (tl.length === 1 ? tl[0].id : null)
      if (!icinde(x.gun) || !tl.some((t) => t.id === tarla)) continue
      bakilan.add(tarla)
      const k = riskTur[x.risk]
      if (!k) continue
      if (yuksekMi(x.seviye)) k.yuksek.add(tarla)
      else if (x.seviye === 'orta') k.dikkat.add(tarla)
    }
  }
  const riskOzet = Object.values(riskTur).map((k) => ({
    id: k.id, yuksek: k.yuksek.size, dikkat: [...k.dikkat].filter((id) => !k.yuksek.has(id)).length,
  }))

  // Gönderilen uyarılar; bir çiftçi haftada iki uyarı alsa da bir kez sayılır
  const uyarilar = bildirimler.filter((b) => icinde(gunStr(new Date(b.tarih)))).map((b) => ({ ...b, ...uyariSonrasi(b, tarlalar) }))
  const hedef = new Set(uyarilar.flatMap((u) => u.ciftciler))
  const yazan = new Set(uyarilar.flatMap((u) => u.yazanlar))

  // Önce ilgilenilecekler: önümüzdeki 4 günde yüksek riskli ya da bitki örtüsü azalan tarlalar (sadece bu haftanın raporunda)
  const oncelik = !buHafta ? [] : tarlalar.map((t) => {
    const r = riskler[t.id]
    const yuksek = (r?.liste || []).filter((x) => yuksekMi(x.seviye)).sort((a, b) => SIRA[a.seviye] - SIRA[b.seviye])
    return { t, riskler: yuksek, ndvi: ndviDustu(t, simdi) }
  }).filter((x) => x.riskler.length || x.ndvi)
    .sort((a, b) => (SIRA[a.riskler[0]?.seviye] ?? 9) - (SIRA[b.riskler[0]?.seviye] ?? 9) || b.riskler.length - a.riskler.length)
  const dikkat = !buHafta ? 0 : tarlalar.filter((t) => riskler[t.id]?.oncelikli?.seviye === 'orta').length

  // Takibi zorlaştıran eksikler (bugünkü durum)
  const l = [...ciftciler.values()]
  const eksik = {
    ulasilamaz: l.filter((x) => !x.c?.telegram_chat && !x.c?.telefon),
    telegramsiz: l.filter((x) => !x.c?.telegram_chat && x.c?.telefon),
    urunsuz: tarlalar.filter((t) => !t.profil?.urun),
    sessiz: l.filter((x) => x.tarlalar.every((t) => simdi - Date.parse(t.guncellendi) > 7 * GUN_MS)),
  }

  return {
    h, buHafta, ciftci: baglantilar.length, tarla: tarlalar.length,
    yeniCiftci: baglantilar.filter((b) => b.riza_tarihi && icinde(gunStr(new Date(b.riza_tarihi)))).length,
    isler, isYazan: new Set(isler.map((x) => x.ciftci_id)).size,
    riskOzet, bakilan: bakilan.size,
    uyarilar, ulasan: uyarilar.reduce((a, u) => a + u.ulasan, 0), uyariHedef: hedef.size, uyariYazan: yazan.size,
    oncelik, dikkat, eksik,
  }
}

// "Vurdu" yüzdesi (net cevap: vurdu + vurmadı). 30'dan az cevapta null: tek bir cevap bile oranı 3 puandan çok oynatır.
const YUZDE_EN_AZ = 30
export const donYuzdesi = ({ vurdu, vurmadi }) => (vurdu + vurmadi >= YUZDE_EN_AZ ? Math.round((vurdu / (vurdu + vurmadi)) * 100) : null)

// Haftanın gerçek havası, bölge bölge. Yakın tarlalar (yaklaşık 10 km) tek noktada toplanır.
export async function haftaHavasi(tarlalar, h, bolgeAdi, bugun = new Date()) {
  const bit = h.bit < gunStr(bugun) ? h.bit : gunStr(bugun)
  const noktalar = new Map()
  for (const t of tarlalar) {
    const k = t.merkez.map((v) => v.toFixed(1)).join(',')
    if (!noktalar.has(k)) noktalar.set(k, { merkez: t.merkez, bolgeler: new Set() })
    noktalar.get(k).bolgeler.add(bolgeAdi(t))
  }
  const l = [...noktalar.values()].slice(0, 50)
  if (!l.length) return []
  const u = new URL('https://api.open-meteo.com/v1/forecast')
  u.search = new URLSearchParams({
    latitude: l.map((n) => n.merkez[0].toFixed(3)).join(','), longitude: l.map((n) => n.merkez[1].toFixed(3)).join(','),
    daily: 'temperature_2m_min,temperature_2m_max,precipitation_sum', start_date: h.bas, end_date: bit, timezone: 'Europe/Istanbul',
  })
  const r = await fetch(u)
  if (!r.ok) throw new Error('Hava verisi alınamadı.')
  const cevap = [].concat(await r.json())
  const bolge = new Map()
  cevap.forEach((c, i) => {
    const d = c.daily
    const gecerli = (a) => a.filter((v) => v != null)
    const enAz = gecerli(d.temperature_2m_min)
    if (!enAz.length) return
    const dip = Math.min(...enAz)
    const x = {
      dip, dipGun: d.time[d.temperature_2m_min.indexOf(dip)], tepe: Math.max(...gecerli(d.temperature_2m_max)),
      yagis: gecerli(d.precipitation_sum).reduce((a, v) => a + v, 0), sifirAlti: enAz.filter((v) => v < 0).length,
    }
    for (const ad of l[i].bolgeler) bolge.set(ad, [...(bolge.get(ad) || []), x])
  })
  return [...bolge].map(([ad, xs]) => {
    const enSoguk = xs.reduce((a, b) => (b.dip < a.dip ? b : a))
    return {
      ad, dip: enSoguk.dip, dipGun: enSoguk.dipGun, tepe: Math.max(...xs.map((x) => x.tepe)),
      yagis: xs.reduce((a, x) => a + x.yagis, 0) / xs.length, sifirAlti: Math.max(...xs.map((x) => x.sifirAlti)),
    }
  }).sort((a, b) => a.dip - b.dip)
}

// Excel'in Türkçe sürümünün doğrudan açtığı CSV (noktalı virgül, UTF-8 BOM).
// Çiftçinin yazdığı metin "=" gibi bir işaretle başlarsa Excel formül sanmasın diye başına ' konur.
export function csvYap(satirlar) {
  const hucre = (v) => {
    if (v == null) return ''
    if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',')
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v)
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\ufeff' + satirlar.map((s) => s.map(hucre).join(';')).join('\r\n')
}
