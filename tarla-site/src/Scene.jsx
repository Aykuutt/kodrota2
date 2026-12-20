import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { modelYukle, ornekle, matris } from './modeller.js'
import { pancarBitkisi } from './pancar.js'

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

const PLANET_R = 6000
const N_SECTIONS = 10
// Bölüm sırası: 0 giriş, 1 gezegen, 2 iniş, 3 tarla, 4 gece donu, 5 hastalık,
// 6 yaprak yakın plan, 7 kuruluk, 8 toprak kesiti, 9 sonuç
const DURAK = { don: 4, hastalik: 5, yaprak: 6, kuru: 7, toprak: 8 }
const AT = (i) => i / (N_SECTIONS - 1)

// Kamera durakları: her bölüme bir durak.
const CAM = [
  [0, 9000, 20000],
  [0, 3500, 6000],
  [0, 700, 600],
  [0, 90, 70],
  [-34, 16, 16],
  [30, 9, 26],
  [18.6, 1.7, 7.4],
  [-8, 12, -14],
  [30, 9, 68],
  [0, 55, 62],
]
const LOOK = [
  [0, -3000, 0],
  [0, -200, 0],
  [0, 0, 0],
  [0, 0, 0],
  [-18, 0, -8],
  [16, 0, 4],
  [16, 0.6, 4.8],
  [2, 0, 10],
  [12, -3, 16],
  [0, 0, 0],
]

const ZONES = [
  { pos: [-18, -8], r: 9, color: 0x7dd3fc, at: AT(DURAK.don), label: 'DON ÇUKURU' },
  { pos: [16, 5], r: 7, color: 0xf59e0b, at: AT(DURAK.hastalik), label: 'NEMLİ LEKE' },
  { pos: [2, 12], r: 8, color: 0xef4444, at: AT(DURAK.kuru), label: 'KURU TOPRAK' },
]

// Bir durağa yakınlık: durakta 1, uzaklaştıkça 0
const yakinlik = (p, i, gen = 0.08) => clamp(1 - Math.abs(p - AT(i)) / gen, 0, 1)

// Tarla bloğu ölçüleri (toprak kesiti)
const BLOK_G = 65, BLOK_D = 45.2, BLOK_H = 8

// Toprak nemi (örnek): kuru bölgede az, nemli lekede fazla
function nemAt(x, z) {
  const dk = Math.hypot(x - ZONES[2].pos[0], z - ZONES[2].pos[1])
  const dh = Math.hypot(x - ZONES[1].pos[0], z - ZONES[1].pos[1])
  const m = 0.75 - 0.65 * (1 - smoothstep(6, 20, dk)) + 0.2 * (1 - smoothstep(5, 16, dh))
  return clamp(m, 0.08, 1)
}

function lerpPath(arr, p, out) {
  const f = clamp(p, 0, 1) * (arr.length - 1)
  const i = Math.min(arr.length - 2, Math.floor(f))
  let u = f - i
  u = u * 0.4 + u * u * (3 - 2 * u) * 0.6
  const a = arr[i]
  const b = arr[i + 1]
  out.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u)
}

// ---- Prosedürel dokular ----
function hash3(x, y, z) {
  let h = x * 374761393 + y * 668265263 + z * 2147483647
  h = (h ^ (h >> 13)) * 1274126177
  return ((h ^ (h >> 16)) >>> 0) / 4294967295
}
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const xf = x - xi, yf = y - yi, zf = z - zi
  const s = (t) => t * t * (3 - 2 * t)
  const u = s(xf), v = s(yf), w = s(zf)
  const l = (a, b, t) => a + (b - a) * t
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz)
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w
  )
}
function fbm(x, y, z) {
  let a = 0.5, f = 1, s = 0
  for (let i = 0; i < 5; i++) {
    s += a * noise3(x * f, y * f, z * f)
    f *= 2.1
    a *= 0.5
  }
  return s
}

function makePlanetTexture() {
  const W = 1024, H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  const img = g.createImageData(W, H)
  for (let py = 0; py < H; py++) {
    const theta = ((py + 0.5) / H) * Math.PI
    for (let px = 0; px < W; px++) {
      const phi = ((px + 0.5) / W) * Math.PI * 2
      const dx = -Math.cos(phi) * Math.sin(theta)
      const dy = Math.cos(theta)
      const dz = Math.sin(phi) * Math.sin(theta)
      // Kamera altında kalan nokta (0,0,-1 yönü) kara olsun
      const e = fbm(dx * 3 + 10, dy * 3, dz * 3) + 0.4 * Math.pow(Math.max(0, -dz), 5)
      let r, gg, b
      if (e < 0.52) {
        const d = clamp((0.52 - e) * 4, 0, 1)
        r = 20 - 14 * d; gg = 90 - 55 * d; b = 150 - 60 * d
      } else if (e < 0.56) {
        r = 190; gg = 180; b = 130
      } else {
        const h = clamp((e - 0.56) * 3, 0, 1)
        r = 70 + 90 * h; gg = 130 - 10 * h; b = 55 + 20 * h
      }
      if (Math.abs(dy) > 0.86) { r = 235; gg = 240; b = 245 }
      const i = (py * W + px) * 4
      img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function makeGroundTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 2048
  const g = c.getContext('2d')
  g.fillStyle = '#5a7a3a'
  g.fillRect(0, 0, 2048, 2048)
  const palette = ['#6b8e3a', '#8a9a3f', '#a9a24a', '#4f7a35', '#7b6a3a', '#9c8450', '#5d8a45', '#b5aa5a']
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 300; i++) {
    const w = 60 + rnd() * 220
    const h = 40 + rnd() * 160
    const x = rnd() * 2048
    const y = rnd() * 2048
    g.fillStyle = palette[Math.floor(rnd() * palette.length)]
    g.fillRect(x, y, w, h)
    g.strokeStyle = 'rgba(0,0,0,0.07)'
    g.lineWidth = 1
    const horiz = rnd() > 0.5
    for (let s = 0; s < (horiz ? h : w); s += 6) {
      g.beginPath()
      if (horiz) { g.moveTo(x, y + s); g.lineTo(x + w, y + s) }
      else { g.moveTo(x + s, y); g.lineTo(x + s, y + h) }
      g.stroke()
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(2, 2)
  return t
}

// Tarla toprağı: sırt ve karık, toprak taneleri. Aynı tuval kabartma (bump) olarak da kullanılır.
export function makeSoilTexture(rows) {
  const W = 256, H = 64
  const mk = () => {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    return c
  }
  const renk = mk(), kabart = mk()
  const g = renk.getContext('2d'), b = kabart.getContext('2d')
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let y = 0; y < H; y++) {
    // sırt ortada yüksek ve kuru (açık), karık dipte nemli (koyu)
    const sirt = Math.pow(Math.sin((y / H) * Math.PI), 1.4)
    const r = 70 + 52 * sirt, gg = 48 + 36 * sirt, bb = 30 + 22 * sirt
    g.fillStyle = `rgb(${r | 0},${gg | 0},${bb | 0})`
    g.fillRect(0, y, W, 1)
    const v = (sirt * 255) | 0
    b.fillStyle = `rgb(${v},${v},${v})`
    b.fillRect(0, y, W, 1)
  }
  // topaklar ve taneler
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * W, y = rnd() * H, s = 0.6 + rnd() * 2.2
    const acik = rnd() > 0.5
    g.fillStyle = acik ? 'rgba(190,160,120,0.35)' : 'rgba(30,18,8,0.35)'
    g.fillRect(x, y, s, s)
    b.fillStyle = acik ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.4)'
    b.fillRect(x, y, s, s)
  }
  // birkaç saman/bitki artığı
  g.strokeStyle = 'rgba(200,180,120,0.45)'
  g.lineWidth = 0.8
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W, y = rnd() * H, a = rnd() * 3
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6); g.stroke()
  }
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c)
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(10, rows)
    t.anisotropy = 8
    return t
  }
  return { map: tex(renk, true), bump: tex(kabart, false) }
}

function makeCloudTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62)
  grd.addColorStop(0, 'rgba(255,255,255,0.9)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

function makeLabel(text, color) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = 'rgba(8,14,12,0.78)'
  g.beginPath()
  g.roundRect(8, 24, 496, 80, 40)
  g.fill()
  g.strokeStyle = color
  g.lineWidth = 5
  g.stroke()
  g.fillStyle = '#fff'
  g.font = '700 44px Segoe UI, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 256, 66)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Toprak kesiti yüzü: katmanlar, taşlar, nem ve pancar kökleri.
// konum(u) -> [x, z]: yüzün üstündeki u birimlik noktanın dünya konumu
function makeSoilFace(len, konum) {
  const P = 32
  const W = Math.round(len * P), H = BLOK_H * P
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  let seed = Math.round(len * 97)
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

  const grd = g.createLinearGradient(0, 0, 0, H)
  grd.addColorStop(0, '#3b2717')
  grd.addColorStop(0.17, '#4a3220')
  grd.addColorStop(0.21, '#6e4c2f')
  grd.addColorStop(0.55, '#7d5a3a')
  grd.addColorStop(0.6, '#9a7852')
  grd.addColorStop(1, '#ad8c63')
  g.fillStyle = grd
  g.fillRect(0, 0, W, H)

  // Nem: ıslak toprak üstten aşağı, nemin derinliği tarlanın her yerinde farklı
  for (let x = 0; x < W; x += 4) {
    const [wx, wz] = konum(x / P)
    const m = nemAt(wx, wz)
    const d = (0.6 + 3.4 * m) * P
    const ng = g.createLinearGradient(0, 0.6 * P, 0, d + 0.6 * P)
    ng.addColorStop(0, `rgba(40,110,200,${0.55 * m})`)
    ng.addColorStop(1, 'rgba(40,110,200,0)')
    g.fillStyle = ng
    g.fillRect(x, 0.6 * P, 4, d)
  }

  // Taneler
  for (let i = 0; i < W * H * 0.012; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,240,210,0.12)'
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2)
  }
  // Alt katmanda taşlar
  for (let i = 0; i < len * 2.2; i++) {
    const x = rnd() * W, y = H * (0.6 + rnd() * 0.38), r = 3 + rnd() * 9
    g.fillStyle = ['#8d877f', '#a29a8c', '#756e66'][i % 3]
    g.beginPath()
    g.ellipse(x, y, r * 1.4, r, rnd() * 3, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = 'rgba(0,0,0,0.25)'
    g.lineWidth = 1
    g.stroke()
  }

  // Kökler: kuru yerde kısa ve ince, nemli yerde uzun
  for (let u = 0.4; u < len; u += 0.8) {
    const [wx, wz] = konum(u)
    const m = nemAt(wx, wz)
    const x0 = u * P
    const L = (1.0 + 2.2 * m) * P
    // pancar gövdesi
    g.fillStyle = '#7a2238'
    g.beginPath()
    g.moveTo(x0 - 5, 0)
    g.quadraticCurveTo(x0 - 6, 10, x0, 22)
    g.quadraticCurveTo(x0 + 6, 10, x0 + 5, 0)
    g.fill()
    // ana kök ve yan kökler
    g.strokeStyle = 'rgba(236,222,190,0.85)'
    g.lineCap = 'round'
    let x = x0, y = 20
    for (let s = 0; s < 6; s++) {
      const nx = x + (rnd() - 0.5) * 6, ny = y + L / 6
      g.lineWidth = 2.4 - s * 0.35
      g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke()
      if (s < 5) {
        const yon = rnd() > 0.5 ? 1 : -1
        g.lineWidth = 0.8
        g.beginPath(); g.moveTo(nx, ny)
        g.quadraticCurveTo(nx + yon * 6, ny + 3, nx + yon * (6 + rnd() * 8 * m), ny + 6 + rnd() * 6)
        g.stroke()
      }
      x = nx; y = ny
    }
  }

  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

// vitrin: tanıtım sayfasında kutu içinde döner maket (kaydırmaya bağlı değil)
export default function Scene({ hudRef, vitrin = false }) {
  const mountRef = useRef(null)

  useEffect(() => {
    const mount = mountRef.current
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
    const boyut = () => (vitrin ? [mount.clientWidth || 1, mount.clientHeight || 1] : [window.innerWidth, window.innerHeight])
    renderer.setSize(...boyut())
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const skyHigh = new THREE.Color('#02030a')
    const skyLow = new THREE.Color('#a8d4ff')
    scene.background = skyLow.clone()
    scene.fog = new THREE.Fog(skyLow.clone(), 200, 1300)

    const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1, 90000)

    // Işık
    const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4a5a30, 0.7)
    scene.add(hemi)
    const hemiGun = hemi.color.clone(), hemiGece = new THREE.Color(0x3a5a9a)
    // Ay ışığı: sadece gece donu durağında
    const moon = new THREE.DirectionalLight(0x9cc0ff, 0)
    moon.position.set(-80, 90, -40)
    scene.add(moon)
    const gece = new THREE.Color('#0a1430')
    const studyo = new THREE.Color(vitrin ? '#f5f5f7' : '#e8e2d6')
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.2)
    sun.position.set(60, 120, 40)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -75
    sun.shadow.camera.right = 75
    sun.shadow.camera.top = 75
    sun.shadow.camera.bottom = -75
    sun.shadow.camera.near = 10
    sun.shadow.camera.far = 320
    sun.shadow.bias = -0.0006
    scene.add(sun)

    // Yıldızlar
    const starPos = new Float32Array(3500 * 3)
    for (let i = 0; i < 3500; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(60000)
      starPos.set([v.x, v.y, v.z], i * 3)
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, fog: false })
    )
    scene.add(stars)

    // Gökyüzü kubbesi: ufukta açık, tepede koyu mavi, güneş çevresinde parıltı.
    // Ufuk rengi sis rengiyle aynı, böylece zemin ufukta gökyüzüne erir.
    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uUfuk: { value: new THREE.Color() },
        uTepe: { value: new THREE.Color() },
        uGunes: { value: new THREE.Vector3(60, 120, 40).normalize() },
        uParilti: { value: 1 },
      },
      vertexShader: `varying vec3 vDir;
        void main(){
          vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 uUfuk; uniform vec3 uTepe; uniform vec3 uGunes; uniform float uParilti;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uUfuk, uTepe, smoothstep(0.0, 0.55, pow(h, 0.8)));
          float s = max(dot(d, uGunes), 0.0);
          col += vec3(1.0, 0.86, 0.62) * (pow(s, 600.0) * 4.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.08) * uParilti;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
    const sky = new THREE.Mesh(new THREE.SphereGeometry(2400, 48, 24), skyMat)
    sky.renderOrder = -1
    scene.add(sky)
    const tepeGun = new THREE.Color('#3b7bd4'), tepeGece = new THREE.Color('#02040c')

    // Gezegen (tepe noktası tarlanın olduğu yer: y=0)
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(PLANET_R, 128, 64),
      new THREE.MeshStandardMaterial({ map: makePlanetTexture(), roughness: 1, metalness: 0, fog: false })
    )
    planet.rotation.x = Math.PI / 2
    // Kutuplar kameraya değil yanlara baksın
    planet.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), Math.PI / 2)
    planet.position.y = -PLANET_R - 6
    scene.add(planet)

    // Atmosfer parıltısı
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: { uFade: { value: 1 } },
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      // Gezegenin kenarında parlak, dışa doğru sönen ince hale
      fragmentShader: `varying vec3 vN; varying vec3 vV; uniform float uFade;
        void main(){
          float d = abs(dot(vN, vV));
          float i = smoothstep(0.0, 0.36, d);
          i = i * i;
          gl_FragColor = vec4(0.35, 0.65, 1.0, 1.0) * i * 1.4 * uFade;
        }`,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R * 1.07, 96, 48), atmoMat)
    atmo.position.copy(planet.position)
    atmo.renderOrder = 10
    scene.add(atmo)

    // Zemin (yükseldikçe kaybolur, gezegen devralır)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(4000, 4000),
      new THREE.MeshLambertMaterial({ map: makeGroundTexture(), transparent: true })
    )
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    scene.add(ground)

    // Ana tarla
    const toprak = makeSoilTexture(40)
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 44),
      new THREE.MeshStandardMaterial({ map: toprak.map, bumpMap: toprak.bump, bumpScale: 2.5, roughness: 0.95, metalness: 0 })
    )
    field.rotation.x = -Math.PI / 2
    field.position.y = 0.3
    field.receiveShadow = true
    scene.add(field)

    // ---- Hazır modeller (Quaternius + Kenney, CC0). Yüklendikçe sahneye eklenir. ----
    let kapandi = false
    // Çevre: toprak kesitinde gizlenir, tarla bir maket bloğu gibi kalır
    const cevre = new THREE.Group()
    scene.add(cevre)
    const ekle = (obj, hedef = scene) => { if (!kapandi) hedef.add(obj) }
    const uTime = { value: 0 }

    // Quaternius FBX renkleri koyu geliyor: biraz aç
    const ac = (k) => (mat) => {
      if (mat.color) mat.color.multiplyScalar(k)
      if ('shininess' in mat) mat.shininess = 4
    }
    // Rüzgâr: köşeler yükseklikle orantılı sallanır (geometri tabanı y=0)
    const ruzgar = (mat) => {
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uTime
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float ix = instanceMatrix[3][0];
          float iz = instanceMatrix[3][2];
          transformed.x += sin(uTime * 1.8 + ix * 0.35 + iz * 0.22) * 0.12 * position.y;
          transformed.z += cos(uTime * 1.3 + ix * 0.2) * 0.06 * position.y;`
        )
      }
    }

    // Bitkinin görünümü bulunduğu risk bölgesine göre değişir (veri -> görüntü)
    const ETKI = [
      { renk: new THREE.Color(1.1, 1.3, 1.6), olcek: 0.9 }, // don: kırağılı, buz mavisi
      { renk: new THREE.Color(1.2, 1.05, 0.55), olcek: 0.95 }, // hastalık: sararmış (lekeler dokuda)
      { renk: new THREE.Color(1.15, 0.85, 0.5), olcek: 0.7 }, // kuruluk: solgun ve küçük
    ]
    function bitkiDurumu(x, z) {
      const renk = new THREE.Color(1, 1, 1)
      let olcek = 1, hasta = false
      ZONES.forEach((zn, k) => {
        const d = Math.hypot(x - zn.pos[0], z - zn.pos[1])
        const w = 1 - smoothstep(zn.r * 0.55, zn.r * 1.05, d)
        if (w > 0) {
          renk.lerp(ETKI[k].renk, w)
          olcek += (ETKI[k].olcek - olcek) * w
          if (k === 1 && w > 0.35 * (0.6 + Math.random() * 0.8)) hasta = true
        }
      })
      return { renk, olcek, hasta }
    }

    // Pancar sıraları: kodla üretilen bitki (pancar.js), iki büyüme evresi,
    // nemli lekedeki bitkilerin yapraklarında hastalık lekesi var
    const ekim = {}
    for (let z = -20; z <= 20; z += 1.1) {
      for (let x = -30; x <= 30; x += 0.8) {
        const px = x + (Math.random() - 0.5) * 0.2
        const { renk, olcek, hasta } = bitkiDurumu(px, z)
        const evre = Math.random() < 0.7 ? 'A' : 'B'
        const anahtar = evre + (hasta ? 'h' : 's')
        ;(ekim[anahtar] ||= { m: [], r: [] })
        ekim[anahtar].m.push(matris(px, 0.3, z, Math.random() * Math.PI * 2, olcek * (0.85 + Math.random() * 0.3)))
        ekim[anahtar].r.push(renk)
      }
    }
    Object.entries(ekim).forEach(([anahtar, { m, r }]) => {
      const A = anahtar[0] === 'A'
      const bitki = pancarBitkisi({ yaprakSayisi: A ? 11 : 8, boy: A ? 0.78 : 0.6, hasta: anahtar[1] === 'h', tohum: A ? 11 : 5 })
      ekle(ornekle(bitki, m, { renkler: r, malzemeAyari: ruzgar }))
    })

    // Tarla çiti
    const citler = []
    for (let i = 0; i < 10; i++) {
      const x = -32 + 3.2 + i * 6.4
      citler.push(matris(x, 0, -22.3), matris(x, 0, 22.3))
    }
    for (let i = 0; i < 7; i++) {
      const z = -22 + 3.15 + i * 6.3
      citler.push(matris(-32.3, 0, z, Math.PI / 2), matris(32.3, 0, z, Math.PI / 2))
    }
    modelYukle('Fence.fbx', 1.2).then((mdl) => ekle(ornekle(mdl, citler, { malzemeAyari: ac(1.6) })))

    // Ağaçlar: uzakta dağınık + tarlanın kuzeyinde rüzgârkıran sırası
    const agacTurleri = ['tree_default.glb', 'tree_oak.glb', 'tree_fat.glb', 'tree_pineRoundA.glb']
    const agacKonum = agacTurleri.map(() => [])
    for (let i = 0; i < 420; i++) {
      let x, z
      do {
        x = (Math.random() - 0.5) * 900
        z = (Math.random() - 0.5) * 900
      } while ((Math.abs(x) < 62 && Math.abs(z) < 50) || (Math.abs(x) < 132 && Math.abs(z) < 30))
      agacKonum[i % 4].push(matris(x, 0, z, Math.random() * 6.28, 0.7 + Math.random() * 0.7))
    }
    for (let x = -40; x <= 40; x += 4.5) {
      agacKonum[1].push(matris(x + Math.random(), 0, -30 - Math.random() * 2, Math.random() * 6.28, 0.8 + Math.random() * 0.3))
    }
    agacTurleri.forEach((ad, k) => modelYukle(ad, 9).then((mdl) => ekle(ornekle(mdl, agacKonum[k]), cevre)))

    // Kaya ve çalılar
    const kaya = [], cali = []
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2
      const r = 40 + Math.random() * 30
      ;(i % 4 === 0 ? kaya : cali).push(matris(Math.cos(a) * r, 0, Math.sin(a) * r * 0.8, Math.random() * 6.28, (i % 4 === 0 ? 0.35 : 0.6) + Math.random() * 0.5))
    }
    modelYukle('rock_largeA.glb', 1.2).then((mdl) => ekle(ornekle(mdl, kaya), cevre))
    modelYukle('plant_bushLarge.glb', 1.4).then((mdl) => ekle(ornekle(mdl, cali), cevre))

    // Çim ve çiçek tutamları: tarlanın çevresi çıplak kalmasın
    const cim = [[], [], []]
    for (let i = 0; i < 3600; i++) {
      let x, z
      do {
        x = (Math.random() - 0.5) * 220
        z = (Math.random() - 0.5) * 150
      } while ((Math.abs(x) < 33.5 && Math.abs(z) < 23.5) || (Math.abs(x) > 64 && Math.abs(x) < 126 && Math.abs(z) < 24))
      const tur = i % 17 === 0 ? 2 : i % 3 === 0 ? 1 : 0
      cim[tur].push(matris(x, 0, z, Math.random() * 6.28, 0.6 + Math.random() * 0.9))
    }
    const cimMalzeme = (mat) => ruzgar(mat)
    ;[['grass.glb', 0.45], ['grass_large.glb', 0.8], ['flower_yellowA.glb', 0.6]].forEach(([ad, h], k) =>
      modelYukle(ad, h).then((mdl) => ekle(ornekle(mdl, cim[k], { golge: false, malzemeAyari: cimMalzeme }), cevre))
    )

    // Komşu tarlalar: doğuda buğday, batıda mısır
    const komsuToprak = new THREE.MeshStandardMaterial({ map: toprak.map, bumpMap: toprak.bump, bumpScale: 2.5, roughness: 0.95, color: 0xb09070 })
    const komsu = (cx, adim, ad, h, sallan) => {
      const zemin = new THREE.Mesh(new THREE.PlaneGeometry(60, 46), komsuToprak)
      zemin.rotation.x = -Math.PI / 2
      zemin.position.set(cx, 0.15, 0)
      zemin.receiveShadow = true
      cevre.add(zemin)
      const m = []
      for (let z = -21; z <= 21; z += adim[1])
        for (let x = cx - 28; x <= cx + 28; x += adim[0])
          m.push(matris(x + (Math.random() - 0.5) * 0.3, 0.15, z + (Math.random() - 0.5) * 0.3, Math.random() * 6.28, 0.85 + Math.random() * 0.3))
      modelYukle(ad, h).then((mdl) => ekle(ornekle(mdl, m, { malzemeAyari: sallan ? ruzgar : undefined }), cevre))
    }
    komsu(95, [0.9, 1.0], 'crops_wheatStageB.glb', 1.1, true)
    komsu(-95, [1.6, 1.8], 'crops_cornStageD.glb', 2.6, true)

    // Çiftlik binaları
    const bina = (ad, h, x, z, don) =>
      modelYukle(ad, h).then((mdl) => {
        mdl.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(ac(1.6)) })
        mdl.position.set(x, 0, z)
        mdl.rotation.y = don
        ekle(mdl, cevre)
      })
    bina('Barn.fbx', 9, -48, 34, Math.PI / 2)
    bina('Silo.fbx', 15, -36, 42, 0)
    bina('WaterTower.fbx', 15, 46, -34, 0)
    bina('Windmill.fbx', 18, 52, 32, -Math.PI / 4)

    // Traktör: tarla kenarında gidip gelir
    const tractor = new THREE.Group()
    const mk = (geo, color, x, y, z) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }))
      mesh.position.set(x, y, z)
      mesh.castShadow = true
      tractor.add(mesh)
      return mesh
    }
    mk(new THREE.BoxGeometry(3.4, 1.1, 1.7), 0x2e7d32, 0, 1.3, 0)
    mk(new THREE.BoxGeometry(1.5, 1.5, 1.6), 0xf1f5f9, -0.6, 2.4, 0)
    ;[[-1.1, 0.85, 1], [-1.1, 0.85, -1]].forEach(([x, y, z]) => {
      const w = mk(new THREE.CylinderGeometry(0.85, 0.85, 0.5, 16), 0x1f2937, x, y, z * 1.0)
      w.rotation.x = Math.PI / 2
    })
    ;[[1.2, 0.5, 0.9], [1.2, 0.5, -0.9]].forEach(([x, y, z]) => {
      const w = mk(new THREE.CylinderGeometry(0.5, 0.5, 0.4, 16), 0x1f2937, x, y, z)
      w.rotation.x = Math.PI / 2
    })
    tractor.position.set(0, 0, 25.5)
    cevre.add(tractor)

    // Bulutlar
    const cloudTex = makeCloudTexture()
    const clouds = []
    for (let i = 0; i < 18; i++) {
      const size = 140 + Math.random() * 240
      const cm = new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: 0.8, fog: false })
      )
      cm.rotation.x = -Math.PI / 2
      cm.position.set((Math.random() - 0.5) * 1000, 140 + Math.random() * 220, (Math.random() - 0.5) * 1000)
      cevre.add(cm)
      clouds.push(cm)
    }

    // Risk bölgeleri
    const zones = ZONES.map((z) => {
      const hex = '#' + new THREE.Color(z.color).getHexString()
      const grp = new THREE.Group()
      grp.position.set(z.pos[0], 0, z.pos[1])
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(z.r, 48),
        new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0, depthWrite: false })
      )
      disc.rotation.x = -Math.PI / 2
      disc.position.y = 1.2
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(z.r * 0.92, z.r * 0.92, 10, 40, 1, true),
        new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      )
      pillar.position.y = 6
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(z.r * 0.93, z.r, 64),
        new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 1.25
      const label = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: makeLabel(z.label, hex), transparent: true, opacity: 0, depthTest: false })
      )
      label.scale.set(9, 2.25, 1)
      label.position.y = 10
      label.renderOrder = 5
      grp.add(disc, pillar, ring, label)
      scene.add(grp)
      return { ...z, disc, pillar, ring, label }
    })

    // ---- Toprak kesiti: tarlanın altı açılır, katmanlar, nem ve kökler görünür ----
    const gx = BLOK_G / 2, gz = BLOK_D / 2
    const yanMat = (len, konum) => new THREE.MeshLambertMaterial({ map: makeSoilFace(len, konum) })
    const duzMat = new THREE.MeshLambertMaterial({ color: 0x4a3220 })
    const blokGeo = new THREE.BoxGeometry(BLOK_G, BLOK_H, BLOK_D)
    blokGeo.translate(0, -BLOK_H / 2, 0) // üst yüz y=0'da, ölçekle aşağı doğru uzar
    const blok = new THREE.Mesh(blokGeo, [
      yanMat(BLOK_D, (u) => [gx, gz - u]), // +x
      yanMat(BLOK_D, (u) => [-gx, -gz + u]), // -x
      duzMat, // üst
      duzMat, // alt
      yanMat(BLOK_G, (u) => [-gx + u, gz]), // +z (ön)
      yanMat(BLOK_G, (u) => [gx - u, -gz]), // -z
    ])
    blok.position.y = 0.28
    blok.visible = false
    scene.add(blok)
    const kesitEtiket = [
      ['NEM AZ: KÖK KISA', '#ef4444', [2, -2.2, gz + 0.6]],
      ['NEM İYİ: KÖK DERİN', '#38bdf8', [27, -2.2, gz + 0.6]],
    ].map(([y, renk, p]) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeLabel(y, renk), transparent: true, opacity: 0, depthTest: false }))
      sp.scale.set(8, 2, 1)
      sp.position.set(...p)
      sp.renderOrder = 6
      scene.add(sp)
      return sp
    })

    // ---- Gece donu: soğuk hava çukurda birikir, buz kristalleri iner ----
    const donZ = ZONES[0]
    const sisler = []
    for (let i = 0; i < 4; i++) {
      const sm = new THREE.Mesh(
        new THREE.CircleGeometry(donZ.r * (1.25 - i * 0.18), 40),
        new THREE.MeshBasicMaterial({ map: cloudTex, color: 0xcfe6ff, transparent: true, opacity: 0, depthWrite: false })
      )
      sm.rotation.x = -Math.PI / 2
      sm.position.set(donZ.pos[0], 0.7 + i * 0.55, donZ.pos[1])
      scene.add(sm)
      sisler.push(sm)
    }
    const parcacik = (n, merkez, r, yuk, renk, boy, ek = {}) => {
      const pos = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r
        pos.set([merkez[0] + Math.cos(a) * d, 0.4 + Math.random() * yuk, merkez[1] + Math.sin(a) * d], i * 3)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: renk, size: boy, map: cloudTex, alphaTest: 0.02, transparent: true, opacity: 0, depthWrite: false, ...ek }))
      pts.userData.taban = pos.slice()
      scene.add(pts)
      return pts
    }
    const buz = parcacik(700, donZ.pos, donZ.r * 1.2, 7, 0xe6f4ff, 0.14)
    // Mantar sporları: nemli lekede havada asılı, yakın planda belirgin
    const sporlar = parcacik(500, ZONES[1].pos, ZONES[1].r, 2.6, 0xffd27a, 0.06, { blending: THREE.AdditiveBlending })
    const nemDamla = parcacik(260, ZONES[1].pos, ZONES[1].r * 0.8, 1.1, 0xbfe3ff, 0.045)

    const camPos = new THREE.Vector3()
    const lookPos = new THREE.Vector3()

    let target = 0
    let smooth = 0
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      target = max > 0 ? clamp(window.scrollY / max, 0, 1) : 0
    }
    const onResize = () => {
      const [w, h] = boyut()
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    onResize()
    window.addEventListener('resize', onResize)
    if (!vitrin) {
      window.addEventListener('scroll', onScroll, { passive: true })
      onScroll()
    }
    smooth = target

    // Vitrin: sürükleyerek döndür, ekranda değilken çizme
    let surukle = null, aci = 0.6, aciHiz = 0, gorunur = true
    const basla = (e) => { surukle = e.clientX; renderer.domElement.setPointerCapture?.(e.pointerId) }
    const hareketEt = (e) => {
      if (surukle === null) return
      aciHiz = (e.clientX - surukle) * -0.004
      aci += aciHiz
      surukle = e.clientX
    }
    const birak = () => { surukle = null }
    let gozcu = null
    if (vitrin) {
      const el = renderer.domElement
      el.style.touchAction = 'pan-y'
      el.style.cursor = 'grab'
      el.addEventListener('pointerdown', basla)
      el.addEventListener('pointermove', hareketEt)
      el.addEventListener('pointerup', birak)
      el.addEventListener('pointercancel', birak)
      gozcu = new IntersectionObserver(([g]) => { gorunur = g.isIntersecting })
      gozcu.observe(mount)
    }

    const clock = new THREE.Clock()
    let raf
    const tick = () => {
      raf = requestAnimationFrame(tick)
      if (vitrin && !gorunur) return
      const t = clock.getElapsedTime()
      uTime.value = t
      smooth += (target - smooth) * 0.07

      if (vitrin) {
        if (surukle === null) { aciHiz *= 0.95; aci += aciHiz + 0.0018 }
        camPos.set(Math.sin(aci) * 60, 30, Math.cos(aci) * 60)
        lookPos.set(0, -13, 0)
      } else {
        lerpPath(CAM, smooth, camPos)
        lerpPath(LOOK, smooth, lookPos)
      }
      camera.position.copy(camPos)
      camera.lookAt(lookPos)
      const y = camPos.y
      // Yakın planda bitkiler kesilmesin: yakın düzlemi irtifaya göre ayarla
      const near = clamp(y * 0.01, 0.05, 1)
      if (Math.abs(camera.near - near) > 0.005) {
        camera.near = near
        camera.updateProjectionMatrix()
      }

      // Durak etkileri
      const nGece = vitrin ? 0 : yakinlik(smooth, DURAK.don, 0.07)
      const nYaprak = vitrin ? 0 : yakinlik(smooth, DURAK.yaprak, 0.07)
      const nToprak = vitrin ? 1 : yakinlik(smooth, DURAK.toprak, 0.075)

      // Gökyüzü: yükseldikçe uzaya döner, don durağında gece olur, kesitte stüdyo zemini
      const k = clamp((y - 200) / 3000, 0, 1)
      scene.background.copy(skyLow).lerp(skyHigh, Math.pow(k, 0.8)).lerp(gece, nGece).lerp(studyo, nToprak)
      scene.fog.color.copy(scene.background)
      scene.fog.near = 200 - 140 * nGece
      scene.fog.far = (1300 + Math.max(0, y - 150) * 40) * (1 - 0.75 * nGece) + 4000 * nToprak
      // Kubbe sadece alçakta; yükseldikçe uzay arka planı devralır
      sky.visible = y < 1400 && nToprak < 0.98
      sky.position.copy(camPos)
      const alcak = 1 - smoothstep(300, 1400, y)
      skyMat.uniforms.uUfuk.value.copy(scene.background)
      skyMat.uniforms.uTepe.value.copy(tepeGun).lerp(tepeGece, nGece).lerp(studyo, nToprak).lerp(scene.background, 1 - alcak)
      skyMat.uniforms.uParilti.value = (1 - nGece) * (1 - nToprak) * alcak
      stars.material.opacity = Math.max(smoothstep(0.35, 0.9, k), nGece * 0.9)
      stars.visible = stars.material.opacity > 0.01

      sun.intensity = 2.2 * (1 - 0.92 * nGece)
      renderer.toneMappingExposure = 1.05 * (1 - 0.45 * nGece)
      hemi.intensity = 0.7 * (1 - 0.4 * nGece) + 0.35 * nToprak
      hemi.color.copy(hemiGun).lerp(hemiGece, nGece)
      moon.intensity = 1.3 * nGece

      // Gece: soğuk hava sisi ve buz kristalleri
      sisler.forEach((s, i) => {
        s.material.opacity = nGece * (0.28 - i * 0.04) * (0.85 + 0.15 * Math.sin(t * 0.8 + i))
        s.rotation.z = t * 0.03 * (i % 2 ? 1 : -1)
        s.visible = nGece > 0.01
      })
      const hareket = (pts, op, fn) => {
        pts.material.opacity = op
        pts.visible = op > 0.01
        if (!pts.visible) return
        const a = pts.geometry.attributes.position, b = pts.userData.taban
        for (let i = 0; i < a.count; i++) fn(a.array, b, i * 3, i)
        a.needsUpdate = true
      }
      hareket(buz, nGece, (p, b, j, i) => {
        p[j + 1] = 0.4 + ((b[j + 1] - t * 0.35 + i * 0.01) % 7 + 7) % 7
        p[j] = b[j] + Math.sin(t * 0.6 + i) * 0.3
      })
      hareket(sporlar, Math.max(nYaprak, yakinlik(smooth, DURAK.hastalik, 0.07) * 0.5), (p, b, j, i) => {
        p[j] = b[j] + Math.sin(t * 0.5 + i * 1.7) * 0.25
        p[j + 1] = b[j + 1] + Math.sin(t * 0.7 + i) * 0.2
        p[j + 2] = b[j + 2] + Math.cos(t * 0.4 + i * 0.9) * 0.25
      })
      hareket(nemDamla, nYaprak * 0.9, (p, b, j, i) => {
        p[j + 1] = b[j + 1] + Math.sin(t * 1.5 + i) * 0.02
      })

      // Toprak kesiti: blok aşağı doğru açılır, çevre gizlenir
      blok.visible = nToprak > 0.01
      blok.scale.y = Math.max(0.001, smoothstep(0, 1, nToprak))
      kesitEtiket.forEach((e) => { e.material.opacity = vitrin ? 0 : smoothstep(0.5, 1, nToprak) })
      cevre.visible = nToprak < 0.4
      planet.visible = nToprak < 0.01

      // Zemin ve atmosfer geçişi
      const gOpacity = (1 - smoothstep(900, 3000, y)) * (1 - nToprak)
      ground.material.opacity = gOpacity
      ground.visible = gOpacity > 0.01
      atmoMat.uniforms.uFade.value = smoothstep(1500, 4500, y)
      atmo.visible = y > 1500

      clouds.forEach((c, i) => {
        c.position.x += 0.02 + i * 0.001
        if (c.position.x > 500) c.position.x = -500
      })

      tractor.position.x = Math.sin(t * 0.25) * 26
      tractor.rotation.y = Math.cos(t * 0.25) > 0 ? 0 : Math.PI

      zones.forEach((z) => {
        const w = clamp(1 - Math.abs(smooth - z.at) / 0.09, 0, 1)
        const v = vitrin ? 0.3 : Math.max(w, smooth > 0.95 ? 0.35 : 0)
        const pulse = 0.08 * Math.sin(t * 3)
        z.disc.material.opacity = v * (0.42 + pulse)
        z.pillar.material.opacity = vitrin ? 0 : v * (0.2 + pulse * 0.5)
        const f = (t * 0.7) % 1
        z.ring.scale.setScalar(1 + f * 0.25)
        z.ring.material.opacity = v * (1 - f) * 0.8
        z.label.material.opacity = vitrin ? 0 : Math.min(1, v * 1.4)
      })

      if (hudRef?.current) {
        const altM = 120 * Math.pow(Math.max(y, 8) / 90, 1.8)
        hudRef.current.textContent = altM >= 1000 ? `${(altM / 1000).toFixed(altM >= 10000 ? 0 : 1)} km` : `${Math.round(altM)} m`
      }

      renderer.render(scene, camera)
    }
    tick()

    return () => {
      kapandi = true
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      gozcu?.disconnect()
      renderer.dispose()
      mount.removeChild(renderer.domElement)
    }
  }, [hudRef, vitrin])

  return <div ref={mountRef} className={vitrin ? 'vitrin-wrap' : 'canvas-wrap'} />
}

export { N_SECTIONS }
