import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import UyduView from './UyduView.jsx'
import { havaGetir, havaGetirTarih, riskleriHesapla, donHesapla, tarlaNotlari, HAVA_KAYNAK, SEVIYE_ADI } from './risk.js'
import { URUNLER, SULAMA, EKIPMAN, onerilenDonem, varsayilanProfil, profilOku, profilYaz } from './urunler.js'
import { tarlaAnalizi } from './tarlaAnalizi.js'

// Çiftçi paneli: 1) haritadan tarlayı seç  2) tarla profili (ürün, dönem, sulama, ekipman)
// 3) uydu + hava verisi canlı çekilir  4) özet, 4 günlük don takvimi, riskler ve 3D tarla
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

function kare([lat, lon], m) {
  const dLat = m / 2 / 110574
  const dLon = m / 2 / (111320 * Math.cos((lat * Math.PI) / 180))
  return [[lon - dLon, lat - dLat], [lon + dLon, lat - dLat], [lon + dLon, lat + dLat], [lon - dLon, lat + dLat]]
}
const merkezi = (noktalar) => [
  noktalar.reduce((s, p) => s + p[1], 0) / noktalar.length,
  noktalar.reduce((s, p) => s + p[0], 0) / noktalar.length,
]
const kucuk = (s) => s.toLocaleLowerCase('tr-TR')

// ---------- Harita ----------
function Harita({ gorunum, haritaRef, secim, setSecim, mod, boyut }) {
  const kutuRef = useRef(null)
  const katmanRef = useRef(null)

  useEffect(() => {
    const harita = L.map(kutuRef.current, { zoomControl: false }).setView(gorunum.current.merkez, gorunum.current.zum)
    L.control.zoom({ position: 'bottomright' }).addTo(harita)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, attribution: 'Uydu haritası: Esri, Maxar, Earthstar Geographics',
    }).addTo(harita)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
    }).addTo(harita)
    katmanRef.current = L.layerGroup().addTo(harita)
    harita.on('moveend', () => {
      const c = harita.getCenter()
      gorunum.current = { merkez: [c.lat, c.lng], zum: harita.getZoom() }
    })
    haritaRef.current = harita
    return () => { harita.remove(); haritaRef.current = null }
  }, [])

  useEffect(() => {
    const harita = haritaRef.current
    const tikla = (e) => {
      const p = [e.latlng.lat, e.latlng.lng]
      if (mod === 'kare') setSecim({ tur: 'kare', merkez: p, noktalar: kare(p, boyut) })
      else setSecim((s) => ({ tur: 'cizim', noktalar: [...(s?.tur === 'cizim' ? s.noktalar : []), [p[1], p[0]]] }))
    }
    harita.on('click', tikla)
    return () => harita.off('click', tikla)
  }, [mod, boyut, setSecim])

  useEffect(() => {
    if (secim?.tur === 'kare') setSecim({ ...secim, noktalar: kare(secim.merkez, boyut) })
  }, [boyut])

  useEffect(() => {
    const katman = katmanRef.current
    katman.clearLayers()
    if (!secim?.noktalar.length) return
    const ll = secim.noktalar.map(([lon, lat]) => [lat, lon])
    const stil = { color: '#34c759', weight: 3, fillColor: '#34c759', fillOpacity: 0.2 }
    if (ll.length >= 3) L.polygon(ll, stil).addTo(katman)
    else if (ll.length === 2) L.polyline(ll, stil).addTo(katman)
    if (secim.tur === 'cizim') ll.forEach((p) => L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: '#34c759', fillOpacity: 1 }).addTo(katman))
  }, [secim])

  return <div ref={kutuRef} className="ciftci-harita" />
}

// ---------- Ortak küçük parçalar ----------
function Secenekler({ secenekler, deger, onSec, oneri }) {
  return (
    <div className="ap-secenekler">
      {Object.entries(secenekler).map(([id, ad]) => (
        <button key={id} type="button" className={deger === id ? 'on' : ''} onClick={() => onSec(id)}>
          {ad}
          {oneri === id && <span className="ap-oneri">önerilen</span>}
        </button>
      ))}
    </div>
  )
}

// ---------- Profil ----------
function ProfilSayfasi({ profil, onKaydet, onKapat, ilk }) {
  const [p, setP] = useState(profil)
  const urun = URUNLER[p.urun]
  const oneri = onerilenDonem(p.urun)
  const donemler = Object.fromEntries(Object.entries(urun.donemler).map(([id, d]) => [id, d.ad]))
  const d = urun.donemler[p.donem]

  return (
    <div className="ap-perde" onClick={onKapat}>
      <form className="ap-sayfa" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onKaydet(p) }}>
        <div className="ap-tutamac" />
        <h2>Tarla profili</h2>
        <p className="ap-ikincil">{ilk ? 'Uydu verisi bu sırada hazırlanıyor. ' : ''}Tavsiyeler ürününe, dönemine ve ekipmanına göre değişir.</p>

        <h3>Ne yetiştiriyorsun?</h3>
        <Secenekler
          secenekler={Object.fromEntries(Object.entries(URUNLER).map(([id, u]) => [id, u.ad]))}
          deger={p.urun}
          onSec={(id) => setP({ ...p, urun: id, donem: onerilenDonem(id), donemElle: false })}
        />

        <h3>Şu an hangi dönemde?</h3>
        <Secenekler secenekler={donemler} deger={p.donem} oneri={oneri} onSec={(id) => setP({ ...p, donem: id, donemElle: id !== oneri })} />
        <p className="ap-not">
          {d.t10 != null
            ? <>Bu dönemde <b>{d.t10.toLocaleString('tr-TR')} °C</b> ve altında zarar başlar{d.t90 != null && <>, <b>{d.t90.toLocaleString('tr-TR')} °C</b> ve altında ağır zarar</>}. Önerilen dönem bugünün tarihine göre; tarlanda farklıysa değiştir.</>
            : 'Bu dönemde tarlada dondan etkilenecek bitki yok.'}
        </p>

        <h3>Nasıl suluyorsun?</h3>
        <Secenekler secenekler={SULAMA} deger={p.sulama} onSec={(id) => setP({ ...p, sulama: id })} />
        {p.sulama !== 'yok' && (
          <label className="ap-alan">
            <span>Son sulama tarihi <i>(isteğe bağlı)</i></span>
            <input type="date" value={p.sonSulama} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setP({ ...p, sonSulama: e.target.value })} />
          </label>
        )}

        <h3>Dona karşı ne var?</h3>
        <Secenekler secenekler={EKIPMAN} deger={p.ekipman} onSec={(id) => setP({ ...p, ekipman: id })} />

        <button className="ap-dugme" type="submit">{ilk ? 'Kaydet ve tarlamı göster' : 'Kaydet'}</button>
        <p className="ap-kaynak">Kritik sıcaklıklar: {d.kaynak || urun.kaynak}. Yöntem MGM Zirai Don Uyarı Sistemi'ne dayanır; değerler yaklaşıktır.</p>
      </form>
    </div>
  )
}

// ---------- Geçmiş don gecesi (canlı hesaptan ayrı, geçmiş tarihli gerçek veriyle tekrar oynatma) ----------
const GECMIS_OLAY = { gun: '2025-04-10', ad: '10–13 Nisan 2025', aciklama: 'Türkiye’nin birçok bölgesinde meyve bahçelerini vuran ilkbahar don olayı' }

function GecmisDon({ merkez, profil, analiz, onKapat }) {
  const [hava, setHava] = useState(null)
  const [hata, setHata] = useState(null)
  useEffect(() => {
    havaGetirTarih(merkez[1], merkez[0], GECMIS_OLAY.gun).then(setHava).catch((e) => setHata(e.message))
  }, [])

  // O tarihteki dönem: ürünün takvimine göre (Nisan: elmada çiçeklenme gibi)
  const o = { ...profil, donem: onerilenDonem(profil.urun, new Date(GECMIS_OLAY.gun + 'T12:00:00')) }
  const urun = URUNLER[o.urun]
  const don = hava && donHesapla(hava, o, analiz)
  const riskli = don && (don.seviye === 'yuksek' || don.seviye === 'kritik')

  return (
    <div className="ap-perde" onClick={onKapat}>
      <div className="ap-sayfa" onClick={(e) => e.stopPropagation()}>
        <div className="ap-tutamac" />
        <span className="ap-gecmis-rozet">Geçmiş tarihli gerçek veri · canlı uyarı değildir</span>
        <h2>Geçmiş don gecesi</h2>
        <p className="ap-ikincil">
          {GECMIS_OLAY.ad}: {GECMIS_OLAY.aciklama}. Bu tarlanın o günlere ait gerçek saatlik verisiyle, 10 Nisan öğleden sonra
          Tarla Ajanı'na bakılsaydı ne söyleyeceğini gösteriyoruz.
        </p>
        {hata && <p className="ap-hata">{hata}</p>}
        {!hava && !hata && <p className="ap-ikincil">Arşivden veri alınıyor…</p>}
        {don && (
          <>
            <div className="ap-profil statik"><span>{urun.ad} · {urun.donemler[o.donem].ad}</span><b>o tarihteki dönem</b></div>
            <div className={`ap-ajan ${don.seviye}`}>
              <span className="ap-etiket">10 Nisan 2025, 14:00 · Tarla Ajanı derdi ki</span>
              <p>{don.ozet}</p>
            </div>
            <h3 className="ap-baslik">Don takvimi <span>10–13 Nisan 2025</span></h3>
            <div className="ap-gunler">
              {don.gunler.map((g, k) => (
                <div key={g.tarih} className={`ap-gun ${g.seviye}`}>
                  <span>{+g.tarih.slice(8)} Nis</span>
                  <b>{Math.round(g.en.sicaklik)}°</b>
                  <i>{SEVIYE_ADI[g.seviye]}</i>
                </div>
              ))}
            </div>
            <ul className="ap-liste">{don.nedenler.map((n) => <li key={n}>{n}</li>)}</ul>

            <h3 className="ap-baslik">Ekipmanın farklı olsaydı</h3>
            {riskli ? (
              <div className="ap-notlar">
                {Object.entries(EKIPMAN).map(([id, ad]) => {
                  const r = donHesapla(hava, { ...o, ekipman: id }, analiz)
                  const talimat = r.ozet.split(/(?<=:\s(?:ağır\s)?zarar riski var\.)\s/)[1] || r.ozet
                  return (
                    <div key={id} className={`ap-notkart${id === profil.ekipman ? ' secili' : ''}`}>
                      <b>{ad}{id === profil.ekipman ? ' (senin profilin)' : ''}</b>
                      <p>{talimat}</p>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="ap-not">Bu tarlada o günlerde sıcaklık {urun.ad.toLocaleLowerCase('tr-TR')} için kritik eşiğe inmedi; ekipman önerisi gerekmedi. Daha yüksek ya da çukur bir tarla seçip tekrar dene.</p>
            )}
            <p className="ap-kaynak">Veri: Open-Meteo geçmiş tahmin arşivi (CC BY 4.0), tarlanın koordinatı. Kritik sıcaklıklar: {urun.donemler[o.donem].kaynak || urun.kaynak}.</p>
          </>
        )}
        <button className="ap-dugme" onClick={onKapat}>Kapat</button>
      </div>
    </div>
  )
}

// ---------- Özet ----------
function Seslendir({ metin }) {
  const [konusuyor, setKonusuyor] = useState(false)
  useEffect(() => () => window.speechSynthesis?.cancel(), [])
  if (!('speechSynthesis' in window)) return null
  const tikla = () => {
    const ss = window.speechSynthesis
    if (konusuyor) { ss.cancel(); setKonusuyor(false); return }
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
  return <button className="ap-ses" onClick={tikla}>{konusuyor ? '■ Durdur' : '▶ Sesli dinle'}</button>
}

function OzetPaneli({ hava, havaHata, profil, analiz, ad, onProfil, onGecmis, sureler }) {
  if (havaHata) return <p className="ap-hata">{havaHata}</p>
  if (!hava) return <p className="ap-ikincil">Canlı hava verisi alınıyor…</p>
  const { liste, oncelikli } = riskleriHesapla(hava, profil, analiz)
  const don = liste[0]
  const urun = URUNLER[profil.urun]
  const notlar = tarlaNotlari(analiz, profil)
  const s = hava.saatler[hava.simdi]
  const sesMetni = [ad ? `Merhaba ${ad}.` : 'Merhaba.', oncelikli.ozet, ...liste.filter((r) => r !== oncelikli).map((r) => `${r.ad}: ${r.ozet}`)].join(' ')

  return (
    <div className="ap-ozet">
      <button className="ap-profil" onClick={onProfil}>
        <span>{urun.ad} · {urun.donemler[profil.donem].ad}</span>
        <b>Profili düzenle ›</b>
      </button>

      <div className={`ap-ajan ${oncelikli.seviye}`}>
        <span className="ap-etiket">Tarla Ajanı diyor ki</span>
        <p>{oncelikli.ozet}</p>
        <Seslendir metin={sesMetni} />
      </div>

      <h3 className="ap-baslik">Don takvimi <span>4 gün · {urun.ad}</span></h3>
      <div className="ap-gunler">
        {don.gunler.map((g) => (
          <div key={g.tarih} className={`ap-gun ${g.seviye}`}>
            <span>{g.etiket}</span>
            <b>{Math.round(g.en.sicaklik)}°</b>
            <i>{SEVIYE_ADI[g.seviye]}</i>
          </div>
        ))}
      </div>

      <button className="ap-gecmis" onClick={onGecmis}>
        <span>Geçmiş bir don gecesini bu tarlada dene</span>
        <b>{GECMIS_OLAY.ad} ›</b>
      </button>

      <div className="ap-olcum">
        <div><span>Şu an</span><b>{Math.round(hava.anlik)} °C</b></div>
        <div><span>Nem</span><b>%{s.nem}</b></div>
        <div><span>Rüzgâr</span><b>{Math.round(s.ruzgar)} km/s</b></div>
        <div><span>Rakım</span><b>{analiz?.arazi ? analiz.arazi.rakim : Math.round(hava.rakim)} m</b></div>
      </div>

      {notlar.length > 0 && (
        <>
          <h3 className="ap-baslik">Bu tarlaya özel <span>uydu ve arazi</span></h3>
          <div className="ap-notlar">
            {notlar.map((n) => (
              <div key={n.baslik} className="ap-notkart">
                <b>{n.baslik}</b>
                <p>{n.metin}</p>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="ap-kaynak">{HAVA_KAYNAK}. Uydu: Copernicus Sentinel-2.</p>
      {sureler && (
        <p className="ap-kaynak">
          Uydu analizi {sureler.toplam.toLocaleString('tr-TR')} sn: NDVI serisi {sureler.ndviSerisi.toLocaleString('tr-TR')} sn ·
          görüntüler {sureler.goruntuler.toLocaleString('tr-TR')} sn · yükseklik {sureler.yukseklik.toLocaleString('tr-TR')} sn
        </p>
      )}
    </div>
  )
}

function RiskPaneli({ hava, havaHata, profil, analiz }) {
  if (havaHata) return <p className="ap-hata">{havaHata}</p>
  if (!hava) return <p className="ap-ikincil">Canlı hava verisi alınıyor…</p>
  const { liste, oncelikli } = riskleriHesapla(hava, profil, analiz)
  return (
    <div className="ap-riskler">
      {liste.map((r) => (
        <details key={r.id} className={`ap-risk ${r.seviye}`} open={r === oncelikli}>
          <summary>
            <b>{r.ad}</b>
            <span className="ap-rozet">{r.seviyeAdi || SEVIYE_ADI[r.seviye]}</span>
          </summary>
          <p>{r.ozet}</p>
          <ul>{r.nedenler.map((n) => <li key={n}>{n}</li>)}</ul>
          {r.kaynak && <p className="ap-kaynak">Eşik kaynağı: {r.kaynak}</p>}
        </details>
      ))}
      <p className="ap-kaynak">{HAVA_KAYNAK}. Tahminler 2 m yükseklikteki hava içindir.</p>
    </div>
  )
}

// ---------- Ana bileşen ----------
export default function CiftciPanel() {
  const ad = sessionStorage.getItem('ciftciAdi') || ''
  const gorunum = useRef(TURKIYE)
  const haritaRef = useRef(null)
  const [durum, setDurum] = useState('harita') // harita | yukleniyor | sonuc
  const [profilAcik, setProfilAcik] = useState(false)
  const [gecmisAcik, setGecmisAcik] = useState(false)
  const [ilkProfil, setIlkProfil] = useState(false)
  const [profil, setProfil] = useState(() => profilOku() || varsayilanProfil())
  const [mod, setMod] = useState('kare')
  const [boyut, setBoyut] = useState(200)
  const [secim, setSecim] = useState(null)
  const [ara, setAra] = useState('')
  const [bilgi, setBilgi] = useState('')
  const [sahne, setSahne] = useState(null)
  const [analiz, setAnaliz] = useState(null)
  const [hata, setHata] = useState(null)
  const [hava, setHava] = useState(null)
  const [havaHata, setHavaHata] = useState(null)
  const [sure, setSure] = useState(0)
  const istek = useRef(0)

  const hazir = secim?.noktalar.length >= 3

  const git = (lat, lon, zum) => {
    gorunum.current = { merkez: [lat, lon], zum }
    haritaRef.current?.setView([lat, lon], zum)
  }

  const konumum = () => {
    if (!navigator.geolocation) return setBilgi('Tarayıcın konum desteklemiyor.')
    setBilgi('Konumun alınıyor…')
    navigator.geolocation.getCurrentPosition(
      (p) => { setBilgi(''); git(p.coords.latitude, p.coords.longitude, 17) },
      () => setBilgi('Konum alınamadı. Haritada tarlana yaklaşıp dokunabilirsin.'),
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

  // Veriyi hemen çekmeye başla; çiftçi profili doldururken uydu verisi hazırlanır.
  const veriCek = async () => {
    const no = ++istek.current
    setHata(null); setHava(null); setHavaHata(null); setSahne(null); setAnaliz(null)
    const [lat, lon] = secim.tur === 'kare' ? secim.merkez : merkezi(secim.noktalar)
    havaGetir(lat, lon).then((h) => no === istek.current && setHava(h)).catch((e) => no === istek.current && setHavaHata(e.message))
    try {
      const sinir = secim.noktalar.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`).join(';')
      const res = await fetch(`/api/tarla?sinir=${encodeURIComponent(sinir)}`)
      const j = await res.json().catch(() => ({ hata: 'Sunucudan yanıt alınamadı.' }))
      if (!res.ok || j.hata) throw new Error(j.hata || 'Uydu verisi alınamadı.')
      if (no !== istek.current) return
      setSahne(j)
      tarlaAnalizi(j, j.temel).then((a) => no === istek.current && setAnaliz(a)).catch(() => {})
    } catch (e) {
      if (no === istek.current) setHata(e.message)
    }
  }

  const analizEt = () => {
    if (!hazir) return
    setSure(0)
    veriCek()
    setIlkProfil(true)
    setProfilAcik(true)
  }

  const profilKaydet = (p) => {
    setProfil(p)
    profilYaz(p)
    setProfilAcik(false)
    if (ilkProfil) { setIlkProfil(false); setDurum('yukleniyor') }
  }

  useEffect(() => {
    if (durum === 'yukleniyor' && sahne) setDurum('sonuc')
  }, [durum, sahne])

  useEffect(() => {
    if (durum !== 'yukleniyor') return
    const id = setInterval(() => setSure((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [durum])

  const profilSayfasi = profilAcik && (
    <ProfilSayfasi
      profil={profil}
      ilk={ilkProfil}
      onKaydet={profilKaydet}
      onKapat={() => { setProfilAcik(false); if (ilkProfil) { setIlkProfil(false); setDurum('yukleniyor') } }}
    />
  )

  if (durum === 'sonuc' && sahne) {
    const ortak = { hava, havaHata, profil, analiz }
    return (
      <div className="ap">
        <UyduView
          key={sahne.anahtar}
          disVeri={sahne}
          temel={sahne.temel}
          ust={ad ? `Merhaba ${ad}` : 'Çiftçi paneli'}
          geri={{ onClick: () => setDurum('harita'), yazi: '← Başka tarla' }}
          ekSekmeler={[
            { id: 'ozet', ad: 'Özet', icerik: <OzetPaneli {...ortak} ad={ad} sureler={sahne.sureler} onProfil={() => setProfilAcik(true)} onGecmis={() => setGecmisAcik(true)} /> },
            { id: 'riskler', ad: 'Riskler', icerik: <RiskPaneli {...ortak} /> },
          ]}
        />
        {profilSayfasi}
        {gecmisAcik && <GecmisDon merkez={sahne.tarla.merkez} profil={profil} analiz={analiz} onKapat={() => setGecmisAcik(false)} />}
      </div>
    )
  }

  return (
    <div className="ciftci ap">
      <Harita gorunum={gorunum} haritaRef={haritaRef} secim={secim} setSecim={setSecim} mod={mod} boyut={boyut} />
      <a className="geri" href="#giris">← Çıkış</a>

      <div className="ciftci-panel">
        <span className="ap-ust">{ad ? `Merhaba ${ad}` : 'Çiftçi paneli'}</span>
        <h2>Tarlanı seç</h2>

        <form className="ap-ara" onSubmit={aramaYap}>
          <input value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Köy, ilçe ya da il ara" enterKeyHint="search" />
          <button type="submit">Ara</button>
        </form>
        <button className="ap-ikinci-dugme" onClick={konumum}>◎ Konumuma git</button>
        {bilgi && <p className="ap-bilgi">{bilgi}</p>}

        <div className="ap-segment">
          <button className={mod === 'kare' ? 'on' : ''} onClick={() => { setMod('kare'); setSecim(null) }}>Dokun, seç</button>
          <button className={mod === 'cizim' ? 'on' : ''} onClick={() => { setMod('cizim'); setSecim(null) }}>Sınırını çiz</button>
        </div>

        {mod === 'kare' ? (
          <>
            <p className="ap-ikincil">Haritada tarlanın ortasına dokun.</p>
            <div className="ap-segment kucuk">
              {BOYUTLAR.map((b) => (
                <button key={b.m} className={boyut === b.m ? 'on' : ''} onClick={() => setBoyut(b.m)}>{b.ad} · {b.m} m</button>
              ))}
            </div>
          </>
        ) : (
          <p className="ap-ikincil">
            Tarlanın köşelerine sırayla dokun ({secim?.noktalar.length || 0} köşe).
            {secim?.noktalar.length > 0 && <button className="ap-metin" onClick={() => setSecim(null)}>Temizle</button>}
          </p>
        )}

        <button className="ap-dugme" disabled={!hazir} onClick={analizEt}>
          {hazir ? 'Tarlamı analiz et' : 'Önce tarlanı seç'}
        </button>
        <button className="ap-profil kucuk" onClick={() => setProfilAcik(true)}>
          <span>{URUNLER[profil.urun].ad} · {URUNLER[profil.urun].donemler[profil.donem].ad}</span>
          <b>Profil ›</b>
        </button>
      </div>

      {durum === 'yukleniyor' && (
        <div className="ap-perde ortala">
          <div className="ap-yukleme">
            {hata ? (
              <>
                <h3>Bir sorun oldu</h3>
                <p className="ap-hata">{hata}</p>
                <div className="ap-yan">
                  <button className="ap-dugme" onClick={() => { setSure(0); veriCek() }}>Tekrar dene</button>
                  <button className="ap-metin" onClick={() => setDurum('harita')}>Geri dön</button>
                </div>
              </>
            ) : (
              <>
                <div className="ap-donen" />
                <h3>Tarlan uydudan inceleniyor</h3>
                <p className="ap-ikincil">{MESAJLAR[Math.min(MESAJLAR.length - 1, Math.floor(sure / 3))]}</p>
                <p className="ap-kaynak">{sure} sn · ilk seferde 10–40 saniye sürebilir</p>
              </>
            )}
          </div>
        </div>
      )}
      {profilSayfasi}
    </div>
  )
}
