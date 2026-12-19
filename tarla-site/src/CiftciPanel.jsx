import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import UyduView from './UyduView.jsx'
import { havaGetir, riskleriHesapla, HAVA_KAYNAK, SEVIYE_ADI } from './risk.js'

// Çiftçi paneli: 1) haritadan tarlayı seç  2) uydu + hava verisi canlı çekilir  3) 3D tarla ve riskler
const BOYUTLAR = [
  { ad: 'Küçük', m: 100 },
  { ad: 'Orta', m: 200 },
  { ad: 'Büyük', m: 400 },
]
const TURKIYE = { merkez: [39.2, 34.5], zum: 6 }
const MESAJLAR = [
  'Uydunun tarlanın üzerinden geçtiği günler taranıyor…',
  'Bulutlu günler ayıklanıyor…',
  'Sentinel-2 görüntüleri indiriliyor…',
  'Bitki sağlığı (NDVI) hesaplanıyor…',
  'Arazi yükseklik verisi alınıyor…',
  '3D tarla hazırlanıyor…',
]

// Tıklanan noktanın çevresinde kare tarla: [[lon,lat],...]
function kare([lat, lon], m) {
  const dLat = m / 2 / 110574
  const dLon = m / 2 / (111320 * Math.cos((lat * Math.PI) / 180))
  return [[lon - dLon, lat - dLat], [lon + dLon, lat - dLat], [lon + dLon, lat + dLat], [lon - dLon, lat + dLat]]
}
const merkezi = (noktalar) => [
  noktalar.reduce((s, p) => s + p[1], 0) / noktalar.length,
  noktalar.reduce((s, p) => s + p[0], 0) / noktalar.length,
]

function Harita({ gorunum, secim, setSecim, mod, boyut }) {
  const kutuRef = useRef(null)
  const ref = useRef({})

  useEffect(() => {
    const harita = L.map(kutuRef.current, { zoomControl: false, attributionControl: true })
      .setView(gorunum.current.merkez, gorunum.current.zum)
    L.control.zoom({ position: 'topright' }).addTo(harita)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, attribution: 'Uydu haritası: Esri, Maxar, Earthstar Geographics',
    }).addTo(harita)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
    }).addTo(harita)
    const katman = L.layerGroup().addTo(harita)
    ref.current = { harita, katman }
    harita.on('moveend', () => {
      const c = harita.getCenter()
      gorunum.current = { merkez: [c.lat, c.lng], zum: harita.getZoom() }
    })
    window.__harita = harita
    return () => harita.remove()
  }, [])

  // Tıklama: kare modunda kareyi yerleştir, çizim modunda köşe ekle
  useEffect(() => {
    const { harita } = ref.current
    const tikla = (e) => {
      const p = [e.latlng.lat, e.latlng.lng]
      if (mod === 'kare') setSecim({ tur: 'kare', merkez: p, noktalar: kare(p, boyut) })
      else setSecim((s) => ({ tur: 'cizim', noktalar: [...(s?.tur === 'cizim' ? s.noktalar : []), [p[1], p[0]]] }))
    }
    harita.on('click', tikla)
    return () => harita.off('click', tikla)
  }, [mod, boyut, setSecim])

  // Boyut değişince kareyi yeniden çiz
  useEffect(() => {
    if (secim?.tur === 'kare') setSecim({ ...secim, noktalar: kare(secim.merkez, boyut) })
  }, [boyut])

  // Seçimi çiz
  useEffect(() => {
    const { katman } = ref.current
    katman.clearLayers()
    if (!secim?.noktalar.length) return
    const ll = secim.noktalar.map(([lon, lat]) => [lat, lon])
    const stil = { color: '#22c55e', weight: 3, fillColor: '#22c55e', fillOpacity: 0.18 }
    if (ll.length >= 3) L.polygon(ll, stil).addTo(katman)
    else if (ll.length === 2) L.polyline(ll, stil).addTo(katman)
    ll.forEach((p) => secim.tur === 'cizim' && L.circleMarker(p, { radius: 5, color: '#fff', weight: 2, fillColor: '#22c55e', fillOpacity: 1 }).addTo(katman))
  }, [secim])

  return <div ref={kutuRef} className="ciftci-harita" />
}

function RiskPaneli({ hava, hata, ad }) {
  const [konusuyor, setKonusuyor] = useState(false)
  useEffect(() => () => window.speechSynthesis?.cancel(), [])

  if (hata) return <p className="hata">{hata}</p>
  if (!hava) return <p className="risk-bekle">Canlı hava verisi alınıyor…</p>

  const { liste, oncelikli } = riskleriHesapla(hava)
  const s = hava.saatler[hava.simdi]

  const seslendir = () => {
    const ss = window.speechSynthesis
    if (!ss) return
    if (konusuyor) { ss.cancel(); setKonusuyor(false); return }
    const metin = [
      ad ? `Merhaba ${ad}.` : 'Merhaba.',
      oncelikli.ozet,
      ...liste.filter((r) => r !== oncelikli).map((r) => `${r.ad}: ${r.ozet}`),
    ].join(' ')
    const u = new SpeechSynthesisUtterance(metin)
    u.lang = 'tr-TR'
    const tr = ss.getVoices().find((v) => v.lang?.toLowerCase().startsWith('tr'))
    if (tr) u.voice = tr
    u.rate = 0.95
    u.onend = u.onerror = () => setKonusuyor(false)
    ss.cancel()
    ss.speak(u)
    setKonusuyor(true)
  }

  return (
    <div className="riskler">
      <div className={`ajan-diyor ${oncelikli.seviye}`}>
        <span>Tarla Ajanı diyor ki</span>
        <p>{oncelikli.ozet}</p>
        {'speechSynthesis' in window && (
          <button onClick={seslendir}>{konusuyor ? '■ Durdur' : '▶ Sesli dinle'}</button>
        )}
      </div>

      <div className="olcum">
        <div><span>Şu an</span><b>{Math.round(hava.anlik)} °C</b></div>
        <div><span>Nem</span><b>%{s.nem}</b></div>
        <div><span>Rüzgâr</span><b>{Math.round(s.ruzgar)} km/s</b></div>
      </div>

      {liste.map((r) => (
        <details key={r.id} className={`risk-kart ${r.seviye}`} open={r === oncelikli}>
          <summary>
            <b>{r.ad}</b>
            <span className="seviye">{r.seviyeAdi || SEVIYE_ADI[r.seviye]}</span>
          </summary>
          <p>{r.ozet}</p>
          <ul>{r.nedenler.map((n) => <li key={n}>{n}</li>)}</ul>
          {r.not && <p className="risk-not">{r.not}</p>}
        </details>
      ))}
      <p className="risk-kaynak">{HAVA_KAYNAK}. Tahminler 2 m yükseklikteki hava içindir.</p>
    </div>
  )
}

export default function CiftciPanel() {
  const ad = sessionStorage.getItem('ciftciAdi') || ''
  const gorunum = useRef(TURKIYE)
  const [durum, setDurum] = useState('harita') // harita | yukleniyor | sonuc
  const [mod, setMod] = useState('kare')
  const [boyut, setBoyut] = useState(200)
  const [secim, setSecim] = useState(null)
  const [ara, setAra] = useState('')
  const [bilgi, setBilgi] = useState('')
  const [sahne, setSahne] = useState(null)
  const [hata, setHata] = useState(null)
  const [hava, setHava] = useState(null)
  const [havaHata, setHavaHata] = useState(null)
  const [sure, setSure] = useState(0)

  const hazir = secim?.noktalar.length >= 3

  const git = (lat, lon, zum) => {
    gorunum.current = { merkez: [lat, lon], zum }
    window.__harita?.setView([lat, lon], zum)
  }

  const konumum = () => {
    if (!navigator.geolocation) return setBilgi('Tarayıcın konum desteklemiyor.')
    setBilgi('Konumun alınıyor…')
    navigator.geolocation.getCurrentPosition(
      (p) => { setBilgi(''); git(p.coords.latitude, p.coords.longitude, 17) },
      () => setBilgi('Konum alınamadı. Haritada tarlana yaklaşıp tıklayabilirsin.'),
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const aramaYap = async (e) => {
    e.preventDefault()
    if (!ara.trim()) return
    setBilgi('Aranıyor…')
    try {
      const u = new URL('https://nominatim.openstreetmap.org/search')
      u.search = new URLSearchParams({ format: 'json', limit: 1, countrycodes: 'tr', 'accept-language': 'tr', q: ara.trim() })
      const [y] = await (await fetch(u)).json()
      if (!y) return setBilgi('Bulunamadı. Köy, ilçe ya da il adı yazmayı dene.')
      setBilgi('')
      git(+y.lat, +y.lon, 15)
    } catch {
      setBilgi('Arama yapılamadı.')
    }
  }

  const analizEt = async () => {
    if (!hazir) return
    setDurum('yukleniyor')
    setHata(null); setHava(null); setHavaHata(null); setSahne(null)
    const [lat, lon] = secim.tur === 'kare' ? secim.merkez : merkezi(secim.noktalar)
    havaGetir(lat, lon).then(setHava).catch((e) => setHavaHata(e.message))
    try {
      const sinir = secim.noktalar.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`).join(';')
      const res = await fetch(`/api/tarla?sinir=${encodeURIComponent(sinir)}`)
      const j = await res.json().catch(() => ({ hata: 'Sunucudan yanıt alınamadı.' }))
      if (!res.ok || j.hata) throw new Error(j.hata || 'Uydu verisi alınamadı.')
      setSahne(j)
      setDurum('sonuc')
    } catch (e) {
      setHata(e.message)
    }
  }

  // Yükleme süresi sayacı
  useEffect(() => {
    if (durum !== 'yukleniyor') return
    setSure(0)
    const id = setInterval(() => setSure((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [durum])

  if (durum === 'sonuc' && sahne) {
    return (
      <UyduView
        key={sahne.anahtar}
        disVeri={sahne}
        temel={sahne.temel}
        ust={ad ? `Merhaba ${ad}` : 'Çiftçi paneli'}
        geri={{ onClick: () => setDurum('harita'), yazi: '← Başka tarla' }}
        ekSekmeler={[{ id: 'riskler', ad: 'Riskler', icerik: <RiskPaneli hava={hava} hata={havaHata} ad={ad} /> }]}
      />
    )
  }

  return (
    <div className="ciftci">
      <Harita gorunum={gorunum} secim={secim} setSecim={setSecim} mod={mod} boyut={boyut} />
      <a className="geri" href="#giris">← Çıkış</a>

      <div className="ciftci-panel">
        <span className="ust">{ad ? `Merhaba ${ad}` : 'Çiftçi paneli'}</span>
        <h2>Tarlanı seç</h2>

        <form className="ciftci-ara" onSubmit={aramaYap}>
          <input value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Köy, ilçe ya da il ara" />
          <button type="submit">Ara</button>
        </form>
        <button className="ciftci-konum" onClick={konumum}>◎ Konumuma git</button>
        {bilgi && <p className="ciftci-bilgi">{bilgi}</p>}

        <div className="katman">
          <button className={mod === 'kare' ? 'on' : ''} onClick={() => { setMod('kare'); setSecim(null) }}>Dokun, seç</button>
          <button className={mod === 'cizim' ? 'on' : ''} onClick={() => { setMod('cizim'); setSecim(null) }}>Sınırını çiz</button>
        </div>

        {mod === 'kare' ? (
          <>
            <p className="ciftci-ipucu">Haritada tarlanın ortasına dokun.</p>
            <div className="katman kucuk">
              {BOYUTLAR.map((b) => (
                <button key={b.m} className={boyut === b.m ? 'on' : ''} onClick={() => setBoyut(b.m)}>{b.ad} ({b.m} m)</button>
              ))}
            </div>
          </>
        ) : (
          <p className="ciftci-ipucu">
            Tarlanın köşelerine sırayla dokun ({secim?.noktalar.length || 0} köşe).
            {secim?.noktalar.length > 0 && <button className="metin-dugme" onClick={() => setSecim(null)}>Temizle</button>}
          </p>
        )}

        <button className="giris-dugme" disabled={!hazir} onClick={analizEt}>
          {hazir ? 'Tarlamı analiz et ›' : 'Önce tarlanı seç'}
        </button>
      </div>

      {durum === 'yukleniyor' && (
        <div className="ciftci-yukleme">
          <div className="yukleme-kutu">
            {hata ? (
              <>
                <h3>Bir sorun oldu</h3>
                <p className="hata">{hata}</p>
                <div className="dugmeler-yan">
                  <button className="giris-dugme" onClick={analizEt}>Tekrar dene</button>
                  <button className="metin-dugme" onClick={() => setDurum('harita')}>Geri dön</button>
                </div>
              </>
            ) : (
              <>
                <div className="donen" />
                <h3>Tarlan uydudan inceleniyor</h3>
                <p>{MESAJLAR[Math.min(MESAJLAR.length - 1, Math.floor(sure / 3))]}</p>
                <p className="sure">{sure} sn · ilk seferde 15–40 saniye sürebilir</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
