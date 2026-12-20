import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { istemci, bulutVar, KURUM_TURU } from './bulut.js'
import { havaGetir, riskleriHesapla, SEVIYE_ADI, HAVA_KAYNAK } from './risk.js'
import { URUNLER, SULAMA, EKIPMAN, urunBilgisi, onerilenDonem } from './urunler.js'
import { donum, alanHesapla } from './hesap.js'

// Kurum paneli (#kurum): kooperatif / ziraat odası / firma, davet koduyla bağlanan çiftçilerin
// gerçek tarlalarını görür. Veri Supabase'den gelir (satır bazlı yetki: sadece kendi çiftçileri);
// her tarlanın bu günlerdeki riski, çiftçi panelindeki aynı kurallarla (risk.js) canlı hesaplanır.

const SIRA = { kritik: 0, yuksek: 1, orta: 2, bilgi: 2.5, dusuk: 3 }
const RENK = { kritik: '#ff3b30', yuksek: '#ff9500', orta: '#ffcc00', bilgi: '#8e8e93', dusuk: '#34c759' }
const sayi = (v, b = 0) => v.toLocaleString('tr-TR', { maximumFractionDigits: b })
const riskli = (s) => s === 'kritik' || s === 'yuksek'

// Kayıtlı profil eski olabilir: dönemi çiftçi elle seçmediyse bugünün tarihine göre güncelle
function gecerliProfil(p) {
  if (!p) return null
  if (p.urun === 'diger') return p.urunAdi && p.urunTur ? p : null
  if (!URUNLER[p.urun]) return null
  return { ...p, donem: p.donemElle && URUNLER[p.urun].donemler[p.donem] ? p.donem : onerilenDonem(p.urun) }
}

function Kabuk({ children, ust }) {
  return (
    <div className="kp-kabuk">
      <header className="kp-ust">
        <a className="giris-logo" href="#"><span className="logo-isaret" />Tarla Ajanı</a>
        <span className="kp-ust-etiket">Kurum paneli</span>
        <span style={{ flex: 1 }} />
        {ust}
      </header>
      {children}
    </div>
  )
}

export default function KurumPaneli() {
  const [sb, setSb] = useState(null)
  const [oturum, setOturum] = useState(undefined) // undefined: henüz bakılıyor

  useEffect(() => {
    if (!bulutVar) return
    let abone
    istemci('kurum').then(async (s) => {
      setSb(s)
      const { data } = await s.auth.getSession()
      setOturum(data.session)
      abone = s.auth.onAuthStateChange((_, x) => setOturum(x)).data.subscription
      // E-posta doğrulamasından dönüş: adres çubuğunu temizle
      if (window.location.search) window.history.replaceState(null, '', window.location.pathname + '#kurum')
    })
    return () => abone?.unsubscribe()
  }, [])

  if (!bulutVar) {
    return (
      <Kabuk>
        <div className="kp-orta kp-kart">
          <h1>Sunucu ayarlı değil</h1>
          <p>Kurum paneli Supabase veritabanıyla çalışır. <code>tarla-site/.env</code> dosyasına <code>VITE_SUPABASE_URL</code> ve <code>VITE_SUPABASE_ANON_KEY</code> yazılmalı.</p>
          <p>Adımlar: <code>docs/kurum-paneli-kurulum.md</code></p>
        </div>
      </Kabuk>
    )
  }
  if (!sb || oturum === undefined) return <Kabuk><p className="kp-orta kp-ikincil">Yükleniyor…</p></Kabuk>
  if (!oturum) return <Kabuk><GirisFormu sb={sb} /></Kabuk>
  return <KurumYukle sb={sb} oturum={oturum} />
}

// ---------- Giriş / kayıt ----------
function GirisFormu({ sb }) {
  const [mod, setMod] = useState('giris')
  const [f, setF] = useState({ eposta: '', sifre: '' })
  const [mesaj, setMesaj] = useState(null)
  const [calisiyor, setCalisiyor] = useState(false)

  const gonder = async (e) => {
    e.preventDefault()
    setCalisiyor(true); setMesaj(null)
    try {
      if (mod === 'giris') {
        const { error } = await sb.auth.signInWithPassword({ email: f.eposta.trim(), password: f.sifre })
        if (error) throw new Error(error.message.includes('Invalid login') ? 'E-posta ya da şifre hatalı.' : error.message.includes('not confirmed') ? 'Önce e-postana gelen doğrulama bağlantısına tıkla.' : error.message)
      } else {
        const { data, error } = await sb.auth.signUp({
          email: f.eposta.trim(), password: f.sifre,
          options: { emailRedirectTo: `${window.location.origin}/?sayfa=kurum` },
        })
        if (error) throw new Error(error.message.includes('already') ? 'Bu e-postayla zaten hesap var. Giriş yap.' : error.message)
        if (!data.session) setMesaj({ tur: 'bilgi', metin: 'E-postana bir doğrulama bağlantısı gönderdik. Tıkladıktan sonra buraya geri döneceksin.' })
      }
    } catch (e) {
      setMesaj({ tur: 'hata', metin: e.message })
    } finally {
      setCalisiyor(false)
    }
  }

  return (
    <form className="kp-orta kp-kart" onSubmit={gonder}>
      <h1>{mod === 'giris' ? 'Kurum girişi' : 'Kurum hesabı aç'}</h1>
      <p className="kp-ikincil">Kooperatif, ziraat odası ya da firma olarak çiftçilerinin tarlalarını tek ekrandan takip et.</p>
      <label className="kp-alan"><span>E-posta</span>
        <input type="email" required autoComplete="email" value={f.eposta} onChange={(e) => setF({ ...f, eposta: e.target.value })} />
      </label>
      <label className="kp-alan"><span>Şifre {mod === 'kayit' && <i>(en az 8 karakter)</i>}</span>
        <input type="password" required minLength={mod === 'kayit' ? 8 : 1} autoComplete={mod === 'giris' ? 'current-password' : 'new-password'} value={f.sifre} onChange={(e) => setF({ ...f, sifre: e.target.value })} />
      </label>
      {mesaj && <p className={`kp-mesaj ${mesaj.tur}`}>{mesaj.metin}</p>}
      <button className="kp-dugme" disabled={calisiyor}>{calisiyor ? 'Bekle…' : mod === 'giris' ? 'Giriş yap' : 'Hesap aç'}</button>
      <button type="button" className="kp-metin" onClick={() => { setMod(mod === 'giris' ? 'kayit' : 'giris'); setMesaj(null) }}>
        {mod === 'giris' ? 'Hesabın yok mu? Kurum hesabı aç' : 'Zaten hesabın var mı? Giriş yap'}
      </button>
    </form>
  )
}

// ---------- Kurum bilgisi ----------
function KurumYukle({ sb, oturum }) {
  const [uyelik, setUyelik] = useState(undefined)
  const [hata, setHata] = useState(null)
  const yukle = async () => {
    const { data, error } = await sb.from('kurum_uyeleri').select('rol, kurumlar(*)').eq('kullanici_id', oturum.user.id).maybeSingle()
    if (error) return setHata('Kurum bilgisi alınamadı: ' + error.message)
    setUyelik(data)
  }
  useEffect(() => { yukle() }, [oturum.user.id])
  const cikis = <button className="kp-metin" onClick={() => sb.auth.signOut()}>Çıkış yap</button>

  if (hata) return <Kabuk ust={cikis}><p className="kp-orta kp-mesaj hata">{hata}</p></Kabuk>
  if (uyelik === undefined) return <Kabuk ust={cikis}><p className="kp-orta kp-ikincil">Yükleniyor…</p></Kabuk>
  if (!uyelik) return <Kabuk ust={cikis}><KurumOlustur sb={sb} onBitti={yukle} /></Kabuk>
  return <Panel sb={sb} kurum={uyelik.kurumlar} eposta={oturum.user.email} cikis={cikis} />
}

function KurumOlustur({ sb, onBitti }) {
  const [ad, setAd] = useState('')
  const [tur, setTur] = useState('kooperatif')
  const [mesaj, setMesaj] = useState(null)
  const [calisiyor, setCalisiyor] = useState(false)
  const gonder = async (e) => {
    e.preventDefault()
    setCalisiyor(true); setMesaj(null)
    const { error } = await sb.rpc('kurum_olustur', { p_ad: ad.trim(), p_tur: tur })
    setCalisiyor(false)
    if (error) return setMesaj(error.message)
    onBitti()
  }
  return (
    <form className="kp-orta kp-kart" onSubmit={gonder}>
      <h1>Kurumunu oluştur</h1>
      <p className="kp-ikincil">Sana bir davet kodu vereceğiz. Çiftçi bu kodu uygulamadaki profilinden girip onay verince tarlaları burada görünür.</p>
      <label className="kp-alan"><span>Kurumun adı</span>
        <input required minLength={2} maxLength={80} value={ad} onChange={(e) => setAd(e.target.value)} placeholder="Örn. İnegöl Meyve Üreticileri Kooperatifi" />
      </label>
      <div className="kp-alan"><span>Türü</span>
        <div className="kp-secenekler">
          {Object.entries(KURUM_TURU).map(([id, a]) => (
            <button type="button" key={id} className={tur === id ? 'on' : ''} onClick={() => setTur(id)}>{a}</button>
          ))}
        </div>
      </div>
      {mesaj && <p className="kp-mesaj hata">{mesaj}</p>}
      <button className="kp-dugme" disabled={calisiyor || ad.trim().length < 2}>{calisiyor ? 'Oluşturuluyor…' : 'Oluştur'}</button>
    </form>
  )
}

// ---------- Panel ----------
function Panel({ sb, kurum, eposta, cikis }) {
  const [tarlalar, setTarlalar] = useState(null)
  const [baglantiSay, setBaglantiSay] = useState(0)
  const [riskler, setRiskler] = useState({}) // tarla id -> { liste, oncelikli } | { hata }
  const [hata, setHata] = useState(null)
  const [secili, setSecili] = useState(null)
  const [filtre, setFiltre] = useState('hepsi')
  const [kopyalandi, setKopyalandi] = useState(false)
  const yukleme = useRef(0)

  const yukle = async () => {
    const no = ++yukleme.current
    setHata(null)
    const [t, b] = await Promise.all([
      sb.from('tarlalar').select('id, ad, il, ilce, mahalle, noktalar, merkez, alan_m2, profil, guncellendi, ciftci_id, ciftciler(ad, soyad, telefon)').order('guncellendi', { ascending: false }),
      sb.from('baglantilar').select('ciftci_id', { count: 'exact', head: true }).eq('kurum_id', kurum.id),
    ])
    if (no !== yukleme.current) return
    if (t.error) return setHata('Tarlalar alınamadı: ' + t.error.message)
    setTarlalar(t.data)
    setBaglantiSay(b.count || 0)
    setRiskler({})
    riskleriHesapla_(t.data, no)
  }

  // Her tarla için canlı hava + risk. Yakın tarlalar (≈1 km) aynı hava verisini paylaşır; aynı anda en çok 4 istek.
  const riskleriHesapla_ = async (liste, no) => {
    const hava = new Map()
    const havaAl = (lat, lon) => {
      const k = `${lat.toFixed(2)},${lon.toFixed(2)}`
      if (!hava.has(k)) hava.set(k, havaGetir(lat, lon))
      return hava.get(k)
    }
    let i = 0
    const isci = async () => {
      while (i < liste.length) {
        const t = liste[i++]
        let sonuc
        try {
          const p = gecerliProfil(t.profil)
          if (!p) throw new Error('Ürün profili yok')
          const h = await havaAl(t.merkez[0], t.merkez[1])
          sonuc = { ...riskleriHesapla(h, p, null), profil: p, anlik: h.anlik }
        } catch (e) {
          sonuc = { hata: e.message }
        }
        if (no !== yukleme.current) return
        setRiskler((r) => ({ ...r, [t.id]: sonuc }))
      }
    }
    await Promise.all([isci(), isci(), isci(), isci()])
  }

  useEffect(() => { yukle() }, [kurum.id])

  const sirali = useMemo(() => {
    if (!tarlalar) return []
    const s = (t) => SIRA[riskler[t.id]?.oncelikli?.seviye] ?? 9
    return [...tarlalar].sort((a, b) => s(a) - s(b))
  }, [tarlalar, riskler])
  const gorunen = filtre === 'riskli' ? sirali.filter((t) => riskli(riskler[t.id]?.oncelikli?.seviye)) : sirali

  const ozet = useMemo(() => {
    const l = tarlalar || []
    return {
      ciftci: baglantiSay,
      tarla: l.length,
      donum: l.reduce((a, t) => a + donum(t.alan_m2 ?? alanHesapla(t.noktalar)), 0),
      riskli: l.filter((t) => riskli(riskler[t.id]?.oncelikli?.seviye)).length,
      don: l.filter((t) => riskli(riskler[t.id]?.liste?.[0]?.seviye)).length,
      hesaplanan: l.filter((t) => riskler[t.id]).length,
    }
  }, [tarlalar, riskler, baglantiSay])

  const kopyala = async () => {
    try { await navigator.clipboard.writeText(kurum.davet_kodu); setKopyalandi(true); setTimeout(() => setKopyalandi(false), 2000) } catch {}
  }

  const s = secili && tarlalar?.find((t) => t.id === secili)

  return (
    <Kabuk ust={<><span className="kp-ikincil kp-eposta">{eposta}</span>{cikis}</>}>
      <div className="kp-duzen">
        <aside className="kp-yan">
          {s ? (
            <TarlaDetay t={s} r={riskler[s.id]} onGeri={() => setSecili(null)} />
          ) : (
            <>
              <div className="kp-kurum">
                <h1>{kurum.ad}</h1>
                <span className="kp-ikincil">{KURUM_TURU[kurum.tur]}</span>
              </div>

              <div className="kp-davet">
                <span>Çiftçi davet kodu</span>
                <b>{kurum.davet_kodu}</b>
                <button className="kp-metin" onClick={kopyala}>{kopyalandi ? 'Kopyalandı ✓' : 'Kopyala'}</button>
                <small>Çiftçi uygulamada Profil › Kurumum ve mühendisim sayfasına bu kodu yazar ve onay verir.</small>
              </div>

              <div className="kp-sayilar">
                <div><b>{ozet.ciftci}</b><span>çiftçi</span></div>
                <div><b>{ozet.tarla}</b><span>tarla</span></div>
                <div><b>{sayi(ozet.donum)}</b><span>dönüm</span></div>
                <div className={ozet.riskli ? 'kirmizi' : ''}><b>{ozet.riskli}</b><span>riskli tarla</span></div>
              </div>
              {ozet.hesaplanan < ozet.tarla && <p className="kp-ikincil kp-kucuk">Riskler hesaplanıyor… {ozet.hesaplanan}/{ozet.tarla}</p>}
              {ozet.don > 0 && <p className="kp-uyari">❄ Önümüzdeki 4 günde <b>{ozet.don} tarlada</b> yüksek don riski var.</p>}

              <div className="kp-filtre">
                <button className={filtre === 'hepsi' ? 'on' : ''} onClick={() => setFiltre('hepsi')}>Hepsi</button>
                <button className={filtre === 'riskli' ? 'on' : ''} onClick={() => setFiltre('riskli')}>Sadece riskli</button>
                <span style={{ flex: 1 }} />
                <button className="kp-metin" onClick={yukle}>Yenile</button>
              </div>

              {hata && <p className="kp-mesaj hata">{hata}</p>}
              {tarlalar && !tarlalar.length && (
                <div className="kp-bos">
                  <b>Henüz bağlı tarla yok</b>
                  <p>Davet kodunu çiftçilerinle paylaş. Bir çiftçi bağlanıp tarlasını kaydedince burada görünür.</p>
                </div>
              )}
              <div className="kp-liste">
                {gorunen.map((t) => <TarlaSatiri key={t.id} t={t} r={riskler[t.id]} onSec={() => setSecili(t.id)} />)}
                {tarlalar && filtre === 'riskli' && !gorunen.length && ozet.hesaplanan === ozet.tarla && <p className="kp-ikincil">Şu an riskli tarla yok.</p>}
              </div>
              <p className="kp-kaynak">{HAVA_KAYNAK}. Riskler çiftçi panelindeki kurallarla hesaplanır; değerler yaklaşıktır.</p>
            </>
          )}
        </aside>
        <Harita tarlalar={tarlalar || []} riskler={riskler} secili={secili} onSec={setSecili} />
      </div>
    </Kabuk>
  )
}

const ciftciAdi = (c) => [c?.ad, c?.soyad].filter(Boolean).join(' ') || 'Adı girilmemiş çiftçi'
const yerAdi = (t) => [t.mahalle, t.ilce, t.il].filter(Boolean).join(', ')

function urunSatiri(r, t) {
  const p = r?.profil || gecerliProfil(t.profil)
  if (!p) return 'Ürün girilmemiş'
  const u = urunBilgisi(p)
  return `${u.ad} · ${u.donemler[p.donem]?.ad || ''}`
}

function Rozet({ r }) {
  if (!r) return <em className="kp-rozet bekliyor">…</em>
  if (r.hata) return <em className="kp-rozet bekliyor" title={r.hata}>Veri yok</em>
  const o = r.oncelikli
  return <em className="kp-rozet" style={{ '--renk': RENK[o.seviye] }}>{o.ad}: {o.seviyeAdi || SEVIYE_ADI[o.seviye]}</em>
}

function TarlaSatiri({ t, r, onSec }) {
  return (
    <button className="kp-satir" onClick={onSec}>
      <i className="kp-nokta" style={{ background: RENK[r?.oncelikli?.seviye] || '#c7c7cc' }} />
      <span>
        <b>{t.ad || 'Tarla'} · {ciftciAdi(t.ciftciler)}</b>
        <small>{[yerAdi(t), `${sayi(donum(t.alan_m2 ?? alanHesapla(t.noktalar)), 1)} dönüm`, urunSatiri(r, t)].filter(Boolean).join(' · ')}</small>
        {r?.oncelikli && <small className="kp-ozet">{r.oncelikli.ozet}</small>}
      </span>
      <Rozet r={r} />
    </button>
  )
}

function TarlaDetay({ t, r, onGeri }) {
  const c = t.ciftciler
  const p = r?.profil || gecerliProfil(t.profil)
  return (
    <div className="kp-detay">
      <button className="kp-metin kp-geri" onClick={onGeri}>‹ Tüm tarlalar</button>
      <h1>{t.ad || 'Tarla'}</h1>
      <p className="kp-ikincil">{[yerAdi(t), `${sayi(donum(t.alan_m2 ?? alanHesapla(t.noktalar)), 1)} dönüm`].filter(Boolean).join(' · ')}</p>

      <div className="kp-kisi">
        <span className="pp-avatar kucuk">{(c?.ad || '?')[0].toLocaleUpperCase('tr-TR')}</span>
        <span><b>{ciftciAdi(c)}</b><small>{c?.telefon || 'Telefon girilmemiş'}</small></span>
        {c?.telefon && <a className="kp-dugme kucuk" href={`tel:${c.telefon.replace(/\s/g, '')}`}>Ara</a>}
      </div>

      <dl className="kp-bilgi">
        <dt>Ürün</dt><dd>{urunSatiri(r, t)}</dd>
        {p && <><dt>Sulama</dt><dd>{SULAMA[p.sulama] || '—'}</dd></>}
        {p && <><dt>Don ekipmanı</dt><dd>{EKIPMAN[p.ekipman] || '—'}</dd></>}
        {r?.anlik != null && <><dt>Şu an</dt><dd>{Math.round(r.anlik)} °C</dd></>}
        <dt>Son güncelleme</dt><dd>{new Date(t.guncellendi).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</dd>
      </dl>

      <h2>Riskler</h2>
      {!r && <p className="kp-ikincil">Hesaplanıyor…</p>}
      {r?.hata && <p className="kp-mesaj hata">Risk hesaplanamadı: {r.hata}</p>}
      {r?.liste?.map((x) => (
        <div key={x.id} className="kp-risk" style={{ '--renk': RENK[x.seviye] }}>
          <div className="kp-risk-ust"><b>{x.ad}</b><em>{x.seviyeAdi || SEVIYE_ADI[x.seviye]}</em></div>
          <p>{x.ozet}</p>
          {x.oneri && <p className="kp-oneri">Öneri: {x.oneri}</p>}
          {!!x.nedenler?.length && (
            <details>
              <summary>Neden?</summary>
              <ul>{x.nedenler.map((n, i) => <li key={i}>{n}</li>)}</ul>
            </details>
          )}
        </div>
      ))}
    </div>
  )
}

// ---------- Harita ----------
function Harita({ tarlalar, riskler, secili, onSec }) {
  const kutu = useRef(null)
  const harita = useRef(null)
  const katman = useRef(null)
  const sekiller = useRef({})
  const ilkSigdir = useRef(true)

  useEffect(() => {
    const h = L.map(kutu.current, { zoomControl: true }).setView([39.2, 34.5], 6)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, attribution: 'Uydu haritası: Esri, Maxar, Earthstar Geographics',
    }).addTo(h)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }).addTo(h)
    katman.current = L.layerGroup().addTo(h)
    harita.current = h
    return () => h.remove()
  }, [])

  // Tarla sınırları, risk rengiyle
  useEffect(() => {
    const g = katman.current
    g.clearLayers()
    sekiller.current = {}
    for (const t of tarlalar) {
      const r = riskler[t.id]
      const renk = RENK[r?.oncelikli?.seviye] || '#ffffff'
      const p = L.polygon(t.noktalar.map(([lon, lat]) => [lat, lon]), {
        color: t.id === secili ? '#0071e3' : renk, weight: t.id === secili ? 4 : 2, fillColor: renk, fillOpacity: 0.35,
      })
      p.bindTooltip(`${t.ad || 'Tarla'} · ${ciftciAdi(t.ciftciler)}`)
      p.on('click', () => onSec(t.id))
      p.addTo(g)
      // Uzaktan da görünsün diye merkezde bir nokta
      L.circleMarker(t.merkez, { radius: 6, color: '#fff', weight: 2, fillColor: renk, fillOpacity: 1 }).on('click', () => onSec(t.id)).addTo(g)
      sekiller.current[t.id] = p
    }
    if (ilkSigdir.current && tarlalar.length) {
      harita.current.fitBounds(L.featureGroup(Object.values(sekiller.current)).getBounds(), { padding: [40, 40], maxZoom: 16 })
      ilkSigdir.current = false
    }
  }, [tarlalar, riskler, secili])

  useEffect(() => {
    const p = secili && sekiller.current[secili]
    if (p) harita.current.fitBounds(p.getBounds(), { padding: [60, 60], maxZoom: 17 })
  }, [secili])

  return <div className="kp-harita" ref={kutu} />
}
