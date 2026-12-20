import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import UyduView from './UyduView.jsx'
import { havaGetir, riskleriHesapla, tarlaNotlari, HAVA_KAYNAK, SEVIYE_ADI, GUVEN_ADI } from './risk.js'
import { URUNLER, SULAMA, EKIPMAN, onerilenDonem, varsayilanProfil, profilOku, profilYaz } from './urunler.js'
import { tarlaAnalizi } from './tarlaAnalizi.js'
import ProfilPaneli, { basHarfler } from './ProfilPaneli.jsx'
import {
  hesapOku, hesapYaz, varsayilanHesap, oturumAc, oturumKapat, aktifTarla, aktifTarlaYaz, tarlalariOku,
  alanHesapla, gecmiseEkle,
} from './hesap.js'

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

// ---------- Özet ----------
const sayi = (v) => (Math.round(v * 10) / 10).toLocaleString('tr-TR')
const RISK_SIMGE = { don: '❄', hastalik: '🍂', yagmur: '☂', sulama: '💧' }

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

// Ajan ne kadar emin, ve neden
function Guven({ guven }) {
  if (!guven) return null
  return (
    <div className={`ap-guven ${guven.seviye}`}>
      <span className="ap-guven-cubuk"><i /><i /><i /></span>
      <p><b>Ne kadar eminim: {GUVEN_ADI[guven.seviye]}.</b> {guven.neden}</p>
    </div>
  )
}

// Don hesabı adım adım: hava sıcaklığından bitki seviyesine, oradan eşiğe
function DonHesabi({ risk }) {
  if (!risk.hesap || risk.esik?.t10 == null) return null
  const { t10, t90 } = risk.esik
  const etkin = risk.hesap.at(-1).deger
  return (
    <div className="ap-hesap">
      <span className="ap-alt-baslik">Hesap nasıl yapıldı?</span>
      {risk.hesap.map((h) => (
        <div key={h.ad} className={`ap-hesap-satir${h.toplam ? ' toplam' : ''}`}>
          <span>{h.ad}</span>
          <b>{sayi(h.deger)} °C</b>
        </div>
      ))}
      <div className="ap-hesap-satir esik">
        <span>Zarar eşiği (dönemine göre)</span>
        <b>{sayi(t10)} °C</b>
      </div>
      <p className="ap-hesap-sonuc">
        {etkin <= (t90 ?? t10 - 3)
          ? <>Bitki seviyesi ağır zarar eşiğinin ({sayi(t90 ?? t10 - 3)} °C) altında.</>
          : etkin <= t10
            ? <>Bitki seviyesi eşiğin {sayi(t10 - etkin)} °C altında: zarar başlar.</>
            : <>Bitki seviyesi eşiğin {sayi(etkin - t10)} °C üstünde.</>}
      </p>
    </div>
  )
}

// İşine yaradı mı? Uyarıların isabetini ölçmek için (şimdilik bu tarayıcıda saklanır)
function GeriBildirim({ risk }) {
  const anahtar = `oy:${risk.id}:${new Date().toISOString().slice(0, 10)}`
  const [oy, setOy] = useState(() => localStorage.getItem(anahtar))
  const ver = (o) => {
    localStorage.setItem(anahtar, o)
    try {
      const liste = JSON.parse(localStorage.getItem('geriBildirimler') || '[]')
      liste.push({ t: new Date().toISOString(), risk: risk.id, seviye: risk.seviye, oy: o })
      localStorage.setItem('geriBildirimler', JSON.stringify(liste.slice(-200)))
    } catch {}
    setOy(o)
  }
  if (oy) return <p className="ap-oy-tamam">Teşekkürler, cevabını kaydettik. Uyarıları buna göre iyileştireceğiz.</p>
  return (
    <div className="ap-oy">
      <span>Bu bilgi işine yaradı mı?</span>
      <button onClick={() => ver('evet')}>👍 Evet</button>
      <button onClick={() => ver('hayir')}>👎 Hayır</button>
    </div>
  )
}

// Bir riskin tam açıklaması: durum, ne yapmalı, neden, hesap, güven, kaynak
function RiskAciklama({ risk, oyla = true }) {
  return (
    <>
      {risk.oneri && (
        <div className="ap-oneri-kutu">
          <span className="ap-alt-baslik">Ne yapmalı?</span>
          <p>{risk.oneri}</p>
        </div>
      )}
      <span className="ap-alt-baslik">Neden böyle diyorum?</span>
      <ul className="ap-nedenler">{risk.nedenler.map((n) => <li key={n}>{n}</li>)}</ul>
      {risk.id === 'don' && <DonHesabi risk={risk} />}
      <Guven guven={risk.guven} />
      {risk.kaynak && <p className="ap-kaynak">Kaynak: {risk.kaynak}</p>}
      {oyla && <GeriBildirim risk={risk} />}
    </>
  )
}

function OzetPaneli({ hava, havaHata, profil, analiz, ad, sesli, onProfil, onRisk }) {
  const [neden, setNeden] = useState(false)
  if (havaHata) return <p className="ap-hata">{havaHata}</p>
  if (!hava) return <p className="ap-ikincil">Canlı hava verisi alınıyor…</p>
  const { liste, oncelikli } = riskleriHesapla(hava, profil, analiz)
  const don = liste[0]
  const urun = URUNLER[profil.urun]
  const d = urun.donemler[profil.donem]
  const notlar = tarlaNotlari(analiz, profil)
  const s = hava.saatler[hava.simdi]
  const sesMetni = [
    ad ? `Merhaba ${ad}.` : 'Merhaba.',
    oncelikli.ozet, oncelikli.oneri,
    ...liste.filter((r) => r !== oncelikli).map((r) => `${r.ad}: ${r.ozet}`),
  ].filter(Boolean).join(' ')

  return (
    <div className="ap-ozet">
      <button className="ap-profil" onClick={onProfil}>
        <span>
          {urun.ad} · {d.ad}
          {d.t10 != null && <i className="ap-profil-esik">Don eşiği {sayi(d.t10)} °C</i>}
        </span>
        <b>Düzenle ›</b>
      </button>

      <div className={`ap-ajan ${oncelikli.seviye}`}>
        <div className="ap-ajan-ust">
          <span className="ap-etiket">Tarla Ajanı diyor ki</span>
          <span className="ap-rozet">{RISK_SIMGE[oncelikli.id]} {oncelikli.ad} · {oncelikli.seviyeAdi || SEVIYE_ADI[oncelikli.seviye]}</span>
        </div>
        <p className="ap-ajan-metin">{oncelikli.ozet}</p>
        {oncelikli.oneri && <p className="ap-ajan-oneri"><b>Ne yapmalı:</b> {oncelikli.oneri}</p>}
        <div className="ap-ajan-alt">
          {sesli && <Seslendir metin={sesMetni} />}
          <button className="ap-neden-dugme" onClick={() => setNeden(!neden)}>{neden ? 'Gizle' : 'Neden?'}</button>
        </div>
        {neden && <div className="ap-ajan-neden"><RiskAciklama risk={oncelikli} /></div>}
      </div>

      <h3 className="ap-baslik">Dört risk <span>dokun, ayrıntıyı gör</span></h3>
      <div className="ap-risk-izgara">
        {liste.map((r) => (
          <button key={r.id} className={`ap-risk-kart ${r.seviye}`} onClick={() => onRisk(r.id)}>
            <span className="ap-risk-kart-ust"><i>{RISK_SIMGE[r.id]}</i>{r.ad}</span>
            <b>{r.seviyeAdi || SEVIYE_ADI[r.seviye]}</b>
            <small>Güven: {GUVEN_ADI[r.guven?.seviye] || '–'}</small>
          </button>
        ))}
      </div>

      <h3 className="ap-baslik">Don takvimi <span>4 gün · bitki seviyesi</span></h3>
      <div className="ap-gunler">
        {don.gunler.map((g) => (
          <div key={g.tarih} className={`ap-gun ${g.seviye}`}>
            <span>{g.etiket}</span>
            <b>{Math.round(g.en.sicaklik)}°</b>
            <small>bitki {Math.round(g.etkin)}°</small>
            <i>{SEVIYE_ADI[g.seviye]}</i>
          </div>
        ))}
      </div>
      {d.t10 != null && (
        <p className="ap-esik-not">
          Büyük sayı en düşük hava sıcaklığı, küçük sayı bitkinin olduğu seviyede tahmini sıcaklık.
          {' '}{d.ad} döneminde zarar <b>{sayi(d.t10)} °C</b>{d.t90 != null && <>, ağır zarar <b>{sayi(d.t90)} °C</b></>} ve altında başlar.
        </p>
      )}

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
          <p className="ap-sozluk"><b>NDVI</b> uydudan ölçülen bitki yeşilliğidir: 0'a yakınsa çıplak toprak, 1'e yakınsa gür ve sağlıklı bitki.</p>
        </>
      )}
      <p className="ap-kaynak">{HAVA_KAYNAK}. Uydu: Copernicus Sentinel-2.</p>
    </div>
  )
}

function RiskPaneli({ hava, havaHata, profil, analiz, acik }) {
  if (havaHata) return <p className="ap-hata">{havaHata}</p>
  if (!hava) return <p className="ap-ikincil">Canlı hava verisi alınıyor…</p>
  const { liste, oncelikli } = riskleriHesapla(hava, profil, analiz)
  const ilkAcik = acik || oncelikli.id
  return (
    <div className="ap-riskler">
      <p className="ap-ikincil">Her riskte ne olduğunu, ne yapman gerektiğini ve bu sonuca hangi veriyle vardığımızı görürsün.</p>
      {liste.map((r) => (
        <details key={r.id} className={`ap-risk ${r.seviye}`} open={r.id === ilkAcik}>
          <summary>
            <b><i className="ap-simge">{RISK_SIMGE[r.id]}</i>{r.ad}</b>
            <span className="ap-rozet">{r.seviyeAdi || SEVIYE_ADI[r.seviye]}</span>
          </summary>
          <div className="ap-risk-ic">
            <p className="ap-risk-ozet">{r.ozet}</p>
            <RiskAciklama risk={r} />
          </div>
        </details>
      ))}
      <p className="ap-kaynak">{HAVA_KAYNAK}. Tahminler 2 m yükseklikteki hava içindir; bitki seviyesi düzeltmesi yaklaşıktır.</p>
    </div>
  )
}

// ---------- Ana bileşen ----------
export default function CiftciPanel() {
  const [hesap, setHesapS] = useState(() => hesapOku() || { ...varsayilanHesap(), ad: sessionStorage.getItem('ciftciAdi') || '' })
  const setHesap = (h) => { setHesapS(h); hesapYaz(h) }
  const ad = hesap.ad || ''
  const [tarla, setTarlaS] = useState(aktifTarla)
  const setTarla = (t) => { setTarlaS(t); aktifTarlaYaz(t) }
  const [ppAcik, setPpAcik] = useState(false)
  const [kayitNotu, setKayitNotu] = useState(false)
  const gorunum = useRef(TURKIYE)
  const haritaRef = useRef(null)
  const [durum, setDurum] = useState('harita') // harita | yukleniyor | sonuc
  const [profilAcik, setProfilAcik] = useState(false)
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
  const [riskAcik, setRiskAcik] = useState(null)
  const [sekmeIstek, setSekmeIstek] = useState(null)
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
  const veriCek = async (sec = secim) => {
    const no = ++istek.current
    setHata(null); setHava(null); setHavaHata(null); setSahne(null); setAnaliz(null)
    const [lat, lon] = sec.tur === 'kare' ? sec.merkez : merkezi(sec.noktalar)
    havaGetir(lat, lon).then((h) => no === istek.current && setHava(h)).catch((e) => no === istek.current && setHavaHata(e.message))
    try {
      const sinir = sec.noktalar.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`).join(';')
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

  // Örnek tarla: uydu sunucusu yokken (şifre/ağ) de panel denenebilsin. Burdur ovasındaki hazır veri kullanılır.
  const ornekGoster = async () => {
    const no = ++istek.current
    setHata(null); setHava(null); setHavaHata(null); setAnaliz(null)
    try {
      const v = await (await fetch('/uydu/sahne.json')).json()
      const nokta = v.tarla.sinir.coordinates[0].slice(0, -1)
      const merkez = [nokta.reduce((a, p) => a + p[0], 0) / nokta.length, nokta.reduce((a, p) => a + p[1], 0) / nokta.length]
      const j = { ...v, tarla: { ...v.tarla, merkez }, anahtar: 'ornek-burdur', temel: '/uydu/', ornek: true }
      if (no !== istek.current) return
      havaGetir(merkez[1], merkez[0]).then((h) => no === istek.current && setHava(h)).catch((e) => no === istek.current && setHavaHata(e.message))
      setSahne(j)
      tarlaAnalizi(j, j.temel).then((a) => no === istek.current && setAnaliz(a)).catch(() => {})
      if (!tarla?.ornek) tarlaKaydet({ ornek: true, ad: 'Örnek tarla', tur: 'cizim', noktalar: nokta, merkez: [merkez[1], merkez[0]] })
      setDurum('sonuc')
    } catch {
      setHata('Örnek tarla yüklenemedi.')
    }
  }

  const analizEt = () => {
    if (!hazir) return
    setSure(0)
    veriCek()
    setIlkProfil(true)
    setProfilAcik(true)
  }

  // Seçilen tarlayı kaydet: bir dahaki girişte çiftçi doğrudan kendi ekranına gelir
  function tarlaKaydet(t) {
    const eski = tarlalariOku().length ? aktifTarla() : null
    const yeni = { ...t, alanM2: Math.round(alanHesapla(t.noktalar)), eklenme: new Date().toISOString() }
    // Aynı tarlaysa elle girilen parsel bilgileri korunur
    const ayni = eski && JSON.stringify(eski.noktalar) === JSON.stringify(t.noktalar)
    setTarla(ayni ? { ...eski, ...yeni, ad: eski.ad || yeni.ad } : yeni)
    if (!hesapOku()) hesapYaz(hesap)
    setKayitNotu(true)
  }

  const secimiKaydet = () => {
    const merkez = secim.tur === 'kare' ? secim.merkez : merkezi(secim.noktalar)
    tarlaKaydet({ ad: 'Tarlam', tur: secim.tur, noktalar: secim.noktalar, merkez })
  }

  const profilKaydet = (p) => {
    setProfil(p)
    profilYaz(p)
    setProfilAcik(false)
    if (ilkProfil) { setIlkProfil(false); secimiKaydet(); setDurum('yukleniyor') }
  }

  // Kayıtlı tarla varsa harita ekranını atla, doğrudan çiftçinin kendi ekranını aç
  useEffect(() => {
    oturumAc()
    if (!tarla) return
    if (tarla.ornek) { ornekGoster(); return }
    const s = { tur: 'cizim', noktalar: tarla.noktalar }
    setSecim(s)
    if (tarla.merkez) gorunum.current = { merkez: tarla.merkez, zum: 16 }
    setSure(0)
    veriCek(s)
    setDurum('yukleniyor')
  }, [])

  // Her gün her riskin durumunu uyarı geçmişine yaz
  useEffect(() => {
    if (durum !== 'sonuc' || !hava) return
    try { gecmiseEkle(riskleriHesapla(hava, profil, analiz).liste) } catch {}
  }, [durum, hava, profil, analiz])

  useEffect(() => {
    if (!kayitNotu) return
    const id = setTimeout(() => setKayitNotu(false), 5000)
    return () => clearTimeout(id)
  }, [kayitNotu])

  const sonSulama = (t) => {
    if (profil.sonSulama && profil.sonSulama >= t) return
    const p = { ...profil, sonSulama: t }
    setProfil(p)
    profilYaz(p)
  }

  const cikis = () => { oturumKapat(); window.location.hash = '#giris' }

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
      onKapat={() => { setProfilAcik(false); if (ilkProfil) { setIlkProfil(false); secimiKaydet(); setDurum('yukleniyor') } }}
    />
  )

  if (durum === 'sonuc' && sahne) {
    const ortak = { hava, havaHata, profil, analiz }
    return (
      <div className={`ap${hesap.yaziBuyuk ? ' buyuk-yazi' : ''}`}>
        <button className="pp-ac" onClick={() => setPpAcik(true)} aria-label="Profil">
          <span className="pp-avatar mini">{basHarfler(hesap)}</span>
          <span className="pp-ac-yazi">Profil</span>
        </button>
        {kayitNotu && <div className="ap-toast">✓ Tarlan kaydedildi. Bir dahaki girişte doğrudan buraya geleceksin.</div>}
        <UyduView
          key={sahne.anahtar}
          disVeri={sahne}
          temel={sahne.temel}
          ust={sahne.ornek ? `${ad ? `Merhaba ${ad} · ` : ''}Örnek tarla` : ad ? `Merhaba ${ad}` : 'Çiftçi paneli'}
          geri={null}
          sekmeIstek={sekmeIstek}
          ekSekmeler={[
            {
              id: 'ozet', ad: 'Özet',
              icerik: <OzetPaneli {...ortak} ad={ad} sesli={hesap.sesli !== false} onProfil={() => setProfilAcik(true)} onRisk={(id) => { setRiskAcik(id); setSekmeIstek({ id: 'riskler', n: Date.now() }) }} />,
            },
            { id: 'riskler', ad: 'Riskler', icerik: <RiskPaneli key={riskAcik} {...ortak} acik={riskAcik} /> },
          ]}
        />
        {profilSayfasi}
        {ppAcik && (
          <ProfilPaneli
            hesap={hesap}
            setHesap={setHesap}
            tarla={tarla}
            setTarla={setTarla}
            profil={profil}
            onProfil={() => setProfilAcik(true)}
            onTarlaDegistir={() => { setPpAcik(false); setSecim(null); setDurum('harita') }}
            onSonSulama={sonSulama}
            onCikis={cikis}
            onKapat={() => setPpAcik(false)}
          />
        )}
      </div>
    )
  }

  return (
    <div className="ciftci ap">
      <Harita gorunum={gorunum} haritaRef={haritaRef} secim={secim} setSecim={setSecim} mod={mod} boyut={boyut} />
      {sahne
        ? <button className="geri" onClick={() => setDurum('sonuc')}>‹ Tarlama dön</button>
        : <a className="geri" href="#giris" onClick={() => oturumKapat()}>← Çıkış</a>}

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
        <button className="ap-ornek" onClick={ornekGoster}>Örnek tarlayı göster <span>Burdur ovası · hazır uydu verisi</span></button>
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
                  <button className="ap-dugme" onClick={() => { setSure(0); veriCek(secim) }}>Tekrar dene</button>
                  <button className="ap-metin" onClick={() => setDurum('harita')}>Geri dön</button>
                  <button className="ap-metin" onClick={ornekGoster}>Örnek tarlayla dene</button>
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
