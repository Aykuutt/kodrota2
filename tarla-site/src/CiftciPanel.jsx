import { useEffect, useRef, useState } from 'react'
import VerimoLogo from './VerimoLogo.jsx'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import UyduView from './UyduView.jsx'
import { havaGetir, havaGetirTarih, riskleriHesapla, donHesapla, bugunNeYapayim, tarlaNotlari, buyuk, HAVA_KAYNAK, SEVIYE_ADI, GUVEN_ADI } from './risk.js'
import { URUNLER, URUN_TURU, SULAMA, EKIPMAN, urunBilgisi, turTahmin, digerDonem, listedekiUrun, onerilenDonem, varsayilanProfil, profilOku, profilYaz, ekranDurumu, DONEM_SURE } from './urunler.js'
import { iller, ilceler, mahalleler, yerBul } from './yerler.js'
import { karoListesi, karoCizgileri, tarlaBul, TARLA_KAYNAK } from './tarlalar.js'
import { tarlaAnalizi } from './tarlaAnalizi.js'
import ProfilPaneli, { basHarfler } from './ProfilPaneli.jsx'
import {
  hesapOku, hesapYaz, varsayilanHesap, oturumAc, oturumKapat, aktifTarla, aktifTarlaYaz, tarlalariOku,
  alanHesapla, gecmiseEkle, tarlaEkle, aktifTarlaSec, aktifIndex, donum, tarlaSil, tarlayiGuncelle, adresBul,
} from './hesap.js'
import { kodla } from './telegramKodu.js'
import { esitle, kurumaBagli, telegramAnahtari } from './bulut.js'
import QRCode from 'qrcode'

// Telegram botunun kullanıcı adı (BotFather'da verilen). Değiştirmek için tarla-site/.env: VITE_TELEGRAM_BOT=...
const TELEGRAM_BOT = import.meta.env.VITE_TELEGRAM_BOT || 'TarlaAjaniBot'

// ---------- Telegram'a bağla ----------
// Kuruma bağlı çiftçide linkin sonuna _k<anahtar> eklenir: bot bunu görüp Telegram'ı kurum kaydına bağlar.
// Anahtar tek kullanımlık ve süreli olduğu için o çiftçide link ve QR kod düğmeye basınca hazırlanır.
function TelegramBagla({ merkez, profil }) {
  const kurumlu = kurumaBagli()
  const [anahtar, setAnahtar] = useState(null)
  const [calisiyor, setCalisiyor] = useState(false)
  const [hata, setHata] = useState('')
  const [qr, setQr] = useState(null)
  const adres = `https://t.me/${TELEGRAM_BOT}?start=${kodla({ lat: merkez[1], lon: merkez[0] }, profil)}`
  const link = kurumlu ? anahtar && `${adres}_k${anahtar}` : adres
  useEffect(() => {
    let iptal = false
    if (link) QRCode.toDataURL(link, { margin: 1, width: 280 }).then((x) => !iptal && setQr(x)).catch(() => {})
    else setQr(null)
    return () => { iptal = true }
  }, [link])

  const hazirla = async (ac) => {
    // Sekme tıklama anında açılır: cevap geldikten sonra açılsaydı tarayıcı engellerdi
    const sekme = ac ? window.open('', '_blank') : null
    if (sekme) { sekme.opener = null; sekme.document.body.textContent = 'Telegram açılıyor…' }
    setCalisiyor(true); setHata('')
    try {
      const k = await telegramAnahtari()
      setAnahtar(k)
      if (ac) (sekme || window).location.href = `${adres}_k${k}`
    } catch (e) {
      sekme?.close()
      setHata(e.message)
    } finally {
      setCalisiyor(false)
    }
  }

  return (
    <div className="ap-telegram">
      <div>
        <b>Verimo ile sesli konuş</b>
        <p>Tarlanı ve profilini Telegram botuna bağla. Sonra sesli mesajla "Bu gece don var mı?" diye sor.</p>
        {kurumlu
          ? <button className="ap-dugme" disabled={calisiyor} onClick={() => hazirla(true)}>{calisiyor ? 'Hazırlanıyor…' : "Telegram'a bağla"}</button>
          : <a className="ap-dugme" href={adres} target="_blank" rel="noreferrer">Telegram'a bağla</a>}
        {hata ? <p className="ap-hata">{hata}</p> : kurumlu && anahtar && <p>Bağlantı 15 dakika geçerli ve bir kez kullanılır. Olmazsa düğmeye yeniden bas.</p>}
      </div>
      {qr
        ? <img src={qr} alt="Telegram bağlantısı için QR kod" />
        : kurumlu && <button className="ap-qr" disabled={calisiyor} onClick={() => hazirla(false)}>QR kodu göster</button>}
    </div>
  )
}

// Çiftçi paneli: 1) haritadan tarlayı seç  2) tarla profili (ürün, dönem, sulama, ekipman)
// 3) uydu + hava verisi canlı çekilir  4) özet, 4 günlük don takvimi, riskler ve 3D tarla
const TARLA_ZUMU = 15 // tarla sınırları bu yakınlıktan sonra görünür ve seçilir
const TURKIYE = { merkez: [39.2, 34.5], zum: 6 }
const MESAJLAR = [
  'Uydunun tarlanın üzerinden geçtiği günler taranıyor…',
  'Bulutlu günler ayıklanıyor…',
  'Sentinel-2 görüntüleri indiriliyor…',
  'Bitki sağlığı (NDVI) hesaplanıyor…',
  'Arazi yükseklik verisi alınıyor…',
  '3D tarla hazırlanıyor…',
]

const merkezi = (noktalar) => [
  noktalar.reduce((s, p) => s + p[1], 0) / noktalar.length,
  noktalar.reduce((s, p) => s + p[0], 0) / noktalar.length,
]
const kucuk = (s) => s.toLocaleLowerCase('tr-TR')

// ---------- Harita ----------
function Harita({ gorunum, haritaRef, secim, onTikla, sinirlar, onSinirHata }) {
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

  const tiklaRef = useRef(onTikla)
  tiklaRef.current = onTikla
  useEffect(() => {
    const harita = haritaRef.current
    harita.on('click', (e) => tiklaRef.current(e.latlng.lat, e.latlng.lng, harita.getZoom()))
  }, [])

  // Görünen yerdeki tarla sınırlarını çiz
  useEffect(() => {
    if (!sinirlar) return
    const harita = haritaRef.current
    const katman = L.layerGroup().addTo(harita)
    const cizer = L.canvas({ padding: 0.3 })
    const cizili = new Map()
    let bitti = false
    const yenile = () => {
      const b = harita.getBounds()
      const gerekli = harita.getZoom() < TARLA_ZUMU ? [] : karoListesi({ kuzey: b.getNorth(), guney: b.getSouth(), dogu: b.getEast(), bati: b.getWest() })
      const adlar = new Set(gerekli.map((k) => k.join('/')))
      for (const [ad, c] of cizili) if (!adlar.has(ad)) { if (c) katman.removeLayer(c); cizili.delete(ad) }
      for (const [x, y] of gerekli) {
        const ad = `${x}/${y}`
        if (cizili.has(ad)) continue
        cizili.set(ad, null)
        karoCizgileri(x, y).then((parcalar) => {
          if (bitti || !cizili.has(ad) || cizili.get(ad)) return
          const c = L.polyline(parcalar, { renderer: cizer, interactive: false, color: '#fff', weight: 1.2, opacity: 0.75 })
          cizili.set(ad, c)
          katman.addLayer(c)
        }).catch(() => { cizili.delete(ad); if (!bitti) onSinirHata() })
      }
    }
    harita.on('moveend', yenile)
    harita.attributionControl.addAttribution(TARLA_KAYNAK)
    yenile()
    return () => {
      bitti = true
      harita.off('moveend', yenile)
      harita.attributionControl?.removeAttribution(TARLA_KAYNAK)
      katman.remove()
    }
  }, [sinirlar])

  useEffect(() => {
    const katman = katmanRef.current
    katman.clearLayers()
    if (!secim?.noktalar.length) return
    const ll = (secim.cizgi || secim.noktalar).map(([lon, lat]) => [lat, lon])
    const stil = { color: '#34c759', weight: 3, fillColor: '#34c759', fillOpacity: 0.2 }
    if (ll.length >= 3) L.polygon(ll, stil).addTo(katman)
    else if (ll.length === 2) L.polyline(ll, stil).addTo(katman)
    if (secim.tur === 'cizim') ll.forEach((p) => L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: '#34c759', fillOpacity: 1 }).addTo(katman))
  }, [secim])

  return <div ref={kutuRef} className="ciftci-harita" />
}

// ---------- Köy / mahalle seçimi ----------
function YerSecici({ onSec, setBilgi }) {
  const [liste, setListe] = useState({ il: [], ilce: [], mahalle: [] })
  const [s, setS] = useState({ il: '', ilce: '', mahalle: '' })
  const istek = useRef(0)

  const doldur = (alan, is) => {
    const no = ++istek.current
    is.then((l) => no === istek.current && setListe((x) => ({ ...x, [alan]: l })))
      .catch((e) => no === istek.current && setBilgi(e.message))
  }
  useEffect(() => {
    doldur('il', iller())
    return () => { istek.current = -1 }
  }, [])

  const ilSec = (il) => {
    setS({ il, ilce: '', mahalle: '' })
    setListe((x) => ({ ...x, ilce: [], mahalle: [] }))
    if (il) doldur('ilce', ilceler(il))
  }
  const ilceSec = (ilce) => {
    setS((x) => ({ ...x, ilce, mahalle: '' }))
    setListe((x) => ({ ...x, mahalle: [] }))
    if (ilce) doldur('mahalle', mahalleler(ilce))
  }
  const mahalleSec = (mahalle) => {
    setS((x) => ({ ...x, mahalle }))
    if (!mahalle) return
    const bul = (l, id) => l.find((o) => String(o.id) === id)
    const m = bul(liste.mahalle, mahalle)
    onSec({ il: bul(liste.il, s.il).ad, ilce: bul(liste.ilce, s.ilce).ad, mahalle: m.yalin || m.ad })
  }
  const secenekler = (l) => l.map((o) => <option key={o.id} value={o.id}>{o.ad}</option>)

  return (
    <div className="ap-yer">
      <select aria-label="İl" value={s.il} onChange={(e) => ilSec(e.target.value)}>
        <option value="">İl</option>{secenekler(liste.il)}
      </select>
      <select aria-label="İlçe" value={s.ilce} disabled={!liste.ilce.length} onChange={(e) => ilceSec(e.target.value)}>
        <option value="">İlçe</option>{secenekler(liste.ilce)}
      </select>
      <select className="genis" aria-label="Mahalle ya da köy" value={s.mahalle} disabled={!liste.mahalle.length} onChange={(e) => mahalleSec(e.target.value)}>
        <option value="">Mahalle / köy</option>{secenekler(liste.mahalle)}
      </select>
    </div>
  )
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
  const diger = p.urun === 'diger'
  const urun = urunBilgisi(p)
  const oneri = diger ? null : onerilenDonem(p.urun)
  // Türü çiftçi seçmediyse yazdığı addan tahmin et
  const [turElle, setTurElle] = useState(diger && p.urunTur !== turTahmin(p.urunAdi))
  const turSec = (q, urunTur) => (urunTur === q.urunTur ? q : { ...q, urunTur, donem: digerDonem(urunTur), esik: null })
  // Dönem kararının tarihi de saklanır: mevsim değişince eski dönemle hesap yapılmasın (urunler.js donemCoz)
  const simdi = () => new Date().toISOString()
  const takvimle = (urunId) => ({ ...p, urun: urunId, donem: onerilenDonem(urunId), donemElle: false, donemTarih: simdi(), donemEski: undefined })
  const gecerli = ekranDurumu(p).profil
  const kaydet = () => {
    if (!diger) return onKaydet(gecerli)
    const bilinen = listedekiUrun(p.urunAdi)
    if (bilinen) return onKaydet(takvimle(bilinen))
    // Elle yazılan üründe takvim yok: formu kaydetmek, görünen dönemi ve eşiği bugün için onaylamaktır
    onKaydet({ ...p, urunAdi: p.urunAdi.trim(), donemElle: true, donemTarih: simdi(), donemEski: undefined })
  }
  const donemler = Object.fromEntries(Object.entries(urun.donemler).map(([id, d]) => [id, d.ad]))
  const d = urun.donemler[p.donem]

  return (
    <div className="ap-perde" onClick={onKapat}>
      <form className="ap-sayfa" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); kaydet() }}>
        <div className="ap-tutamac" />
        <h2>Tarla profili</h2>
        <p className="ap-ikincil">{ilk ? 'Uydu verisi bu sırada hazırlanıyor. ' : ''}Tavsiyeler ürününe, dönemine ve ekipmanına göre değişir.</p>

        <h3>Ne yetiştiriyorsun?</h3>
        <Secenekler
          secenekler={{ ...Object.fromEntries(Object.entries(URUNLER).map(([id, u]) => [id, u.ad])), diger: '+ Başka ürün yaz' }}
          deger={p.urun}
          onSec={(id) => {
            if (id === p.urun) return
            if (id !== 'diger') return setP(takvimle(id))
            const urunTur = p.urunTur || 'tarla'
            setP({ ...p, urun: id, urunAdi: p.urunAdi || '', urunTur, donem: digerDonem(urunTur), esik: null })
          }}
        />
        {diger && (
          <>
            <label className="ap-alan">
              <span>Ürününün adı</span>
              <input type="text" required pattern=".*\S.*" maxLength={30} autoFocus={!p.urunAdi} placeholder="Örneğin domates, buğday, ceviz" value={p.urunAdi}
                onChange={(e) => {
                  const q = { ...p, urunAdi: e.target.value, esik: null } // eski ürünün derecesi yenisine geçmesin
                  setP(turElle ? q : turSec(q, turTahmin(e.target.value)))
                }} />
            </label>
            <div className="ap-tur">
              <Secenekler secenekler={URUN_TURU} deger={p.urunTur} onSec={(t) => { setTurElle(true); setP(turSec(p, t)) }} />
            </div>
          </>
        )}

        <h3>Şu an hangi dönemde?</h3>
        <Secenekler secenekler={donemler} deger={p.donem} oneri={oneri} onSec={(id) => setP({ ...p, donem: id, donemElle: id !== oneri, donemTarih: simdi(), ...(diger && id !== p.donem && { esik: null }) })} />
        {diger && p.donem !== 'bos' && (
          <label className="ap-alan">
            <span>Bu dönemde kaç derecede dondan zarar görür? <i>(biliyorsan)</i></span>
            <input type="number" step="0.1" min="-40" max="10" placeholder="Örneğin -2" value={p.esik ?? ''}
              onChange={(e) => setP({ ...p, esik: e.target.value === '' ? null : +e.target.value })} />
          </label>
        )}
        {diger ? (
          <p className="ap-not">
            {p.donem === 'bos' ? 'Bu dönemde tarlada dondan etkilenecek bitki yok.'
              : p.esik != null ? 'Don uyarısı senin yazdığın dereceye göre verilir.'
                : 'Bu ürünün don eşiğini bilmiyoruz. Boş bırakırsan sıcaklıkları gösteririz ama risk seviyesi vermeyiz.'}
          </p>
        ) : <p className="ap-not">
          {d.t10 != null
            ? <>Bu dönemde <b>{d.t10.toLocaleString('tr-TR')} °C</b> ve altında zarar başlar{d.t90 != null && <>, <b>{d.t90.toLocaleString('tr-TR')} °C</b> ve altında ağır zarar</>}. Önerilen dönem bugünün tarihine göre; tarlanda farklıysa değiştir.</>
            : 'Bu dönemde tarlada dondan etkilenecek bitki yok.'}
          {p.donemElle && (gecerli.donemElle
            ? ` Kendin seçtiğin dönem ${DONEM_SURE.elle} gün geçerlidir, sonra takvime göre yeniden bakarız.`
            : ` Takvime göre bu tarihte kış uykusu yok; don hesabında ${urun.donemler[oneri].ad.toLocaleLowerCase('tr-TR')} dönemini kullanırız.`)}
        </p>}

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
        {!diger && <p className="ap-kaynak">Kritik sıcaklıklar: {d.kaynak || urun.kaynak}. Yöntem MGM Zirai Don Uyarı Sistemi'ne dayanır; değerler yaklaşıktır.</p>}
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
          Verimo'ya bakılsaydı ne söyleyeceğini gösteriyoruz.
        </p>
        {hata && <p className="ap-hata">{hata}</p>}
        {!hava && !hata && <p className="ap-ikincil">Arşivden veri alınıyor…</p>}
        {don && (
          <>
            <div className="ap-profil statik"><span>{urun.ad} · {urun.donemler[o.donem].ad}</span><b>o tarihteki dönem</b></div>
            <div className={`ap-ajan ${don.seviye}`}>
              <span className="ap-etiket">10 Nisan 2025, 14:00 · Verimo derdi ki</span>
              <p>{don.ozet}</p>
              {don.oneri && <p className="ap-ajan-oneri"><b>Ne yapmalı:</b> {don.oneri}</p>}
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
                  const talimat = r.oneri || r.ozet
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
const sayi = (v) => (Math.round(v * 10) / 10).toLocaleString('tr-TR')
const RISK_SIMGE = { don: '❄', hastalik: '🍂', yagmur: '☂', sulama: '💧' }

// "Bugün ne yapayım?": kararların tamamı risk.js'ten gelir (bugunNeYapayim), burası sadece gösterir.
// hava yoksa bütün satırlar "Bilmiyorum" olur.
const KART_SIMGE = { ...RISK_SIMGE, ilac: '🧪', ekim: '🌱' }
function BugunKarti({ hava, profil, analiz }) {
  return (
    <section className="ap-bugun">
      <h3 className="ap-baslik">Bugün ne yapayım?</h3>
      <ul>
        {bugunNeYapayim(hava, profil, analiz).map((s) => (
          <li key={s.id} className={s.renk}>
            <i aria-hidden="true">{KART_SIMGE[s.id]}</i>
            <b>{s.ad}</b>
            <span className="ap-rozet">{s.karar}</span>
            <p>{s.zaman && <b>{buyuk(s.zaman)} · </b>}{s.neden}</p>
          </li>
        ))}
      </ul>
      <p className="ap-not">
        Don uyarısı olmaması don olmayacak demek değildir, özellikle ovada.
        İlaç gerekip gerekmediğine ve hangisi olduğuna ziraat mühendisin karar verir.
      </p>
    </section>
  )
}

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

// Ajan ne kadar emin, ve neden. Donda (guven.kisa) düzey ve çubuk yok, sadece cümle yazar.
function Guven({ guven }) {
  if (!guven) return null
  if (guven.kisa) return <div className="ap-guven"><p>{guven.neden}</p></div>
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

// Kayıtlı dönem mevsimin gerisinde kaldıysa sessizce hesap yapma, çiftçiye sor
function DonemUyarisi({ profil, onProfil, onDonem }) {
  const { sor, takvim } = ekranDurumu(profil)
  const u = urunBilgisi(profil)
  if (profil.donemEski) {
    return (
      <div className="ap-notkart ap-donem">
        <b>Dönem bilgin eskidi</b>
        <p>{u.ad} için eski don eşiğini kullanmıyoruz; şu an don riskini hesaplayamıyoruz ve uyarı gönderemiyoruz. Dönemi ve biliyorsan kaç derecede zarar gördüğünü güncelle.</p>
        <button className="ap-dugme" onClick={onProfil}>Dönemi güncelle</button>
      </div>
    )
  }
  if (!sor) return null
  return (
    <div className="ap-notkart ap-donem">
      <b>Hâlâ “{u.donemler[profil.donem].ad}” döneminde mi?</b>
      <p>Bu dönemi sen seçmiştin. Takvime göre bu tarihte “{u.donemler[takvim].ad}” olmalı; o dönem soğuğa daha dayanıklı. Sen söyleyene kadar daha hassas olanı kullanıyoruz.</p>
      <button className="ap-dugme" onClick={() => onDonem({ ...profil, donemTarih: new Date().toISOString() })}>Evet, hâlâ öyle</button>
      <button className="ap-metin" onClick={() => onDonem({ ...profil, donem: takvim, donemElle: false, donemTarih: new Date().toISOString() })}>Hayır, takvime dön</button>
    </div>
  )
}

function OzetPaneli({ hava, havaHata, profil, analiz, ad, sesli, onProfil, onDonem, onRisk, onGecmis, onHava, sureler, merkez }) {
  const [neden, setNeden] = useState(false)
  if (!hava && !havaHata) return <p className="ap-ikincil">Canlı hava verisi alınıyor…</p>
  const kart = <BugunKarti hava={hava} profil={profil} analiz={analiz} />
  if (havaHata) return <div className="ap-ozet">{kart}<p className="ap-hata">{havaHata} <button className="ap-metin" onClick={onHava}>Tekrar dene</button></p></div>
  const { liste, oncelikli } = riskleriHesapla(hava, profil, analiz)
  const don = liste[0]
  const urun = urunBilgisi(profil)
  const d = urun.donemler[profil.donem]
  const diger = profil.urun === 'diger'
  const notlar = tarlaNotlari(analiz, profil)
  const s = hava.saatler[hava.simdi]
  const sesMetni = [
    ad ? `Merhaba ${ad}.` : 'Merhaba.',
    oncelikli.ozet, oncelikli.oneri,
    ...liste.filter((r) => r !== oncelikli).map((r) => `${r.ad}: ${r.ozet}`),
  ].filter(Boolean).join(' ')

  return (
    <div className="ap-ozet">
      {kart}
      <button className="ap-profil" onClick={onProfil}>
        <span>
          {urun.ad} · {profil.donemEski ? 'dönem güncel değil' : d.ad}
          {d.t10 != null && <i className="ap-profil-esik">Don eşiği {sayi(d.t10)} °C</i>}
        </span>
        <b>Düzenle ›</b>
      </button>
      <DonemUyarisi profil={profil} onProfil={onProfil} onDonem={onDonem} />

      <div className={`ap-ajan ${oncelikli.seviye}`}>
        <div className="ap-ajan-ust">
          <span className="ap-etiket panel-marka"><VerimoLogo boyut={20} />Verimo diyor ki</span>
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
            <small>{r.guven?.kisa || `Güven: ${GUVEN_ADI[r.guven?.seviye] || '–'}`}</small>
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

      {/* Geçmiş don gecesi ve Telegram botu sadece listedeki ürünleri tanıyor */}
      {!diger && (
        <button className="ap-gecmis" onClick={onGecmis}>
          <span>Geçmiş bir don gecesini bu tarlada dene</span>
          <b>{GECMIS_OLAY.ad} ›</b>
        </button>
      )}
      {diger && <p className="ap-ikincil">Telegram botu şimdilik yalnızca listedeki ürünleri tanıyor; {urun.ad} için kullanılamıyor.</p>}

      {merkez && !diger && <TelegramBagla merkez={merkez} profil={profil} />}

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
      {sureler && (
        <p className="ap-kaynak">
          Uydu analizi {sureler.toplam.toLocaleString('tr-TR')} sn: NDVI serisi {sureler.ndviSerisi.toLocaleString('tr-TR')} sn ·
          görüntüler {sureler.goruntuler.toLocaleString('tr-TR')} sn · yükseklik {sureler.yukseklik.toLocaleString('tr-TR')} sn
        </p>
      )}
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

// ---------- Çekmece: telefonda aşağı çekilen panel, bilgisayarda küçültülen kart ----------
const mobilMi = () => window.matchMedia('(max-width: 700px)').matches
function Cekmece({ hal, setHal, ozet, children }) {
  const ref = useRef(null)
  const bas = useRef(null)
  const [boy, setBoy] = useState(null) // sürüklerken piksel boy
  const indir = (e) => {
    bas.current = { y: e.clientY, boy: ref.current.offsetHeight, oynadi: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const oynat = (e) => {
    const b = bas.current
    if (!b) return
    const dy = e.clientY - b.y
    if (Math.abs(dy) > 5) b.oynadi = true
    if (b.oynadi) setBoy(Math.max(96, Math.min(window.innerHeight - 64, b.boy - dy)))
  }
  const birak = () => {
    const b = bas.current
    bas.current = null
    if (!b) return
    if (!b.oynadi) { setHal(hal === 'kucuk' ? 'orta' : 'kucuk'); return } // dokununca aç/kapat
    const vh = window.innerHeight
    const son = boy ?? b.boy
    const hedef = [['kucuk', 150], ['orta', vh * 0.58], ['tam', vh - 64]]
      .reduce((en, h) => (Math.abs(h[1] - son) < Math.abs(en[1] - son) ? h : en))
    setBoy(null)
    setHal(hedef[0])
  }
  const kucuk = hal === 'kucuk' && boy == null
  return (
    <div ref={ref} className={`ciftci-panel cekmece ${hal}${boy != null ? ' suruklu' : ''}`}
      style={boy != null ? { height: boy, maxHeight: 'none' } : undefined}>
      <button className="cekmece-tutamac" aria-label={kucuk ? 'Paneli aç' : 'Haritayı büyüt'}
        onPointerDown={indir} onPointerMove={oynat} onPointerUp={birak} onPointerCancel={birak}>
        <span />
      </button>
      <button className="cekmece-kucult" onClick={() => setHal(kucuk ? 'orta' : 'kucuk')}>
        {kucuk ? 'Genişlet ▾' : 'Küçült ▴'}
      </button>
      {kucuk ? ozet : children}
    </div>
  )
}

// ---------- Ana bileşen ----------
export default function CiftciPanel() {
  const [hesap, setHesapS] = useState(() => hesapOku() || { ...varsayilanHesap(), ad: sessionStorage.getItem('ciftciAdi') || '' })
  const setHesap = (h) => { setHesapS(h); hesapYaz(h) }
  const ad = hesap.ad || ''
  const [tarla, setTarlaS] = useState(aktifTarla)
  const setTarla = (t) => { setTarlaS(t); aktifTarlaYaz(t); setTarlalar(tarlalariOku()) }
  // Tarlanın bir iki bilgisini değiştir (ad, adres, ürün...): kayıttaki son hale eklenir, gerisi korunur
  const tarlaDuzelt = (noktalar, ek) => { tarlayiGuncelle(noktalar, ek); setTarlaS(aktifTarla()); setTarlalar(tarlalariOku()) }
  const [tarlalar, setTarlalar] = useState(tarlalariOku) // "Tarlalarım" listesi
  const [ekleModu, setEkleModu] = useState(false) // true: seçilen tarla mevcutun üstüne yazılmaz, listeye eklenir
  const [silinecek, setSilinecek] = useState(null) // silme onayı bekleyen tarlanın sırası
  const [ppAcik, setPpAcik] = useState(false)
  const [kayitNotu, setKayitNotu] = useState(false)
  const [riskAcik, setRiskAcik] = useState(null)
  const [sekmeIstek, setSekmeIstek] = useState(null)
  const gorunum = useRef(TURKIYE)
  const haritaRef = useRef(null)
  const [durum, setDurum] = useState('harita') // harita | yukleniyor | sonuc
  const [profilAcik, setProfilAcik] = useState(false)
  const [gecmisAcik, setGecmisAcik] = useState(false)
  const [ilkProfil, setIlkProfil] = useState(false)
  const [profil, setProfil] = useState(() => profilOku() || varsayilanProfil())
  const [mod, setMod] = useState('dokun')
  const [cekmece, setCekmece] = useState('orta') // kucuk | orta | tam
  const tarlaIstek = useRef(0)
  const [secim, setSecim] = useState(null)
  const [bilgi, setBilgi] = useState('')
  const [sahne, setSahne] = useState(null)
  const [analiz, setAnaliz] = useState(null)
  const [hata, setHata] = useState(null)
  const [hava, setHava] = useState(null)
  const [havaHata, setHavaHata] = useState(null)
  const [sure, setSure] = useState(0)
  const istek = useRef(0)

  const hazir = secim?.noktalar.length >= 3 && !secim.uyari

  const git = (lat, lon, zum) => {
    gorunum.current = { merkez: [lat, lon], zum }
    haritaRef.current?.setView([lat, lon], zum)
  }

  const modSec = (m) => {
    tarlaIstek.current++ // yoldaki eski cevap yeni seçimin üstüne yazmasın
    setMod(m); setSecim(null); setBilgi('')
  }

  const haritaTikla = async (lat, lon, zum) => {
    if (mod === 'cizim') return setSecim((s) => ({ tur: 'cizim', noktalar: [...(s?.noktalar || []), [lon, lat]] }))
    const no = ++tarlaIstek.current
    setSecim(null)
    if (zum < TARLA_ZUMU) {
      setBilgi(zum + 4 < TARLA_ZUMU ? 'Biraz yaklaştım. Tarlana doğru dokunmaya devam et.' : 'Tarla sınırları görününce tarlana dokun.')
      return git(lat, lon, Math.min(zum + 4, TARLA_ZUMU + 1))
    }
    setBilgi('Tarlan bulunuyor…')
    try {
      const t = await tarlaBul(lat, lon)
      if (no !== tarlaIstek.current) return
      setSecim(t)
      setBilgi(t ? '' : 'Burada kayıtlı tarla sınırı yok. "Sınırını çiz" ile kendin çizebilirsin.')
      if (t) {
        // Seçilen tarlaya yaklaş: çiftçi doğru tarla mı, net görsün. Panel küçülür, "Analiz et" altta kalır.
        const mobil = mobilMi()
        if (mobil) setCekmece('kucuk')
        haritaRef.current?.fitBounds(t.noktalar.map(([x, y]) => [y, x]), {
          paddingTopLeft: mobil ? [24, 80] : [400, 60],
          paddingBottomRight: mobil ? [24, 200] : [60, 60],
          maxZoom: 18,
        })
      }
    } catch {
      if (no === tarlaIstek.current) setBilgi('Tarla sınırları alınamadı. Tekrar dokun ya da sınırını çiz.')
    }
  }

  const yereGit = async ({ il, ilce, mahalle }) => {
    const no = ++tarlaIstek.current
    setSecim(null); setBilgi('Haritada aranıyor…')
    const ad = (...p) => p.filter(Boolean).join(', ')
    const ilceAdi = ilce === 'Merkez' ? '' : ilce
    try {
      const koy = await yerBul(ad(mahalle, ilceAdi, il))
      const yer = koy || (await yerBul(ad(ilceAdi, il)))
      if (no !== tarlaIstek.current) return
      if (!yer) return setBilgi('Haritada bulunamadı. Haritadan kendin yaklaşabilirsin.')
      setBilgi(koy ? '' : 'Köy haritada bulunamadı, ilçeye geldik. Tarlana doğru yaklaş.')
      git(...yer, koy ? TARLA_ZUMU : 12)
      if (koy && mahalle && mobilMi()) setCekmece('kucuk') // köy bulundu: tarlalar görünsün diye panel küçülür
    } catch {
      if (no === tarlaIstek.current) setBilgi('Arama yapılamadı. Biraz sonra tekrar dene.')
    }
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

  const havaAni = useRef(0)
  const havaAl = (lat, lon) => {
    const no = istek.current
    havaAni.current = Date.now()
    havaGetir(lat, lon)
      .then((h) => { if (no === istek.current) { setHava(h); setHavaHata(null) } })
      .catch((e) => {
        if (no !== istek.current) return
        havaAni.current = 0
        setHava(null)
        setHavaHata(e instanceof TypeError ? 'Hava verisine ulaşılamadı. İnternet bağlantını kontrol et.' : e.message)
      })
  }
  const havaYenile = () => havaAl(sahne.tarla.merkez[1], sahne.tarla.merkez[0])
  // Telefonda sayfa arkada açık kalıp ertesi gün yeniden açılırsa "Bugün" dünü göstermesin: bir saatten eski hava yenilenir
  useEffect(() => {
    if (!sahne) return
    const bak = () => { if (!document.hidden && Date.now() - havaAni.current > 36e5) havaYenile() }
    document.addEventListener('visibilitychange', bak)
    window.addEventListener('online', bak)
    return () => { document.removeEventListener('visibilitychange', bak); window.removeEventListener('online', bak) }
  }, [sahne])

  // Veriyi hemen çekmeye başla; çiftçi profili doldururken uydu verisi hazırlanır.
  const veriCek = async (sec = secim) => {
    const no = ++istek.current
    setHata(null); setHava(null); setHavaHata(null); setSahne(null); setAnaliz(null)
    const [lat, lon] = merkezi(sec.noktalar)
    havaAl(lat, lon)
    try {
      const sinir = sec.noktalar.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`).join(';')
      const res = await fetch(`/api/tarla?sinir=${encodeURIComponent(sinir)}`)
      const j = await res.json().catch(() => ({ hata: 'Sunucudan yanıt alınamadı.' }))
      if (!res.ok || j.hata) throw new Error(j.hata || 'Uydu verisi alınamadı.')
      if (no !== istek.current) return
      setSahne(j)
      tarlaAnalizi(j, j.temel).then((a) => {
        if (no === istek.current) setAnaliz(a)
        // Uydu özeti tarlanın kaydına: kuruma bağlıysa kurum paneli NDVI değişimini ve arazi etkisini görür
        const seri = (j.seri?.length ? j.seri : j.tarihler || []).filter((x) => x.ortalama != null).map((x) => ({ tarih: x.tarih, ortalama: x.ortalama }))
        tarlayiGuncelle(sec.noktalar, { uydu: { guncellendi: new Date().toISOString(), arazi: a.arazi ?? null, ndvi: a.ndvi ?? null, egilim: a.egilim ?? null, seri: seri.slice(-24) } })
      }).catch(() => {})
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
      havaAl(merkez[1], merkez[0])
      setSahne(j)
      tarlaAnalizi(j, j.temel).then((a) => no === istek.current && setAnaliz(a)).catch(() => {})
      // Kayıtlı değilse kaydet. Durum (state) yerine kayıttan bak: tarlalar arasında geçerken state henüz eski tarlayı gösterir
      if (!aktifTarla()?.ornek) tarlaKaydet({ ornek: true, ad: 'Örnek tarla', tur: 'cizim', noktalar: nokta, merkez: [merkez[1], merkez[0]] })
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
    const yeni = { profil, ...t, alanM2: Math.round(alanHesapla(t.noktalar)), eklenme: new Date().toISOString() }
    // "Tarlamı değiştir" ile gelindiyse yeni tarla listeye eklenir; eskisi korunur
    const kayitli = tarlalariOku()
    const zatenVar = kayitli.findIndex((x) => JSON.stringify(x.noktalar) === JSON.stringify(t.noktalar))
    if (ekleModu && zatenVar < 0) {
      if (kayitli.length) yeni.ad = `Tarlam ${kayitli.length + 1}`
      tarlaEkle(yeni)
      setTarlaS(yeni)
      setTarlalar(tarlalariOku())
      setEkleModu(false)
      if (!hesapOku()) hesapYaz(hesap)
      setKayitNotu(true)
      return
    }
    if (ekleModu && zatenVar >= 0) { aktifTarlaSec(zatenVar); setEkleModu(false) }
    const eski = tarlalariOku().length ? aktifTarla() : null
    // Aynı tarlaysa elle girilen parsel bilgileri korunur
    const ayni = eski && JSON.stringify(eski.noktalar) === JSON.stringify(t.noktalar)
    setTarla(ayni ? { ...eski, ...yeni, ad: eski.ad || yeni.ad } : yeni)
    if (!hesapOku()) hesapYaz(hesap)
    setKayitNotu(true)
  }

  const secimiKaydet = (p = profil) => {
    const merkez = merkezi(secim.noktalar)
    tarlaKaydet({ ad: 'Tarlam', tur: secim.tur, noktalar: secim.noktalar, merkez, profil: p })
  }

  // Kayıtlı tarlalardan birine geç: o tarlanın kendi profili (ürün, dönem) de gelir
  const tarlayaGec = (i) => {
    const t = aktifTarlaSec(i)
    if (!t) return
    setTarlaS(t)
    setEkleModu(false)
    const p = ekranDurumu(t.profil).profil // başka tarlaya bakarken bu tarlanın dönemi eskimiş olabilir
    if (p) { setProfil(p); profilYaz(p) }
    if (t.ornek) { ornekGoster(); return }
    const s = { tur: 'cizim', noktalar: t.noktalar }
    setSecim(s)
    if (t.merkez) gorunum.current = { merkez: t.merkez, zum: 16 }
    setSure(0)
    veriCek(s)
    setDurum('yukleniyor')
  }

  // Tarlalarım'dan tarla sil. Açık olan silinirse ekran temizlenir; başka tarla varsa listeden seçilir.
  const tarlayiSil = (i) => {
    const aktifSilindi = i === aktifIndex()
    tarlaSil(i)
    const kalan = tarlalariOku()
    setTarlalar(kalan)
    setSilinecek(null)
    if (aktifSilindi) {
      istek.current++ // yoldaki eski analiz cevabı ekrana gelmesin
      setSahne(null); setHava(null); setAnaliz(null); setSecim(null)
      const yeni = kalan.length ? aktifTarla() : null
      setTarlaS(yeni)
      const p = ekranDurumu(yeni?.profil).profil
      if (p) { setProfil(p); profilYaz(p) } // silinen tarlanın ürünü kalana geçmesin
      setEkleModu(kalan.length > 0)
    } else {
      setTarlaS(aktifTarla())
    }
  }

  // Profil paneli -> "Tarlamı değiştir": haritaya dön, kayıtlı tarlalar listelensin, yeni seçilen eklensin
  const tarlamiDegistir = () => {
    setPpAcik(false)
    setSecim(null)
    setEkleModu(true)
    setTarlalar(tarlalariOku())
    setDurum('harita')
  }

  const profilKaydet = (p) => {
    setProfil(p)
    profilYaz(p)
    // Profil o tarlaya da yazılsın: tarlalar arasında geçince her birinin kendi ürünü gelir
    if (tarla && !ilkProfil) tarlaDuzelt(tarla.noktalar, { profil: p })
    setProfilAcik(false)
    if (ilkProfil) { setIlkProfil(false); secimiKaydet(p); setDurum('yukleniyor') }
  }

  // Kayıtlı tarla varsa harita ekranını atla, doğrudan çiftçinin kendi ekranını aç
  useEffect(() => {
    oturumAc()
    // Eski sürümde ürün değişikliği tarlanın kaydından silinebiliyordu: ekrandaki profili kayda geri yaz
    if (tarla && profilOku() && JSON.stringify(tarla.profil) !== JSON.stringify(profil)) tarlaDuzelt(tarla.noktalar, { profil })
    esitle() // kuruma bağlıysa son hali sunucuya gitsin
    if (!tarla) return
    if (tarla.ornek) { ornekGoster(); return }
    const s = { tur: 'cizim', noktalar: tarla.noktalar }
    setSecim(s)
    if (tarla.merkez) gorunum.current = { merkez: tarla.merkez, zum: 16 }
    setSure(0)
    veriCek(s)
    setDurum('yukleniyor')
  }, [])

  // İl, ilçe ve mahalle konumdan kendiliğinden dolsun (çiftçi Tarlam sayfasını hiç açmasa da kurum yerini görsün)
  const adressiz = tarla && !tarla.ornek && !tarla.il && !tarla.ilce && tarla.merkez ? tarla : null
  useEffect(() => {
    if (!adressiz) return
    adresBul(...adressiz.merkez).then((a) => { if (a.il || a.ilce) tarlaDuzelt(adressiz.noktalar, a) }).catch(() => {})
  }, [adressiz && JSON.stringify(adressiz.noktalar)])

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
    if (tarla) tarlaDuzelt(tarla.noktalar, { profil: p })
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

  // Telefonda haritayı kaydırmaya başlayınca panel kendiliğinden küçülür (harita uygulamaları gibi)
  useEffect(() => {
    const h = haritaRef.current
    if (!h || durum === 'sonuc') return
    const kucult = () => { if (mobilMi()) setCekmece('kucuk') }
    h.on('dragstart', kucult)
    return () => { h.off('dragstart', kucult) }
  }, [durum])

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
          urun={{ urun: profil.urun, donem: profil.donem, ad: profil.urunAdi, tur: urunBilgisi(profil).tur }}
          ust={sahne.ornek ? `${ad ? `Merhaba ${ad} · ` : ''}Örnek tarla` : ad ? `Merhaba ${ad}` : 'Çiftçi paneli'}
          geri={null}
          baslik={sahne.ornek ? null : tarla?.ad || (tarla?.mahalle ? `${tarla.mahalle} tarlası` : 'Tarlam')}
          sekmeIstek={sekmeIstek}
          ekSekmeler={[
            {
              id: 'ozet', ad: 'Özet',
              icerik: <OzetPaneli {...ortak} ad={ad} sesli={hesap.sesli !== false} sureler={sahne.sureler} merkez={sahne.tarla.merkez}
                onProfil={() => setProfilAcik(true)} onDonem={profilKaydet} onGecmis={() => setGecmisAcik(true)} onHava={havaYenile}
                onRisk={(id) => { setRiskAcik(id); setSekmeIstek({ id: 'riskler', n: Date.now() }) }} />,
            },
            { id: 'riskler', ad: 'Riskler', icerik: <RiskPaneli key={riskAcik} {...ortak} acik={riskAcik} /> },
          ]}
        />
        {profilSayfasi}
        {gecmisAcik && <GecmisDon merkez={sahne.tarla.merkez} profil={profil} analiz={analiz} onKapat={() => setGecmisAcik(false)} />}
        {ppAcik && (
          <ProfilPaneli
            hesap={hesap}
            setHesap={setHesap}
            tarla={tarla}
            onTarlaDuzelt={tarlaDuzelt}
            profil={profil}
            onProfil={() => setProfilAcik(true)}
            onTarlaDegistir={() => { setPpAcik(false); setSecim(null); setDurum('harita') }}
            onTarlalarim={tarlamiDegistir}
            onSonSulama={sonSulama}
            onCikis={cikis}
            onKapat={() => setPpAcik(false)}
          />
        )}
      </div>
    )
  }

  const secimDonum = secim && hazir ? (secim.m2 ?? alanHesapla(secim.noktalar)) / 1000 : null
  const cekmeceOzet = (
    <div className="cekmece-ozet">
      <button className="cekmece-ozet-yazi" onClick={() => setCekmece('orta')}>
        <b className="panel-marka"><VerimoLogo boyut={24} alt="Verimo" />{secimDonum != null ? `${secimDonum.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} dönüm seçildi` : ekleModu ? 'Yeni tarla ekle' : 'Tarlanı seç'}</b>
        <span>
          {bilgi ? bilgi
            : secimDonum != null ? 'Doğru tarla mı? Doğruysa analiz et.'
            : mod === 'dokun' ? 'Haritada yaklaş, tarlana dokun'
            : `Tarlanın köşelerine dokun (${secim?.noktalar.length || 0} köşe)`}
        </span>
      </button>
      <button className="ap-dugme" disabled={!hazir} onClick={analizEt}>
        {hazir ? 'Tarlamı analiz et' : 'Önce tarlanı seç'}
      </button>
    </div>
  )

  return (
    <div className="ciftci ap">
      <Harita gorunum={gorunum} haritaRef={haritaRef} secim={secim} onTikla={haritaTikla} sinirlar={mod === 'dokun'}
        onSinirHata={() => setBilgi('Tarla sınırları yüklenemedi. Haritayı biraz kaydırıp tekrar dene.')} />
      {sahne
        ? <button className="geri" onClick={() => { setEkleModu(false); setDurum('sonuc') }}>‹ Tarlama dön</button>
        : <a className="geri" href="#giris" onClick={() => oturumKapat()}>← Çıkış</a>}

      <Cekmece hal={cekmece} setHal={setCekmece} ozet={cekmeceOzet}>
        <span className="ap-ust panel-marka"><VerimoLogo boyut={24} alt="Verimo" />{ad ? `Merhaba ${ad}` : 'Çiftçi paneli'}</span>

        {tarlalar.length > 0 && (ekleModu || tarlalar.length > 1) && (
          <div className="ap-tarlalarim">
            <h3 className="ap-baslik">Tarlalarım <span>{tarlalar.length} tarla</span></h3>
            {tarlalar.map((t, i) => {
              const u = urunBilgisi(t.profil || profil)
              const aktif = i === aktifIndex() && !!sahne
              const ad = t.ad || `Tarlam ${i + 1}`
              if (silinecek === i) {
                return (
                  <div key={i} className="ap-tarla-satir sil-onay">
                    <span><b>"{ad}" silinsin mi?</b><small>Tarlanın sınırı, parsel bilgileri ve ürün profili silinir. Geri alınamaz.</small></span>
                    <button className="ap-sil-evet" onClick={() => tarlayiSil(i)}>Sil</button>
                    <button className="ap-metin" onClick={() => setSilinecek(null)}>Vazgeç</button>
                  </div>
                )
              }
              return (
                <div key={i} className={`ap-tarla-satir${aktif ? ' on' : ''}`}>
                  <button className="ap-tarla-ac" onClick={() => tarlayaGec(i)}>
                    <span className="ap-tarla-simge">🌾</span>
                    <span>
                      <b>{ad}</b>
                      <small>
                        {[t.mahalle || t.ilce, `${(donum(t.alanM2 ?? alanHesapla(t.noktalar))).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} dönüm`, u?.ad].filter(Boolean).join(' · ')}
                      </small>
                    </span>
                    <i>{aktif ? 'Açık' : '›'}</i>
                  </button>
                  <button className="ap-tarla-sil" onClick={() => setSilinecek(i)} aria-label={`${ad} tarlasını sil`} title="Tarlayı sil">🗑</button>
                </div>
              )
            })}
          </div>
        )}

        <h2>{ekleModu ? 'Yeni tarla ekle' : 'Tarlanı seç'}</h2>
        {ekleModu && <p className="ap-ikincil">Yeni tarlanı haritada seç; analizden sonra "Tarlalarım"a eklenir. Kayıtlı bir tarlaya geçmek için yukarıdan seç.</p>}

        <YerSecici onSec={yereGit} setBilgi={setBilgi} />
        <button className="ap-ikinci-dugme" onClick={konumum}>◎ Konumuma git</button>
        {bilgi && <p className="ap-bilgi">{bilgi}</p>}

        <div className="ap-segment">
          <button className={mod === 'dokun' ? 'on' : ''} onClick={() => modSec('dokun')}>Tarlana dokun</button>
          <button className={mod === 'cizim' ? 'on' : ''} onClick={() => modSec('cizim')}>Sınırını çiz</button>
        </div>

        {mod === 'dokun' ? (
          secim ? (
            <div className="ap-tarla">
              <b>{(secim.m2 / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} dönüm</b>
              <span>Seçilen tarla. Sınır uydudan çıkarıldı, yaklaşıktır; tapu sınırı değildir.</span>
              {secim.uyari && <p className="ap-hata">{secim.uyari}</p>}
            </div>
          ) : (
            <p className="ap-ikincil">Köyünü seç ya da haritada yaklaş. Sınırlar görününce tarlana dokun.</p>
          )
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
          <span>{urunBilgisi(profil).ad} · {urunBilgisi(profil).donemler[profil.donem].ad}</span>
          <b>Profil ›</b>
        </button>
      </Cekmece>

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
