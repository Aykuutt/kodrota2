// Kodla üretilen meyve ağacı: dallı gövde, yaprak kümeleri ve tek tek yapraklar.
// Boyu 1 birim, tabanı y=0. Aynı iskelet kışın çıplak, baharda çiçekli, yazın yapraklı ve meyveli kullanılır.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const YUKARI = new THREE.Vector3(0, 1, 0)

// Taç biçimleri. en: yarıçap, boy: yarı yükseklik, orta: merkezin yüksekliği, kume: yaprak kümesi sayısı
export const TAC = {
  yuvarlak: { en: 0.33, boy: 0.26, orta: 0.71, kume: 9, govde: 0.034, yaprak: [0.072, 0.034] },
  dik: { en: 0.26, boy: 0.31, orta: 0.68, kume: 9, govde: 0.028, yaprak: [0.074, 0.028] },
  yayvan: { en: 0.39, boy: 0.22, orta: 0.68, kume: 10, govde: 0.05, yaprak: [0.075, 0.019] },
}

function cubuk(a, b, r0, r1) {
  const yon = b.clone().sub(a), boy = yon.length()
  const g = new THREE.CylinderGeometry(r1, r0, boy, 6, 1)
  g.translate(0, boy / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(YUKARI, yon.normalize()))
  g.translate(a.x, a.y, a.z)
  return g
}

// Taç içine altın açıyla dağılmış küme merkezleri
function kumeler(t, r) {
  return Array.from({ length: t.kume }, (_, i) => {
    const h = 1 - (2 * (i + 0.5)) / t.kume, d = Math.sqrt(1 - h * h), a = i * 2.39996
    return {
      p: new THREE.Vector3(Math.cos(a) * d * t.en * 0.62, t.orta + h * t.boy * 0.62, Math.sin(a) * d * t.en * 0.62),
      r: t.en * (0.5 + r() * 0.14),
    }
  })
}

export function govdeGeo(tac, r, ciplak) {
  const t = TAC[tac], parca = []
  const catal = new THREE.Vector3((r() - 0.5) * 0.05, t.orta - t.boy * 0.95, (r() - 0.5) * 0.05)
  parca.push(cubuk(new THREE.Vector3(0, 0, 0), catal, t.govde * 1.5, t.govde))
  for (const { p } of kumeler(t, r)) {
    const orta = catal.clone().lerp(p, 0.5).add(new THREE.Vector3(0, -0.03, 0))
    parca.push(cubuk(catal, orta, t.govde * 0.75, t.govde * 0.45), cubuk(orta, p, t.govde * 0.45, t.govde * 0.25))
    if (!ciplak) continue
    // Kışın ince dallar görünür
    for (let i = 0; i < 4; i++) {
      const bas = orta.clone().lerp(p, 0.3 + r() * 0.7)
      const yon = p.clone().sub(catal).normalize().add(new THREE.Vector3(r() - 0.5, r() * 0.7, r() - 0.5).multiplyScalar(1.5)).normalize()
      const uc = bas.clone().addScaledVector(yon, 0.1 + r() * 0.09)
      parca.push(cubuk(bas, uc, t.govde * 0.2, t.govde * 0.09))
    }
  }
  return mergeGeometries(parca)
}

// Yapraklar: her kümede koyu bir iç gövde, üstünde dışa bakan yaprak kartları.
// renkler: yaprak renkleri listesi (çiçekte pembe ve beyaz ağırlıklı)
export function yaprakGeo(tac, renkler, r) {
  const t = TAC[tac]
  const alt = t.orta - t.boy, ust = t.orta + t.boy
  const poz = [], nor = [], col = []
  const c = new THREE.Color(), palet = renkler.map((x) => new THREE.Color(x))
  const isik = (y) => 0.62 + 0.5 * Math.min(1, Math.max(0, (y - alt) / (ust - alt))) // altı gölgeli, üstü aydınlık
  const merkez = new THREE.Vector3(0, t.orta - t.boy * 0.3, 0)
  const n = new THREE.Vector3(), v = new THREE.Vector3()
  const ekle = (p, renk, k) => {
    n.copy(p).sub(merkez).normalize() // tacın tamamı tek yumuşak hacim gibi aydınlansın
    poz.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z)
    const s = isik(p.y) * k
    col.push(renk.r * s, renk.g * s, renk.b * s)
  }
  for (const { p, r: cap } of kumeler(t, r)) {
    const ic = new THREE.IcosahedronGeometry(cap * 0.76, 1).attributes.position
    for (let i = 0; i < ic.count; i++) ekle(v.fromBufferAttribute(ic, i).add(p), palet[0], 0.6)
    const [boy, en] = t.yaprak
    for (let i = 0; i < 84; i++) {
      const yon = new THREE.Vector3(r() - 0.5, r() - 0.42, r() - 0.5).normalize()
      const kok = p.clone().addScaledVector(yon, cap * (0.66 + r() * 0.3))
      const uzan = yon.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.6, r() - 0.5)).normalize()
      const yan = uzan.clone().cross(yon).normalize().multiplyScalar(en * (0.8 + r() * 0.4))
      const uc = kok.clone().addScaledVector(uzan, boy * (0.8 + r() * 0.5))
      const orta = kok.clone().lerp(uc, 0.45)
      const sol = orta.clone().add(yan), sag = orta.clone().sub(yan)
      c.copy(palet[Math.floor(r() * palet.length)])
      const k = 0.88 + r() * 0.3
      for (const q of [kok, sag, uc, kok, uc, sol]) ekle(q, c, k)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}

// Meyveler tacın dış yüzeyinde, yaprakların arasından görünür. adet 3 ise salkım/çift gibi küçük gruplar
export function meyveGeo(tac, cap, adet, r) {
  const t = TAC[tac], parca = []
  for (const { p, r: kr } of kumeler(t, r)) {
    for (let i = 0; i < adet; i++) {
      const yon = new THREE.Vector3(p.x * 2.5 + (r() - 0.5) * 0.9, (r() - 0.55) * 0.8, p.z * 2.5 + (r() - 0.5) * 0.9).normalize()
      const g = new THREE.SphereGeometry(cap * (0.85 + r() * 0.3), 6, 4)
      g.translate(p.x + yon.x * kr * 1.03, p.y + yon.y * kr * 1.03, p.z + yon.z * kr * 1.03)
      parca.push(g)
    }
  }
  return mergeGeometries(parca)
}
