// Hazır 3D modelleri yükleme ve çoğaltma yardımcıları.
// Modeller: Quaternius (CC0) ve Kenney Nature Kit (CC0), public/modeller/ altında.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'

const gltf = new GLTFLoader()
const fbx = new FBXLoader()
const onbellek = new Map()

// Modeli yükler, yüksekliğini `yukseklik` birime getirir, tabanını y=0'a ve ortasını x=z=0'a koyar.
export function modelYukle(ad, yukseklik) {
  const anahtar = `${ad}@${yukseklik}`
  if (!onbellek.has(anahtar)) {
    const url = `/modeller/${ad}`
    const p = (ad.endsWith('.fbx') ? fbx.loadAsync(url) : gltf.loadAsync(url).then((g) => g.scene)).then((obj) => {
      const kok = new THREE.Group()
      kok.add(obj)
      obj.updateMatrixWorld(true)
      const kutu = new THREE.Box3().setFromObject(obj)
      const boy = kutu.max.y - kutu.min.y || 1
      const s = yukseklik / boy
      obj.scale.multiplyScalar(s)
      obj.updateMatrixWorld(true)
      const k2 = new THREE.Box3().setFromObject(obj)
      const merkez = k2.getCenter(new THREE.Vector3())
      obj.position.x -= merkez.x
      obj.position.z -= merkez.z
      obj.position.y -= k2.min.y
      kok.traverse((m) => {
        if (m.isMesh) {
          m.castShadow = true
          m.receiveShadow = true
          // Quaternius FBX'leri saydamlık 0 ile geliyor: opak yap
          ;(Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => {
            mat.opacity = 1
            mat.transparent = false
          })
        }
      })
      kok.updateMatrixWorld(true)
      return kok
    })
    onbellek.set(anahtar, p)
  }
  return onbellek.get(anahtar).then((k) => k.clone(true))
}

// Bir modeli `matrisler` listesindeki her konuma çizer (instancing).
// Modeldeki her parça için bir InstancedMesh döner; hepsi bir grupta.
// renkler: isteğe bağlı THREE.Color listesi, malzeme rengiyle çarpılır.
export function ornekle(model, matrisler, { renkler, golge = true, malzemeAyari } = {}) {
  const grup = new THREE.Group()
  model.updateMatrixWorld(true)
  model.traverse((m) => {
    if (!m.isMesh) return
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
    let mat = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone()
    if (malzemeAyari) (Array.isArray(mat) ? mat : [mat]).forEach(malzemeAyari)
    const im = new THREE.InstancedMesh(geo, mat, matrisler.length)
    matrisler.forEach((mx, i) => {
      im.setMatrixAt(i, mx)
      if (renkler) im.setColorAt(i, renkler[i])
    })
    im.castShadow = golge
    im.receiveShadow = true
    grup.add(im)
  })
  return grup
}

// Konum, y ekseninde dönüş ve ölçekten matris üretir.
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
export function matris(x, y, z, donus = 0, olcek = 1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    _q.setFromEuler(_e.set(0, donus, 0)).clone(),
    new THREE.Vector3(olcek, olcek, olcek)
  )
}
