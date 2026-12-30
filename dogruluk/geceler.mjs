// Doğruluk ölçümlerinin ortak kısmı: her istasyon ve her akşam için ölçülen en düşük sıcaklık ile o akşam elde olan
// tahmin. Veri dogruluk/veri/ klasörüne indirilir, git'e girmez. Kaynaklar ve kurallar: docs/dogruluk-testi.md
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { donHesapla } from '../tarla-site/src/risk.js'
import { GECE_BITIS, geceyeKes, gunEkle } from '../sunucu/gece.mjs'

const VERI = new URL('./veri/', import.meta.url)
export const YILLAR = [2024, 2025, 2026] // Open-Meteo'nun eski tahmin arşivi Ocak 2024'te başlıyor
const AKSAM = 'T18:00'
const EN_COK_BOSLUK = 2 // saat; ölçümde daha uzun boşluk olan gece sayılmaz, boşluk doldurulmaz

// Konumlar WMO'nun resmi kaydından (OSCAR), Çardak NOAA'dan: NOAA listesinde Burdur ve Isparta birkaç km kaymış.
// Afyon dosyasında askeri havalimanının raporları da var; başka yerde ölçüldüğü için onlar alınmaz.
export const ISTASYONLAR = [
  { ad: 'Burdur', no: 17238, dosya: 'TUM00017238', lat: 37.722321, lon: 30.293868, rakim: 957 },
  { ad: 'Isparta', no: 17240, dosya: 'TUMU0017240', lat: 37.785101, lon: 30.566723, rakim: 997 },
  { ad: 'Süleyman Demirel Hv.', no: 17241, dosya: 'TUI0000LTFC', lat: 37.849091, lon: 30.360991, rakim: 869 },
  { ad: 'Çardak Hv.', no: 17257, dosya: 'TUI0000LTAY', lat: 37.7856, lon: 29.7013, rakim: 852 },
  { ad: 'Afyon', no: 17190, dosya: 'TUI0000LTAH', lat: 38.738343, lon: 30.560884, rakim: 1034, havalimaniHaric: true },
]

// Eşik risk.js'e ürün profiliyle verilir. 0 °C için elle yazılan ürün profili kullanılır.
export const ESIKLER = [
  { ad: '0 °C', esik: 0, sutun: 'uyari_0', profil: { urun: 'diger', urunAdi: 'Ürün', urunTur: 'agac', donem: 'cicek', esik: 0, ekipman: 'yok' } },
  { ad: '-2,2 °C', esik: -2.2, sutun: 'uyari_elma_cicek', profil: { urun: 'elma', donem: 'cicek', ekipman: 'yok' } },
]
export const uyariGider = (r) => r.seviye === 'yuksek' || r.seviye === 'kritik' // sunucu/don-gorevi.mjs ile aynı kural

async function indir(ad, url) {
  const yol = new URL(ad, VERI)
  if (!existsSync(yol)) {
    const r = await fetch(url, { redirect: 'error' })
    if (!r.ok) throw new Error(`${ad} indirilemedi (HTTP ${r.status})`)
    writeFileSync(yol, Buffer.from(await r.arrayBuffer()))
  }
  return readFileSync(yol, 'utf8')
}

// ---- Ölçüm: NOAA GHCNh, saatler UTC ----

// İstasyonun 09.00 raporunun 333 bölümü: 2sTTT gecenin en düşük termometresi (2 m, 0,1 °C), 3EsTT toprak üstü en düşük
// (çim seviyesi, tam derece). İkisi bölümün başındadır; ilerideki 2 ve 3 ile başlayan gruplar başka ölçümlerdir.
function raporEnDusuk(rapor, no) {
  if (!new RegExp(`^SYN\\d{3}${no} `).test(rapor)) return {}
  const gruplar = (rapor.split(' 333 ')[1] || '').replace('=', '').split(' ')
  const son = gruplar.findIndex((g) => /^[4-9]/.test(g))
  const bas = son < 0 ? gruplar : gruplar.slice(0, son)
  const tn = bas.find((g) => /^2[01]\d{3}$/.test(g)), tg = bas.find((g) => /^3[\d/][01]\d{2}$/.test(g))
  return {
    ...(tn && { termometre: ((tn[1] === '1' ? -1 : 1) * tn.slice(2)) / 10 }),
    ...(tg && { toprakUstu: (tg[2] === '1' ? -1 : 1) * tg.slice(3) }),
  }
}

// Akşam tarihi -> o gecenin ölçümleri (Türkiye saati)
async function geceOlcumleri(ist, yil) {
  const ad = `GHCNh_${ist.dosya}_${yil}.psv`
  const metin = await indir(ad, `https://www.ncei.noaa.gov/oa/global-historical-climatology-network/hourly/access/by-year/${yil}/psv/${ad}`)
  const [bas, ...satirlar] = metin.split(/\r?\n/).filter(Boolean).map((s) => s.split('|'))
  const no = Object.fromEntries(bas.map((s, i) => [s, i]))
  if (no.temperature == null || no.REM == null) throw new Error(`${ad} beklenen biçimde değil`)
  const geceler = new Map()
  for (const s of satirlar) {
    if (s.length !== bas.length) throw new Error(`${ad}: bozuk satır (${s[no.DATE]})`)
    const t = new Date(Date.parse(s[no.DATE] + 'Z') + 3 * 36e5).toISOString().slice(0, 16)
    const saat = t.slice(10)
    if (saat < AKSAM && saat > GECE_BITIS) continue
    const aksam = saat >= AKSAM ? t.slice(0, 10) : gunEkle(t.slice(0, 10), -1)
    if (!geceler.has(aksam)) geceler.set(aksam, { olcum: [] })
    const g = geceler.get(aksam)
    if (saat === 'T09:00') Object.assign(g, raporEnDusuk(s[no.REM], ist.no))
    // Kalite kodu: boş, 0 ve 1 geçerli; şüpheli, hatalı ve hesaplanmış değerler ölçüm sayılmaz
    if (s[no.temperature] === '' || !['', '0', '1'].includes(s[no.temperature_Quality_Code])) continue
    if (ist.havalimaniHaric && !['FM12', 'FM94_1'].includes(s[no.temperature_Report_Type])) continue
    g.olcum.push({ t, sicaklik: +s[no.temperature] })
  }
  return geceler
}

const saatFarki = (a, b) => (Date.parse(b + 'Z') - Date.parse(a + 'Z')) / 36e5
function enUzunBosluk(olcum, aksam) {
  const t = [aksam + AKSAM, ...olcum.map((o) => o.t).sort(), gunEkle(aksam, 1) + GECE_BITIS]
  return Math.max(...t.slice(1).map((x, i) => saatFarki(t[i], x)))
}

// ---- Tahmin: Open-Meteo Previous Runs, her saat için en az 24 saat önce yayımlanmış değer ----
async function eskiTahmin(ist, yil) {
  const alan = ['temperature_2m', 'cloud_cover', 'wind_speed_10m'].map((a) => a + '_previous_day1')
  const url = new URL('https://previous-runs-api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: ist.lat, longitude: ist.lon, hourly: alan.join(','),
    start_date: `${yil}-03-01`, end_date: `${yil}-06-01`, timezone: 'Europe/Istanbul',
  })
  const h = JSON.parse(await indir(`tahmin_${ist.no}_${yil}.json`, url)).hourly
  return h.time.map((t, i) => ({ t, sicaklik: h[alan[0]][i], bulut: h[alan[1]][i], ruzgar: h[alan[2]][i] }))
}

// ---- Bütün geceler ----
export async function geceleriHazirla() {
  mkdirSync(VERI, { recursive: true })
  const geceler = []
  for (const ist of ISTASYONLAR) for (const yil of YILLAR) {
    const olculen = await geceOlcumleri(ist, yil), saatler = await eskiTahmin(ist, yil)
    for (let aksam = `${yil}-03-01`; aksam <= `${yil}-05-31`; aksam = gunEkle(aksam, 1)) {
      const g = olculen.get(aksam) || { olcum: [] }
      const simdi = saatler.findIndex((s) => s.t === aksam + AKSAM)
      const kesik = geceyeKes({ saatler, simdi, anlik: saatler[simdi].sicaklik }, gunEkle(aksam, 1))
      const hava = { ...kesik, saatler: kesik.saatler.slice(simdi), simdi: 0, bas: 0 } // sadece gecenin saatleri
      const r = ESIKLER.map((e) => donHesapla(hava, e.profil, null))
      const bosluk = enUzunBosluk(g.olcum, aksam), enSoguk = hava.saatler.find((s) => s.t === r[0].enSoguk.t)
      geceler.push({
        istasyon: ist.ad, aksam, sayildi: bosluk <= EN_COK_BOSLUK, olcum_sayisi: g.olcum.length, en_uzun_bosluk_saat: bosluk,
        olculen: g.olcum.length ? Math.min(...g.olcum.map((o) => o.sicaklik)) : null,
        termometre: g.termometre ?? null, toprak_ustu: g.toprakUstu ?? null,
        tahmin_hava: Math.min(...hava.saatler.map((s) => s.sicaklik)),
        tahmin_bitki: r[0].hesap.at(-1).deger, acik_ruzgarsiz: r[0].hesap.length > 2,
        ...Object.fromEntries(ESIKLER.map((e, i) => [e.sutun, uyariGider(r[i])])),
        hava, bulut: enSoguk.bulut, ruzgar: enSoguk.ruzgar,
      })
    }
  }
  return geceler
}

const hucre = (v) => (v == null ? '' : v === true ? 'evet' : v === false ? 'hayir' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : v)
export const csvYaz = (yol, sutunlar, satirlar) =>
  writeFileSync(yol, [sutunlar, ...satirlar.map((g) => sutunlar.map((s) => hucre(g[s])))].map((s) => s.join(',')).join('\n') + '\n')
