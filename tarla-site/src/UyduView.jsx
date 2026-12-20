import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { maketKur } from './tarlaMaketi.js'
import VerimoLogo from './VerimoLogo.jsx'

const U = 10 // 1 sahne birimi = 10 m (= 1 Sentinel-2 pikseli)
const ABARTI = 3 // yükseklik abartma katsayısı
const KATMANLAR = [
  { id: 'uydu', ad: 'Uydu' },
  { id: 'karisik', ad: 'Karışık' },
  { id: 'ndvi', ad: 'NDVI' },
]
const NDVI_OPAK = { uydu: 0, karisik: 0.6, ndvi: 1 }

async function pikseller(url) {
  const blob = await (await fetch(url)).blob()
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const c = document.createElement('canvas')
  c.width = bmp.width
  c.height = bmp.height
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(bmp, 0, 0)
  return g.getImageData(0, 0, bmp.width, bmp.height)
}

function Grafik({ seri, i, onSec }) {
  const W = 280, H = 70, P = 6
  const vals = seri.map((s) => s.ortalama)
  const lo = Math.min(...vals) - 0.03
  const hi = Math.max(...vals) + 0.03
  const x = (k) => P + (k / Math.max(1, seri.length - 1)) * (W - 2 * P)
  const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P)
  return (
    <svg className="grafik" viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
      <polyline points={seri.map((s, k) => `${x(k)},${y(s.ortalama)}`).join(' ')} fill="none" stroke="#86efac" strokeWidth="2" />
      {seri.map((s, k) => (
        <circle key={s.tarih} cx={x(k)} cy={y(s.ortalama)} r={k === i ? 5 : 3}
          fill={k === i ? '#fff' : '#86efac'} onClick={() => onSec(k)} style={{ cursor: 'pointer' }}>
          <title>{`${s.tarih}: ${s.ortalama.toFixed(2)}`}</title>
        </circle>
      ))}
    </svg>
  )
}

// Varsayılan: Burdur örnek tarlası (/uydu/sahne.json).
// Çiftçi panelinde: disVeri = API'den gelen sahne, temel = görüntülerin adresi, ekSekmeler = Riskler vb.,
// urun = { urun, donem, ad, tur }: ek sekmeler açıkken uydu arazisi yerine bu ürünün ekili olduğu tarla maketi görünür.
export default function UyduView({
  disVeri = null,
  temel = '/uydu/',
  geri = { href: '#', yazi: '← Ana sayfa' },
  ust = 'Gerçek uydu verisi',
  ekSekmeler = null,
  sekmeIstek = null,
  urun = null,
  baslik = null,
}) {
  const mountRef = useRef(null)
  const api = useRef({})
  const [veri, setVeri] = useState(null)
  const [hata, setHata] = useState(null)
  const [i, setI] = useState(0)
  const [katman, setKatman] = useState('karisik')
  const [sekme, setSekme] = useState(ekSekmeler ? ekSekmeler[0].id : 'uydu')
  const maketGorunur = !!urun && sekme !== 'uydu'
  const [panelKucuk, setPanelKucuk] = useState(false) // telefonda panel aşağı çekilince 3D görünüm büyür
  const cek = useRef(null)
  const durum = useRef({ i: 0, katman: 'karisik', urun, maketGorunur })
  // Dışarıdan sekme değiştirme isteği (ör. Özet'teki risk kartına dokununca Riskler sekmesi)
  useEffect(() => { if (sekmeIstek) setSekme(sekmeIstek.id) }, [sekmeIstek])

  useEffect(() => {
    if (disVeri) {
      // Uydu fotoğrafı gelmese de arazi ve tarla maketi gösterilir; Uydu sekmesi nedenini söyler.
      if (!disVeri.tarihler.length) setHata('Bu tarlanın uydu fotoğrafları şu an alınamadı. Arazinin şekli, hava ve risk bilgileri yine geçerli.')
      setI(Math.max(0, disVeri.tarihler.length - 1))
      setVeri(disVeri)
      return
    }
    fetch('/uydu/sahne.json')
      .then((r) => {
        if (!r.ok) throw new Error('sahne.json bulunamadı. Önce uydu-servis/site-verisi.mjs çalıştırılmalı.')
        return r.json()
      })
      .then((v) => {
        if (!v.tarihler.length) throw new Error('Veride açık gün yok.')
        setI(v.tarihler.length - 1)
        setVeri(v)
      })
      .catch((e) => setHata(e.message))
  }, [disVeri])

  // 3D sahne
  useEffect(() => {
    if (!veri) return
    let iptal = false
    let raf
    const mount = mountRef.current
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(mount.clientWidth, mount.clientHeight)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(ekSekmeler ? '#f5f5f7' : '#0b1220') // çiftçi panelinde uygulamanın açık zemini
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.5, 5000)
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3f3a2e, 1.1))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(-80, 120, 60)
    scene.add(sun)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.maxPolarAngle = 1.35

    // Sahneyi panelin kapatmadığı alana ortala (telefonda panel altta, ekranın %58'i)
    const kadraj = () => {
      const w = mount.clientWidth, h = mount.clientHeight
      if (ekSekmeler && w <= 700) camera.setViewOffset(w, h, 0, h * (durum.current.panelKucuk ? 0.1 : 0.29), w, h)
      else if (ekSekmeler) camera.setViewOffset(w, h, -190, 0, w, h) // bilgisayarda panel solda
      else camera.clearViewOffset()
    }
    kadraj()
    api.current.kadraj = () => { kadraj(); camera.updateProjectionMatrix() }

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight
      kadraj()
      camera.updateProjectionMatrix()
      renderer.setSize(mount.clientWidth, mount.clientHeight)
    }
    window.addEventListener('resize', onResize)

    let maket = null
    const azHareket = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ;(async () => {
      const { sahne, dem, tarihler, tarla } = veri
      const W = sahne.genislikM / U
      const H = sahne.yukseklikM / U
      const [w0, s0, e0, n0] = sahne.bbox

      // Yükseklik verisini çöz
      const img = await pikseller(`${temel}${dem.dosya}`)
      if (iptal) return
      const dw = img.width, dh = img.height
      const yuk = new Float32Array(dw * dh)
      for (let k = 0; k < dw * dh; k++) {
        const r = img.data[k * 4], g = img.data[k * 4 + 1], b = img.data[k * 4 + 2]
        yuk[k] = (r * 65536 + g * 256 + b) / 10 - 1000
      }
      let min = Infinity, max = -Infinity
      for (const h of yuk) { min = Math.min(min, h); max = Math.max(max, h) }
      const hy = (h) => ((h - min) / U) * ABARTI

      // Arazi: satır 0 = kuzey (-z), sütun 0 = batı (-x)
      const geo = new THREE.PlaneGeometry(W, H, dw - 1, dh - 1)
      for (let k = 0; k < dw * dh; k++) geo.attributes.position.setZ(k, hy(yuk[k]))
      geo.computeVertexNormals()

      const yukseklikAt = (x, z) => {
        const c = Math.min(dw - 1.001, Math.max(0, ((x + W / 2) / W) * (dw - 1)))
        const r = Math.min(dh - 1.001, Math.max(0, ((z + H / 2) / H) * (dh - 1)))
        const c0 = Math.floor(c), r0 = Math.floor(r), fc = c - c0, fr = r - r0
        const v = (cc, rr) => yuk[rr * dw + cc]
        const h = v(c0, r0) * (1 - fc) * (1 - fr) + v(c0 + 1, r0) * fc * (1 - fr) + v(c0, r0 + 1) * (1 - fc) * fr + v(c0 + 1, r0 + 1) * fc * fr
        return hy(h)
      }
      const yerel = ([lon, lat]) => [((lon - w0) / (e0 - w0) - 0.5) * W, ((n0 - lat) / (n0 - s0) - 0.5) * H]

      // Dokular
      const loader = new THREE.TextureLoader()
      const yukle = (f) => {
        const t = loader.load(`${temel}${f}`)
        t.colorSpace = THREE.SRGBColorSpace
        t.magFilter = THREE.NearestFilter
        t.anisotropy = 8
        return t
      }
      const rgbTex = tarihler.map((t) => yukle(t.rgb))
      const ndviTex = tarihler.map((t) => yukle(t.ndvi))

      const arazi = new THREE.Mesh(geo, new THREE.MeshLambertMaterial(rgbTex.length ? { map: rgbTex[0] } : { color: 0xa39470 }))
      arazi.rotation.x = -Math.PI / 2
      const ndviKatman = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        map: ndviTex[0], transparent: true, opacity: 0.6, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }))
      ndviKatman.rotation.x = -Math.PI / 2
      scene.add(arazi, ndviKatman)

      // Kenar perdesi: araziyi bir maket gibi kapatır
      const TABAN = -4
      const kenar = []
      for (let c = 0; c < dw; c++) kenar.push([c, 0])
      for (let r = 1; r < dh; r++) kenar.push([dw - 1, r])
      for (let c = dw - 2; c >= 0; c--) kenar.push([c, dh - 1])
      for (let r = dh - 2; r > 0; r--) kenar.push([0, r])
      kenar.push([0, 0])
      const kp = []
      for (const [c, r] of kenar) {
        const x = (c / (dw - 1) - 0.5) * W
        const z = (r / (dh - 1) - 0.5) * H
        kp.push(x, hy(yuk[r * dw + c]), z, x, TABAN, z)
      }
      const kGeo = new THREE.BufferGeometry()
      kGeo.setAttribute('position', new THREE.Float32BufferAttribute(kp, 3))
      const idx = []
      for (let k = 0; k < kenar.length - 1; k++) {
        const a = k * 2
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
      kGeo.setIndex(idx)
      kGeo.computeVertexNormals()
      scene.add(new THREE.Mesh(kGeo, new THREE.MeshLambertMaterial({ color: 0x5b4632, side: THREE.DoubleSide })))
      const taban = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshLambertMaterial({ color: 0x3b2d20 }))
      taban.rotation.x = Math.PI / 2
      taban.position.y = TABAN
      scene.add(taban)

      // Tarla sınırı
      const halka = tarla.sinir.coordinates[0].map(yerel)
      const sinirNoktalari = []
      for (let k = 0; k < halka.length - 1; k++) {
        const [ax, az] = halka[k], [bx, bz] = halka[k + 1]
        const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5))
        for (let j = 0; j < n; j++) {
          const x = ax + ((bx - ax) * j) / n, z = az + ((bz - az) * j) / n
          sinirNoktalari.push(new THREE.Vector3(x, yukseklikAt(x, z) + 1.2, z))
        }
      }
      sinirNoktalari.push(sinirNoktalari[0].clone())
      const sinir = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(sinirNoktalari),
        new THREE.LineBasicMaterial({ color: 0xffffff })
      )
      scene.add(sinir)

      const m = Math.max(W, H)
      camera.position.set(0, m * 0.75, m * 0.85)
      controls.target.set(0, 0, 0)
      controls.minDistance = m * 0.2
      controls.maxDistance = m * 2.5
      // Çiftçi panelinde kamera doğrudan çiftçinin tarlasına bakar (bütün arazi değil)
      if (ekSekmeler) {
        const xs = halka.map((p) => p[0]), zs = halka.map((p) => p[1])
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
        const f = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 1)
        const d = Math.min(Math.max(f * 4, m * 0.25), m * 0.9)
        controls.target.set(cx, yukseklikAt(cx, cz), cz)
        camera.position.set(cx, controls.target.y + d * 0.62, cz + d * 0.78)
        controls.minDistance = Math.min(f * 1.2, m * 0.2)
      }

      api.current.setTarih = (k) => {
        if (!rgbTex.length) return
        arazi.material.map = rgbTex[k]
        ndviKatman.material.map = ndviTex[k]
      }
      api.current.setKatman = (id) => {
        ndviKatman.material.opacity = NDVI_OPAK[id]
        ndviKatman.visible = rgbTex.length > 0 && NDVI_OPAK[id] > 0
      }
      api.current.setTarih(durum.current.i)
      api.current.setKatman(durum.current.katman)

      // Maket ile uydu arazisi ayrı sahneler: her birinin kendi kamera yeri var
      if (durum.current.urun) {
        renderer.shadowMap.enabled = true
        renderer.shadowMap.type = THREE.PCFSoftShadowMap
        renderer.shadowMap.autoUpdate = false // maket durağan: gölge sadece değişince hesaplanır
        maket = maketKur(halka, () => { renderer.shadowMap.needsUpdate = true })
        const uzak = Math.max(1, 1.08 / camera.aspect)
        const kameralar = {
          false: { yer: camera.position.clone(), hedef: controls.target.clone(), en: m * 0.2, cok: m * 2.5 },
          true: { yer: new THREE.Vector3(37, 48, 63).multiplyScalar(uzak), hedef: new THREE.Vector3(0, -2, 0), en: 12, cok: 160 * uzak },
        }
        let simdi = false
        api.current.setMaket = (g) => {
          if (g === simdi) return
          kameralar[simdi].yer.copy(camera.position)
          kameralar[simdi].hedef.copy(controls.target)
          simdi = g
          camera.position.copy(kameralar[g].yer)
          controls.target.copy(kameralar[g].hedef)
          controls.minDistance = kameralar[g].en
          controls.maxDistance = kameralar[g].cok
          controls.autoRotate = g && !dokunuldu
          renderer.shadowMap.needsUpdate = true
        }
        // Girişteki maket gibi yavaşça döner, çiftçi dokununca durur
        let dokunuldu = azHareket
        controls.autoRotateSpeed = 0.6
        controls.addEventListener('start', () => { dokunuldu = true; controls.autoRotate = false })
        api.current.setUrun = (u) => maket.ek(u).catch((e) => console.error('Ürün modeli yüklenemedi', e))
        api.current.setUrun(durum.current.urun)
        api.current.setMaket(durum.current.maketGorunur)
      }

      const tick = () => {
        raf = requestAnimationFrame(tick)
        controls.update()
        if (maket && !azHareket) maket.esinti(performance.now() / 1000)
        renderer.render(maket && durum.current.maketGorunur ? maket.scene : scene, camera)
      }
      tick()
    })().catch((e) => setHata(e.message))

    return () => {
      iptal = true
      cancelAnimationFrame(raf)
      api.current = {}
      window.removeEventListener('resize', onResize)
      controls.dispose()
      maket?.kapat()
      renderer.dispose()
      mount.removeChild(renderer.domElement)
    }
  }, [veri])

  useEffect(() => {
    durum.current.i = i
    api.current.setTarih?.(i)
  }, [i])
  useEffect(() => {
    durum.current.katman = katman
    api.current.setKatman?.(katman)
  }, [katman])

  useEffect(() => {
    durum.current.panelKucuk = panelKucuk
    api.current.kadraj?.()
  }, [panelKucuk])
  useEffect(() => {
    durum.current.maketGorunur = maketGorunur
    api.current.setMaket?.(maketGorunur)
  }, [maketGorunur])
  useEffect(() => {
    durum.current.urun = urun
    if (urun) api.current.setUrun?.(urun)
  }, [urun?.urun, urun?.donem, urun?.ad, urun?.tur])

  const t = veri?.tarihler[i]

  return (
    <div className="uydu">
      <div ref={mountRef} className="uydu-canvas" />
      {geri && (geri.onClick
        ? <button className="geri" onClick={geri.onClick}>{geri.yazi}</button>
        : <a className="geri" href={geri.href}>{geri.yazi}</a>)}

      <div className={`uydu-panel${ekSekmeler ? ' sekmeli' : ''}${panelKucuk ? ' kucuk' : ''}`}>
        {ekSekmeler && (
          <button className="cekmece-tutamac" aria-label={panelKucuk ? 'Paneli aç' : '3D görünümü büyüt'}
            onPointerDown={(e) => { cek.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerUp={(e) => {
              if (cek.current == null) return
              const dy = e.clientY - cek.current
              cek.current = null
              setPanelKucuk(Math.abs(dy) < 20 ? !panelKucuk : dy > 0) // aşağı çek: küçült, yukarı çek: aç, dokun: değiştir
            }}
            onPointerCancel={() => { cek.current = null }}>
            <span />
          </button>
        )}
        <div className="panel-marka"><VerimoLogo boyut={24} alt="Verimo" /><span className="ust">{ust}</span></div>
        <h2>{baslik || (veri ? veri.tarla.ad : hata ? 'Seçtiğin tarla' : 'Yükleniyor…')}</h2>
        {ekSekmeler && (
          <div className="sekmeler">
            {ekSekmeler.map((s) => (
              <button key={s.id} className={sekme === s.id ? 'on' : ''} onClick={() => { setSekme(s.id); setPanelKucuk(false) }}>{s.ad}</button>
            ))}
            <button className={sekme === 'uydu' ? 'on' : ''} onClick={() => { setSekme('uydu'); setPanelKucuk(false) }}>Uydu</button>
          </div>
        )}
        {ekSekmeler && sekme !== 'uydu' && ekSekmeler.find((s) => s.id === sekme)?.icerik}
        {sekme === 'uydu' && hata && <p className={ekSekmeler ? 'ap-bilgi-kutu' : 'hata'}>{hata}</p>}
        {sekme === 'uydu' && t && (
          <>
            <div className="katman">
              {KATMANLAR.map((k) => (
                <button key={k.id} className={katman === k.id ? 'on' : ''} onClick={() => setKatman(k.id)}>{k.ad}</button>
              ))}
            </div>

            <div className="tarih">
              <span>Tarih</span>
              <b>{new Date(t.tarih).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}</b>
            </div>
            <input type="range" min={0} max={veri.tarihler.length - 1} value={i} onChange={(e) => setI(+e.target.value)} />

            <div className="olcum">
              <div><span>Tarla NDVI ort.</span><b>{t.ortalama.toFixed(2)}</b></div>
              <div><span>Min / maks</span><b>{t.min.toFixed(2)} / {t.max.toFixed(2)}</b></div>
              <div><span>Bulutsuz</span><b>%{Math.round(t.acikOran * 100)}</b></div>
            </div>

            <Grafik seri={veri.tarihler} i={i} onSec={setI} />

            <div className="lejant">
              <div className="bar" />
              <div className="etiket"><span>0 sorunlu</span><span>0.4</span><span>0.8 sağlıklı</span></div>
            </div>
          </>
        )}
      </div>

      {veri && maketGorunur && (
        <div className="kaynak">Tarlanın şekli gerçek, bitkiler temsili. Uydu görüntüsü için "Uydu" sekmesine bas.</div>
      )}
      {veri && !maketGorunur && (
        <div className="kaynak">
          {veri.kaynak} · Yükseklik: {veri.demKaynak} (×{ABARTI} abartılı) · Beyaz çizgi: tarla sınırı
          {/GLO-30/.test(veri.demKaynak || '') && (
            <span className="lisans">
              Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under
              COPERNICUS by the European Union and ESA; all rights reserved.
            </span>
          )}
        </div>
      )}
    </div>
  )
}
