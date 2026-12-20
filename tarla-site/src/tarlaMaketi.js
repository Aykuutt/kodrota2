// Çiftçinin tarlasının maketi: gerçek tarla şeklinde toprak blok, çevresinde çit, üstünde seçtiği ürün.
// Görünüm, tanıtım sayfasının girişindeki maketle aynı dildedir (Scene.jsx).
// Modeller: Kenney Nature Kit ve Quaternius (CC0). Bitki sayısı ve boyu temsilidir.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { modelYukle, ornekle, matris } from './modeller.js'
import { pancarBitkisi } from './pancar.js'
import { makeSoilTexture } from './Scene.jsx'
import { govdeGeo, yaprakGeo, meyveGeo } from './agacModeli.js'

const BOY = 64 // tarlanın en uzun yanı, maket birimi
const DERIN = 7 // toprak bloğun kalınlığı
const ZEMIN = '#f5f5f7'
const GOVDE = 0x7b5a41
const YESIL = 0x5aa83c

// sira: [sıra üstü, sıra arası] en az mesafe, enCok: bitki sayısı sınırı, pay: kenardan boşluk
const AGAC = { sira: [4.3, 4.8], enCok: 260, pay: 2 }
const SIK = { sira: [0.9, 1.1], enCok: 2600, pay: 0.7 }
const SEYREK = { sira: [1.6, 1.8], enCok: 1300, pay: 0.9 }

// yaprak ve cicek: renk listesi (ilki tacın iç rengi); adet: yaprak kümesi başına meyve
const agac = (tac, boy, yaprak, cicek, meyve, cap, adet) => ({ ...AGAC, ciz: agaclar, tac, boy, yaprak, cicek, meyve, cap, adet })
const YAPRAK = [0x4a8a2f, 0x5c9f38, 0x6fb044, 0x84bf52]
const KOYU = [0x3a7a2e, 0x468b35, 0x569b3e, 0x6aab49]
const BEYAZ = [0xf3d9df, 0xfff6f7, 0xffffff, 0xfbdfe7, 0x9cc46a]
const PEMBE = [0xeaa3bb, 0xf9c6d6, 0xffdfe8, 0xf3aec5, 0x8fb95e]
const bitki = (model, boy, duzen = SEYREK, ek = {}) => ({ ...duzen, ciz: bitkiler, model, boy, yaprak: YESIL, ...ek })

const BICIM = {
  elma: agac('yuvarlak', 5.4, YAPRAK, BEYAZ, 0xd8262c, 0.03, 4),
  kiraz: agac('dik', 5.6, KOYU, PEMBE, 0xa80f2d, 0.019, 9),
  zeytin: agac('yayvan', 4.8, [0x6f8058, 0x8b9b72, 0xa5b18c, 0x7d8f63], [0x9aa56c, 0xd9dcae, 0xeef0cf, 0x8b9b72], 0x39283c, 0.017, 7),
  yonca: { sira: [1.1, 1.1], enCok: 2600, pay: 0.5, ciz: yonca },
  pancar: { ...SIK, ciz: pancar },
}

// Elle yazılan ürünler: adı tanınırsa benzer model, tanınmazsa türüne göre genel model
const TANINAN = [
  [/buğday|arpa|yulaf|çavdar|tritikale|çeltik|pirinç/, bitki('crops_wheatStageB.glb', 1.2, SIK, { tahil: true })],
  [/mısır|darı|sorgum/, bitki('crops_cornStageD.glb', 2.8, SEYREK, { yaprak: 0x3f8a2e })],
  [/havuç/, bitki('crop_carrot.glb', 1.1, SIK)],
  [/turp|şalgam|soğan|sarımsak|kereviz/, bitki('crop_turnip.glb', 1.1, SIK)],
  [/karpuz|kavun/, bitki('crop_melon.glb', 1, SEYREK, { yaprak: 0x3a7d33 })],
  [/kabak/, bitki('crop_pumpkin.glb', 1)],
  [/domates|biber|çilek/, bitki('plant_bushDetailed.glb', 1.1, SEYREK, { meyve: 0xd62828 })],
  [/patlıcan/, bitki('plant_bushDetailed.glb', 1.1, SEYREK, { meyve: 0x43264f })],
  [/pamuk/, bitki('plant_bushDetailed.glb', 1.1, SEYREK, { meyve: 0xf7f5ee })],
  [/ayçiçe/, { ...SEYREK, ciz: aycicegi }],
  [/portakal|mandalina|greyfurt/, agac('yuvarlak', 4.8, KOYU, BEYAZ, 0xf58a1f, 0.032, 5)],
  [/kayısı|şeftali|nektarin|trabzon/, agac('yuvarlak', 5, YAPRAK, PEMBE, 0xf49a3c, 0.028, 5)],
  [/limon/, agac('yuvarlak', 4.8, KOYU, BEYAZ, 0xf2d02c, 0.028, 5)],
  [/ayva|armut/, agac('dik', 5.6, YAPRAK, BEYAZ, 0xd3c63e, 0.03, 4)],
  [/erik|incir|üzüm|dut/, agac('yuvarlak', 4.8, KOYU, BEYAZ, 0x54306e, 0.024, 6)],
  [/vişne/, agac('dik', 5.2, KOYU, BEYAZ, 0xc01030, 0.019, 9)],
  [/nar/, agac('yuvarlak', 4.6, YAPRAK, [0xc9402b, 0x6fb044, 0xe8593a, 0x5c9f38, 0x84bf52], 0xc2273a, 0.034, 4)],
  [/badem/, agac('yuvarlak', 5, YAPRAK, PEMBE, 0xa58a5a, 0.02, 5)],
  [/ceviz|fındık|fıstık|kestane/, agac('yuvarlak', 6.2, KOYU, YAPRAK, 0x8fae4a, 0.022, 5)],
]
const bicimSec = (urun, ad, tur) =>
  BICIM[urun]
  || TANINAN.find(([re, b]) => re.test((ad || '').toLocaleLowerCase('tr-TR')) && (b.ciz === agaclar) === (tur === 'agac'))?.[1]
  || (tur === 'agac' ? agac('yuvarlak', 5.2, YAPRAK, BEYAZ, null) : bitki('plant_bushDetailed.glb', 1))

// Sabit tohumlu rastgele: aynı tarla her açılışta aynı görünsün
function rastgele(s) {
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

// Noktanın tarlanın içinde ve kenardan en az `pay` uzakta olup olmadığı
function icinde(x, z, halka, pay) {
  let ic = false
  for (let i = 0, j = halka.length - 1; i < halka.length; j = i++) {
    const [ax, az] = halka[i], [bx, bz] = halka[j]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) ic = !ic
    const dx = bx - ax, dz = bz - az
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) < pay) return false
  }
  return ic
}

const kenarlar = (halka) => halka.map(([ax, az], i) => {
  const [bx, bz] = halka[(i + 1) % halka.length]
  return { ax, az, dx: bx - ax, dz: bz - az, boy: Math.hypot(bx - ax, bz - az) }
})

// ---------- Bitkiler ----------
// Kenney renkleri turkuaza kaçıyor ve metalik geliyor: doğal, mat renklere çevir
const yaprakMi = (mat) => /grass|leafsGreen|leafsDark/i.test(mat.name)
const boya = (yaprak, tahil) => (mat) => {
  mat.metalness = 0
  mat.roughness = 1
  if (tahil) mat.color.set(/default/i.test(mat.name) ? 0xe8cf86 : 0xc99a3f)
  else if (yaprakMi(mat)) mat.color.set(yaprak)
  else if (/leafsFall/i.test(mat.name)) mat.color.set(0xe8792b) // havuç ve kabak gövdesi
  else if (/yellow|^corn/i.test(mat.name)) mat.color.set(0xe3a21f)
  else if (/purple/i.test(mat.name)) mat.color.set(0x7d52c4)
  else if (/woodBark/i.test(mat.name)) mat.color.set(GOVDE)
}

// Hafif rüzgâr: yükseldikçe daha çok sallanır. Boyu 1'e getirilmiş modeller için
const zaman = { value: 0 }
const ruzgar = (mat, guc = 0.035) => {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uZaman = zaman
    sh.vertexShader = 'uniform float uZaman;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float faz = instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.22;
      transformed.x += sin(uZaman * 1.6 + faz + position.y * 2.0) * ${guc.toFixed(3)} * position.y * position.y;
      transformed.z += cos(uZaman * 1.2 + faz) * ${(guc / 2).toFixed(3)} * position.y * position.y;`)
    // Yaprak kartlarının arka yüzü kararmasın: iki yüz de tacın normaliyle aydınlansın
    if (mat.userData.yaprak) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
  }
}

// Her bitkide hafif ton farkı: tarla tek kalıptan çıkmış gibi durmasın
const tonlar = (n, r) => Array.from({ length: n }, () => { const k = 0.86 + r() * 0.26; return new THREE.Color(k * (0.96 + r() * 0.1), k, k * 0.94) })

// Hazır modeli çoğaltır, dibini koyu ucunu açık yapar
function dik(model, mx, r, malzemeAyari, guc) {
  const g = ornekle(model, mx, { renkler: tonlar(mx.length, r), malzemeAyari: (m) => { malzemeAyari(m); m.vertexColors = true; ruzgar(m, guc) } })
  g.traverse((m) => {
    if (!m.isMesh) return
    const p = m.geometry.attributes.position
    const renk = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) renk.fill(0.6 + 0.65 * Math.min(1, Math.max(0, p.getY(i))), i * 3, i * 3 + 3)
    m.geometry.setAttribute('color', new THREE.BufferAttribute(renk, 3))
  })
  return g
}

// Yaprak kümesinin yüzeyine dağılmış meyveler
function meyveler(model, r, adet = 14) {
  const parcalar = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  model.updateMatrixWorld(true)
  model.traverse((m) => {
    if (!m.isMesh || !yaprakMi(m.material)) return
    const p = m.geometry.attributes.position, ix = m.geometry.index
    const n = (ix ? ix.count : p.count) / 3
    const oku = (v, k) => v.fromBufferAttribute(p, ix ? ix.getX(k) : k).applyMatrix4(m.matrixWorld)
    for (let t = 0; t < n; t += Math.max(1, Math.floor(n / adet))) {
      oku(a, t * 3); oku(b, t * 3 + 1); oku(c, t * 3 + 2)
      const g = new THREE.SphereGeometry(r, 7, 5)
      g.translate((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3)
      parcalar.push(g)
    }
  })
  return parcalar.length ? mergeGeometries(parcalar) : null
}

function cogalt(geo, ayar, matrisler, renkler) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, ...ayar })
  ruzgar(mat)
  const im = new THREE.InstancedMesh(geo, mat, matrisler.length)
  renkler?.forEach((c, i) => im.setColorAt(i, c))
  matrisler.forEach((m, i) => im.setMatrixAt(i, m))
  im.castShadow = im.receiveShadow = true
  return im
}

// İki farklı ağaç biçimi karışık dikilir
function agaclar(grup, b, donem, noktalar, r) {
  const mx = noktalar.map(([x, z]) => matris(x, 0, z, r() * 6.28, b.boy * (0.88 + r() * 0.24)))
  const ciplak = donem === 'uyku' || donem === 'uyanma'
  const cicekli = donem === 'cicek' || donem === 'pembe'
  const ham = donem === 'tutum' // yeni tutmuş meyve küçük ve yeşil
  for (const k of [0, 1]) {
    const m = mx.filter((_, i) => i % 2 === k)
    if (!m.length) continue
    const tohum = 11 + k * 12 // gövde, yaprak ve meyve aynı iskeletten çıksın
    const ek = (geo, ayar, renkler) => grup.add(cogalt(geo, ayar, m, renkler))
    ek(govdeGeo(b.tac, rastgele(tohum), ciplak), { color: GOVDE })
    if (donem === 'uyanma') ek(meyveGeo(b.tac, 0.011, 14, rastgele(tohum)), { color: 0xa3cf6b })
    if (ciplak) continue
    ek(yaprakGeo(b.tac, donem === 'pembe' ? PEMBE : cicekli ? b.cicek : b.yaprak, rastgele(tohum)), { vertexColors: true, side: THREE.DoubleSide, userData: { yaprak: true } }, tonlar(m.length, r))
    if (b.meyve != null && (donem === 'meyve' || ham)) {
      ek(meyveGeo(b.tac, b.cap * (ham ? 0.6 : 1), b.adet, rastgele(tohum)), { color: ham ? 0xa5c94a : b.meyve, roughness: 0.45 })
    }
  }
}

async function bitkiler(grup, b, donem, noktalar, r) {
  if (donem === 'bos') return
  const fide = donem === 'fide'
  const boy = fide ? Math.min(0.95, b.boy * 0.8) : b.boy
  const mx = noktalar.map(([x, z]) => matris(x, 0, z, r() * 6.28, boy * (0.85 + r() * 0.3)))
  const model = await modelYukle(fide ? 'crops_leafsStageA.glb' : b.model, 1)
  grup.add(dik(model, mx, r, boya(fide ? 0x8ccb55 : b.yaprak, b.tahil && !fide), b.tahil ? 0.12 : 0.05))
  if (b.meyve != null && !fide) {
    const m = meyveler(model, 0.13, 8)
    m?.translate(0, 0.1, 0)
    if (m) grup.add(cogalt(m, { color: b.meyve, roughness: 0.45 }, mx))
  }
}

// Ayçiçeği: sap, yapraklar, güneşe dönük baş (boyu 1 birim)
function aycicegiGeo() {
  const parca = []
  const ek = (g, renk) => {
    const c = new THREE.Color(renk), n = g.attributes.position.count
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3))
    g.deleteAttribute('uv')
    parca.push(g.index ? g.toNonIndexed() : g)
  }
  const sap = new THREE.CylinderGeometry(0.014, 0.022, 0.86, 5)
  sap.translate(0, 0.43, 0)
  ek(sap, 0x5a8f3a)
  for (let i = 0; i < 6; i++) {
    const y = new THREE.SphereGeometry(0.5, 6, 3)
    y.scale(0.26, 0.02, 0.15)
    y.translate(0.14, 0, 0)
    y.rotateZ(0.35)
    y.rotateY(i * 2.4)
    y.translate(0, 0.2 + i * 0.1, 0)
    ek(y, i % 2 ? 0x4a8a34 : 0x5c9f3f)
  }
  const bas = (g, renk) => { g.rotateX(0.95); g.translate(0, 0.9, 0.03); ek(g, renk) }
  const gobek = new THREE.SphereGeometry(0.085, 10, 5)
  gobek.scale(1, 0.4, 1)
  bas(gobek, 0x4e2f17)
  for (let i = 0; i < 16; i++) {
    const t = new THREE.SphereGeometry(0.5, 5, 3)
    t.scale(0.13, 0.015, 0.05)
    t.translate(0.125, i % 2 ? 0.006 : -0.006, 0)
    t.rotateY((i / 16) * Math.PI * 2)
    bas(t, i % 2 ? 0xf7bd1e : 0xffd044)
  }
  return mergeGeometries(parca)
}

async function aycicegi(grup, b, donem, noktalar, r) {
  if (donem === 'bos' || donem === 'fide') return bitkiler(grup, { ...b, boy: 1.2 }, donem, noktalar, r)
  // Başlar doğuya bakar: hepsi aynı yöne dönük
  const mx = noktalar.map(([x, z]) => matris(x, 0, z, Math.PI / 2 + (r() - 0.5) * 0.5, 2.5 * (0.88 + r() * 0.24)))
  grup.add(cogalt(aycicegiGeo(), { vertexColors: true }, mx, tonlar(mx.length, r)))
}

async function yonca(grup, b, donem, noktalar, r) {
  const boy = { kis: 0.25, surgun: 0.4, buyume: 0.6 }[donem]
  const mx = noktalar.map(([x, z]) =>
    matris(x + (r() - 0.5) * 0.5, 0, z + (r() - 0.5) * 0.5, r() * 6.28, 1).scale(new THREE.Vector3(0.42, boy, 0.42)))
  grup.add(dik(await modelYukle('grass_leafsLarge.glb', 1), mx, r, boya(donem === 'kis' ? 0x98a25f : 0x4d9138)))
  if (donem !== 'buyume') return
  const cm = noktalar.filter(() => r() < 0.3).map(([x, z]) => matris(x, 0, z, r() * 6.28, 0.95))
  if (cm.length) grup.add(dik(await modelYukle('flower_purpleA.glb', 1), cm, r, boya(YESIL)))
}

// Girişteki maketle aynı pancar bitkisi
async function pancar(grup, b, donem, noktalar, r) {
  if (donem === 'bos') return
  const bicim = { fide: [5, 0.4], gelisme: [10, 0.78], hasat: [11, 0.95] }[donem]
  const mx = noktalar.map(([x, z]) => matris(x, 0, z, r() * 6.28, 0.85 + r() * 0.3))
  grup.add(ornekle(pancarBitkisi({ yaprakSayisi: bicim[0], boy: bicim[1], tohum: 11 }), mx, { renkler: tonlar(mx.length, r).map((c) => c.multiplyScalar(1.35)) }))
}

// ---------- Toprak blok ----------
// Kesit yüzü: koyu üst toprak, açık alt toprak, taşlar
function kesitDokusu() {
  const W = 512, H = 224
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  const r = rastgele(5)
  const grd = g.createLinearGradient(0, 0, 0, H)
  ;[[0, '#3b2717'], [0.17, '#4a3220'], [0.21, '#6e4c2f'], [0.55, '#7d5a3a'], [0.6, '#9a7852'], [1, '#ad8c63']].forEach(([t, k]) => grd.addColorStop(t, k))
  g.fillStyle = grd
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < W * H * 0.012; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,240,210,0.12)'
    g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2)
  }
  for (let i = 0; i < 34; i++) {
    const t = 3 + r() * 8
    g.fillStyle = ['#8d877f', '#a29a8c', '#756e66'][i % 3]
    g.beginPath()
    g.ellipse(14 + r() * (W - 28), H * (0.6 + r() * 0.36), t * 1.4, t, r() * 3, 0, Math.PI * 2)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

function blok(halka) {
  const p = [], uv = [], ix = []
  let u = 0
  kenarlar(halka).forEach(({ ax, az, dx, dz, boy }, i) => {
    const u2 = u + boy / 16
    p.push(ax, 0, az, ax + dx, 0, az + dz, ax, -DERIN, az, ax + dx, -DERIN, az + dz)
    uv.push(u, 1, u2, 1, u, 0, u2, 0)
    const k = i * 4
    ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
    u = u2
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(ix)
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: kesitDokusu(), side: THREE.DoubleSide }))
}

// Bahçe zemini: sıra arası çim, ağaç dibi toprak bant
function bahceDokusu() {
  const N = 256
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')
  const r = rastgele(9)
  g.fillStyle = '#6f9448'
  g.fillRect(0, 0, N, N)
  const leke = (n, y0, y1, renkler, s) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = renkler[Math.floor(r() * renkler.length)]
      g.fillRect(r() * N, y0 + r() * (y1 - y0), 1 + r() * s, 1 + r() * s)
    }
  }
  leke(5200, 0, N, ['#5f8640', '#7da554', '#88ad5c', '#56793a', '#94b368'], 3)
  leke(2600, N * 0.36, N * 0.64, ['#7a5a3c', '#8a6846', '#6b4d32', '#94724e'], 6)
  leke(1500, N * 0.4, N * 0.6, ['#7a5a3c', '#8a6846', '#6b4d32'], 8)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

// Çit dibindeki çim şerit
function cimSerit(halka, sol) {
  const EN = 0.75, p = []
  for (const { ax, az, dx, dz, boy } of kenarlar(halka)) {
    const nx = ((sol ? -dz : dz) / boy) * EN, nz = ((sol ? dx : -dx) / boy) * EN
    const A = [ax, 0.03, az], B = [ax + dx, 0.03, az + dz], C = [ax + dx + nx, 0.03, az + dz + nz], D = [ax + nx, 0.03, az + nz]
    p.push(...A, ...B, ...C, ...A, ...C, ...D)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x6c9445, side: THREE.DoubleSide }))
  m.receiveShadow = true
  return m
}

// Bloğun altındaki yumuşak gölge
function yerGolgesi() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(128, 128, 20, 128, 128, 128)
  gr.addColorStop(0, 'rgba(60,50,40,0.38)')
  gr.addColorStop(0.55, 'rgba(60,50,40,0.16)')
  gr.addColorStop(1, 'rgba(60,50,40,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(c)
}

function citKonumlari(halka) {
  const PANEL = 6.3
  return kenarlar(halka).flatMap(({ ax, az, dx, dz, boy }) => {
    const n = Math.max(1, Math.round(boy / PANEL))
    return Array.from({ length: n }, (_, i) =>
      matris(ax + (dx * (i + 0.5)) / n, 0, az + (dz * (i + 0.5)) / n, -Math.atan2(dz, dx)).scale(new THREE.Vector3(boy / n / PANEL, 1, 1)))
  })
}

function sil(nesne) {
  nesne.removeFromParent()
  nesne.traverse((m) => {
    if (!m.isMesh) return
    m.geometry.dispose()
    ;[].concat(m.material).forEach((x) => x.dispose())
    m.dispose?.()
  })
}

// sinir: tarla sınırı [x, z] (metre oranlı herhangi bir birim, -z kuzey)
// degisti: sahne değişince çağrılır (gölge yeniden hesaplansın diye)
export function maketKur(sinir, degisti) {
  const xs = sinir.map((p) => p[0]), zs = sinir.map((p) => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
  const k = BOY / Math.max(x1 - x0, z1 - z0)
  const halka = sinir
    .map(([x, z]) => [(x - (x0 + x1) / 2) * k, (z - (z0 + z1) / 2) * k])
    .filter((p, i, a) => { const o = a[(i + a.length - 1) % a.length]; return Math.hypot(p[0] - o[0], p[1] - o[1]) > 0.01 })

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(ZEMIN)
  scene.add(new THREE.HemisphereLight(0xf2f6ff, 0x9a8f74, 2))
  const gunes = new THREE.DirectionalLight(0xfff1d6, 2.5)
  gunes.position.set(60, 120, 40)
  gunes.castShadow = true
  gunes.shadow.mapSize.set(2048, 2048)
  Object.assign(gunes.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 10, far: 260 })
  gunes.shadow.bias = -0.0006
  gunes.shadow.normalBias = 0.04
  scene.add(gunes, blok(halka))
  const golge = new THREE.Mesh(
    new THREE.PlaneGeometry((x1 - x0) * k * 1.7 + 14, (z1 - z0) * k * 1.7 + 14),
    new THREE.MeshBasicMaterial({ map: yerGolgesi(), transparent: true, depthWrite: false })
  )
  golge.rotation.x = -Math.PI / 2
  golge.position.y = -DERIN - 0.05
  scene.add(golge)

  // Sıralar tarlanın en uzun kenarına paralel; toprak dokusu da aynı yönde
  const uzun = kenarlar(halka).sort((a, b) => b.boy - a.boy)[0]
  const aci = Math.atan2(uzun.dz, uzun.dx), c = Math.cos(aci), s = Math.sin(aci)
  const don = halka.map(([x, z]) => [x * c + z * s, -x * s + z * c])
  const us = don.map((p) => p[0]), vs = don.map((p) => p[1])
  const u0 = Math.min(...us), v0 = Math.min(...vs)
  const alan = Math.abs(THREE.ShapeUtils.area(halka.map(([x, z]) => new THREE.Vector2(x, z))))

  const ustGeo = new THREE.ShapeGeometry(new THREE.Shape(halka.map(([x, z]) => new THREE.Vector2(x, -z))))
  ustGeo.rotateX(-Math.PI / 2)
  const doku = makeSoilTexture(1)
  const ust = new THREE.Mesh(ustGeo, new THREE.MeshStandardMaterial({ map: doku.map, bumpMap: doku.bump, bumpScale: 2.5, roughness: 0.95, metalness: 0, color: 0xffe9d2 }))
  ust.receiveShadow = true
  scene.add(ust)
  const bahce = bahceDokusu()
  const sol = THREE.ShapeUtils.area(halka.map(([x, z]) => new THREE.Vector2(x, z))) > 0
  scene.add(cimSerit(halka, sol))
  Object.values(doku).forEach((t) => t.repeat.set(1, 1))
  const dokuSer = (ara, en = 6.4) => {
    const p = ustGeo.attributes.position, uv = ustGeo.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i)
      uv.setXY(i, (x * c + z * s) / en, (-x * s + z * c - v0) / ara)
    }
    uv.needsUpdate = true
  }

  let kapandi = false, urunGrubu = null, no = 0
  modelYukle('Fence.fbx', 1.2).then((m) => {
    if (kapandi) return
    scene.add(ornekle(m, citKonumlari(halka), { malzemeAyari: (mat) => { mat.color?.multiplyScalar(1.6); if ('shininess' in mat) mat.shininess = 4 } }))
    degisti()
  }).catch((e) => console.error('Çit modeli yüklenemedi', e))

  // Çit dibinde ot ve çiçek tutamları
  const r0 = rastgele(77), ot = [], cicek = []
  for (const { ax, az, dx, dz, boy } of kenarlar(halka)) {
    for (let t = 0.4; t < boy; t += 0.9) {
      const q = 0.3 + r0() * 0.35, w = (t + r0() * 0.5) / boy
      if (w > 1) continue
      const x = ax + dx * w + ((sol ? -dz : dz) / boy) * q, z = az + dz * w + ((sol ? dx : -dx) / boy) * q
      ;(r0() < 0.16 ? cicek : ot).push(matris(x, 0.02, z, r0() * 6.28, 0.45 + r0() * 0.35))
    }
  }
  ;[['grass.glb', ot], ['flower_yellowA.glb', cicek]].forEach(([ad, mx]) => mx.length && modelYukle(ad, 1).then((m) => {
    if (kapandi) return
    scene.add(dik(m, mx, r0, boya(0x6fa845)))
    degisti()
  }).catch((e) => console.error('Ot modeli yüklenemedi', e)))

  // Ürünü diker; profil değişince yeniden çağrılır
  const ek = async ({ urun, donem, ad, tur }) => {
    const bu = ++no
    let b = bicimSec(urun, ad, tur)
    const seyrelt = Math.max(1, Math.sqrt(alan / (b.sira[0] * b.sira[1] * b.enCok)))
    // İnce uzun tarlada büyük ağaç sığmaz: yeterince bitki girene kadar boyu ve aralığı küçült
    let ara, noktalar
    for (let q = 1; q > 0.25; q *= 0.85) {
      noktalar = []
      ara = b.sira[1] * seyrelt * q
      const adim = b.sira[0] * seyrelt * q
      for (let v = v0 + ara / 2; v < Math.max(...vs); v += ara) {
        for (let u = u0 + adim / 2; u < Math.max(...us); u += adim) {
          const x = u * c - v * s, z = u * s + v * c
          if (icinde(x, z, halka, b.pay * q)) noktalar.push([x, z])
        }
      }
      if (noktalar.length >= 40) {
        if (b.boy) b = { ...b, boy: b.boy * q }
        break
      }
      if (q * 0.85 <= 0.25 && b.boy) b = { ...b, boy: b.boy * q }
    }
    const yeni = new THREE.Group()
    if (noktalar.length) await b.ciz(yeni, b, donem, noktalar, rastgele(42))
    if (kapandi || bu !== no) return sil(yeni)
    if (urunGrubu) sil(urunGrubu)
    urunGrubu = yeni
    scene.add(yeni)
    const agacli = b.ciz === agaclar
    ust.material.map = agacli ? bahce : doku.map
    ust.material.bumpMap = agacli ? null : doku.bump
    ust.material.color.set(agacli ? (donem === 'uyku' ? 0xe0d3b4 : 0xffffff) : 0xffe9d2) // kışın çim soluk
    ust.material.needsUpdate = true
    dokuSer(ara, agacli ? ara : 6.4)
    degisti()
  }

  return {
    scene,
    ek,
    esinti: (t) => { zaman.value = t },
    kapat() {
      kapandi = true
      ;[...scene.children].forEach(sil)
      doku.map.dispose()
      bahce.dispose()
      doku.bump.dispose()
    },
  }
}
