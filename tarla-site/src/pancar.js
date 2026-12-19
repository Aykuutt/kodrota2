// Kodla üretilen şeker pancarı: hazır model yerine, hafif ve gerçekçi.
// Yapraklar: kıvrık ve çanak gibi bükülmüş düzlemler; şekil, kırmızı orta damar/sap ve
// yan damarlar tuval dokusunda çizilir (alphaTest ile kenar kesilir).
// Kök: toprağa yarı gömülü kırmızı pancar. Taban y=0, Scene.jsx'teki ornekle() ile çoğaltılır.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Sabit tohumlu rastgele: her açılışta aynı yaprak
function rastgele(tohum) {
  let s = tohum >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

// Yaprak dokusu. Tuvalin altı = yaprak tabanı (sap), üstü = uç.
// hasta: kahverengi Cercospora lekeleri ve kenarlarda sararma.
function yaprakDokusu(hasta) {
  const W = 256, H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  const r = rastgele(hasta ? 7 : 3)
  const SAP = 0.3 // alt %30 sap, üstü yaprak ayası

  // Yaprak ayası: oval, kenarı dalgalı
  const kenar = []
  const N = 60
  for (let i = 0; i <= N; i++) {
    const t = i / N // 0 taban, 1 uç
    let gen = Math.sin(Math.PI * Math.pow(t, 0.8)) * (1 - 0.25 * t)
    gen *= 1 + 0.07 * Math.sin(t * 38) + 0.03 * Math.sin(t * 91)
    kenar.push([t, gen])
  }
  const ys = (t) => H - (SAP + t * (1 - SAP)) * H
  g.beginPath()
  g.moveTo(W / 2, ys(0))
  kenar.forEach(([t, gen]) => g.lineTo(W / 2 + gen * W * 0.46, ys(t)))
  for (let i = kenar.length - 1; i >= 0; i--) {
    const [t, gen] = kenar[i]
    g.lineTo(W / 2 - gen * W * 0.46 * (1 + 0.04 * Math.sin(t * 53)), ys(t))
  }
  g.closePath()
  const gr = g.createLinearGradient(0, H, 0, 0)
  gr.addColorStop(0, '#2f6b22')
  gr.addColorStop(0.5, '#3f8a2c')
  gr.addColorStop(1, '#4d9a33')
  g.fillStyle = gr
  g.fill()
  g.save()
  g.clip()

  // Yüzey dokusu: kabarcıklı, parlak/koyu benekler
  for (let i = 0; i < 900; i++) {
    const x = r() * W, y = r() * H * (1 - SAP)
    g.fillStyle = r() < 0.5 ? 'rgba(120,190,80,0.10)' : 'rgba(10,40,10,0.12)'
    g.beginPath()
    g.arc(x, y, 2 + r() * 5, 0, Math.PI * 2)
    g.fill()
  }
  // Kenara doğru hafif koyulaşma
  const rad = g.createRadialGradient(W / 2, H * 0.4, 10, W / 2, H * 0.4, W * 0.7)
  rad.addColorStop(0, 'rgba(0,0,0,0)')
  rad.addColorStop(1, 'rgba(10,30,5,0.35)')
  g.fillStyle = rad
  g.fillRect(0, 0, W, H)

  // Yan damarlar: orta damardan yukarı doğru kavisli
  for (let i = 0; i < 9; i++) {
    const t = 0.08 + i * 0.1
    const y0 = ys(t)
    for (const yon of [-1, 1]) {
      g.strokeStyle = 'rgba(200,70,80,0.55)'
      g.lineWidth = 2.2 - t * 1.2
      g.beginPath()
      g.moveTo(W / 2, y0)
      g.quadraticCurveTo(W / 2 + yon * W * 0.2, y0 - H * 0.03, W / 2 + yon * W * 0.42, y0 - H * 0.09)
      g.stroke()
    }
  }

  if (hasta) {
    // Kenarlarda sararma
    for (let i = 0; i < 14; i++) {
      const t = r()
      const yon = r() < 0.5 ? -1 : 1
      const x = W / 2 + yon * W * (0.25 + r() * 0.15)
      const y = ys(t * 0.9 + 0.05)
      const sg = g.createRadialGradient(x, y, 2, x, y, 30 + r() * 25)
      sg.addColorStop(0, 'rgba(214,190,60,0.85)')
      sg.addColorStop(1, 'rgba(214,190,60,0)')
      g.fillStyle = sg
      g.fillRect(0, 0, W, H)
    }
    // Lekeler: gri merkez, kahve gövde, mor-kırmızı halka
    for (let i = 0; i < 46; i++) {
      const x = W / 2 + (r() - 0.5) * W * 0.75
      const y = ys(0.05 + r() * 0.85)
      const rr = 3 + r() * 5
      g.fillStyle = 'rgba(110,30,50,0.8)'
      g.beginPath(); g.arc(x, y, rr * 1.35, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#6b4a2b'
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#b9b0a0'
      g.beginPath(); g.arc(x, y, rr * 0.45, 0, Math.PI * 2); g.fill()
    }
  }
  g.restore()

  // Orta damar + sap: tabanda kalın ve koyu kırmızı, uca doğru incelir
  for (let k = 0; k < 2; k++) {
    g.beginPath()
    g.moveTo(W / 2, H)
    const gen0 = k ? 5 : 12, gen1 = k ? 1 : 3
    for (let i = 0; i <= 30; i++) {
      const v = i / 30
      g.lineTo(W / 2 + (gen0 + (gen1 - gen0) * v) / 2, H - v * H * 0.97)
    }
    for (let i = 30; i >= 0; i--) {
      const v = i / 30
      g.lineTo(W / 2 - (gen0 + (gen1 - gen0) * v) / 2, H - v * H * 0.97)
    }
    g.closePath()
    g.fillStyle = k ? 'rgba(240,120,140,0.7)' : '#a3203a'
    g.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Tek yaprak: taban orijinde, +Z yönünde uzanır, yukarı kalkıp uca doğru sarkar.
function yaprakGeo(boy, en, kalkis, sarkma, canak) {
  const geo = new THREE.PlaneGeometry(1, 1, 2, 6)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) // -0.5..0.5 enine
    const t = p.getY(i) + 0.5 // 0 taban, 1 uç
    // Orta hat: açı tabanda kalkis, uçta kalkis - sarkma (adım adım topla)
    let f = 0, y = 0
    const adim = 8
    for (let k = 0; k < adim; k++) {
      const tt = ((k + 0.5) / adim) * t
      const a = kalkis - sarkma * tt * tt
      f += Math.cos(a) * (t / adim) * boy
      y += Math.sin(a) * (t / adim) * boy
    }
    const x = u * en
    // Çanak: kenarlar yukarı kıvrık, sap kısmında yok
    const cn = canak * (2 * u) * (2 * u) * Math.min(1, t * 2)
    p.setXYZ(i, x, y + cn, f)
  }
  geo.computeVertexNormals()
  return geo
}

const dokular = {}
function malzemeler(hasta) {
  const k = hasta ? 'h' : 's'
  if (!dokular[k]) {
    dokular[k] = {
      yaprak: new THREE.MeshStandardMaterial({
        map: yaprakDokusu(hasta), alphaTest: 0.5, side: THREE.DoubleSide,
        // gölgede kalan iç yapraklar simsiyah olmasın: dokunun hafif kendi ışığı
        emissive: 0x2a2a2a,
        roughness: 0.55, metalness: 0, name: 'pancar-yaprak',
      }),
      kok: new THREE.MeshStandardMaterial({ color: 0x8a1f3c, roughness: 0.6, name: 'pancar-kok' }),
    }
  }
  dokular[k].yaprak.emissiveMap = dokular[k].yaprak.map
  return dokular[k]
}

// Bir pancar bitkisi (THREE.Group). yaprakSayisi ve boy ile iki büyüme evresi yapılır.
export function pancarBitkisi({ yaprakSayisi = 10, boy = 0.75, hasta = false, tohum = 1 } = {}) {
  const r = rastgele(tohum)
  const parcalar = []
  const ALTIN = 2.39996
  for (let i = 0; i < yaprakSayisi; i++) {
    const genc = i / yaprakSayisi // dıştaki yapraklar yaşlı ve yayvan, içtekiler dik ve kısa
    const b = boy * (1 - genc * 0.45) * (0.9 + r() * 0.2)
    const geo = yaprakGeo(b, b * 0.72, 0.75 + genc * 0.55 + r() * 0.15, 1.0 - genc * 0.5, 0.06 * b)
    geo.rotateY(i * ALTIN + r() * 0.3)
    geo.translate(0, 0.03, 0)
    parcalar.push(geo)
  }
  const grup = new THREE.Group()
  const m = malzemeler(hasta)
  grup.add(new THREE.Mesh(mergeGeometries(parcalar), m.yaprak))
  // Kök: basık küre, üst kısmı topraktan çıkıyor
  const kokGeo = new THREE.SphereGeometry(0.075, 10, 7)
  kokGeo.scale(1, 0.8, 1)
  kokGeo.translate(0, -0.03, 0)
  grup.add(new THREE.Mesh(kokGeo, m.kok))
  grup.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  grup.updateMatrixWorld(true)
  return grup
}
