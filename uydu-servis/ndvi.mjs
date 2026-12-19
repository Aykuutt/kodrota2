// Bir tarla için NDVI zaman serisi + son açık günün görüntüleri.
// Çalıştır: node ndvi.mjs
// Çıktı: cikti/ndvi-seri.json, cikti/gercek-renk.png, cikti/ndvi.png

import { mkdir, writeFile } from 'node:fs/promises'
import { TARLA, geoBounds, bboxOf, olcu, aralik, kaynakNotu, ndviSerisi, goruntu, GERCEK_RENK, NDVI_RENK } from './uydu.mjs'

const GUN = 180 // kaç gün geriye bakılsın
const MIN_ACIK = 0.8 // tarlanın en az bu kadarı bulutsuz olmalı

const bounds = geoBounds(TARLA.sinir)
// Tarih, Türkiye saatiyle YYYY-AA-GG
const gun = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d)

// Görüntü boyutu: tarlanın en-boy oranını koru, genişlik 512 px
const { genislikM, yukseklikM } = olcu(bboxOf(TARLA.sinir))
const boyut = { width: 512, height: Math.max(1, Math.round((512 * yukseklikM) / genislikM)) }

const { from, to } = aralik(GUN)
console.log(`${TARLA.ad}: ${gun(from)} → ${gun(to)} arası NDVI serisi alınıyor...`)

const tumu = await ndviSerisi(bounds, from, to)
const seri = tumu.filter((s) => s.acikOran >= MIN_ACIK && s.ortalama !== null)
console.log(`✓ ${tumu.length} uydu geçişi, bunlardan ${seri.length} tanesi tarla üzerinde açık (≥ %${MIN_ACIK * 100}).`)
for (const s of seri) console.log(`  ${s.tarih}  NDVI ort: ${s.ortalama.toFixed(2)}  (açık: %${Math.round(s.acikOran * 100)})`)

const son = seri.at(-1)
await mkdir(new URL('./cikti/', import.meta.url), { recursive: true })

if (son) {
  console.log(`Son açık gün ${son.tarih}: görüntüler alınıyor...`)
  const [rgb, ndviPng] = await Promise.all([
    goruntu(bounds, GERCEK_RENK, son.tarih, boyut),
    goruntu(bounds, NDVI_RENK, son.tarih, boyut),
  ])
  await writeFile(new URL('./cikti/gercek-renk.png', import.meta.url), rgb)
  await writeFile(new URL('./cikti/ndvi.png', import.meta.url), ndviPng)
  console.log('✓ cikti/gercek-renk.png ve cikti/ndvi.png kaydedildi.')
} else {
  console.log('! Bu aralıkta tarla üzerinde açık gün bulunamadı, görüntü alınmadı.')
}

const ozet = {
  tarla: TARLA,
  aralik: { from: gun(from), to: gun(to) },
  seri,
  sonAcikGun: son?.tarih ?? null,
  kaynak: kaynakNotu(to.getUTCFullYear()),
}
await writeFile(new URL('./cikti/ndvi-seri.json', import.meta.url), JSON.stringify(ozet, null, 2))
console.log('✓ cikti/ndvi-seri.json kaydedildi.')
