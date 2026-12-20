import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { istemci, bulutVar, KURUM_TURU } from './bulut.js'
import { havaGetir, riskleriHesapla, SEVIYE_ADI, HAVA_KAYNAK } from './risk.js'
import { URUNLER, SULAMA, EKIPMAN, urunBilgisi, onerilenDonem } from './urunler.js'
import { donum, alanHesapla, adresBul, DEFTER_TUR, DEFTER_SIMGE } from './hesap.js'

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
        <a className="giris-logo" href="#"><span className="logo-isaret" />Verimo</a>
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
  if (!uyelik) {
    return (
      <Kabuk ust={cikis}>
        <div className="kp-kaydir">
          <KurumOlustur sb={sb} onBitti={yukle} />
          <EkibeKatil sb={sb} onBitti={yukle} />
        </div>
      </Kabuk>
    )
  }
  return <Panel sb={sb} kurum={uyelik.kurumlar} rol={uyelik.rol} uid={oturum.user.id} eposta={oturum.user.email} cikis={cikis} />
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

// Mühendis: kurum yöneticisinin verdiği ekip koduyla katılır
function EkibeKatil({ sb, onBitti }) {
  const [kod, setKod] = useState('')
  const [mesaj, setMesaj] = useState(null)
  const [calisiyor, setCalisiyor] = useState(false)
  const gonder = async (e) => {
    e.preventDefault()
    setCalisiyor(true); setMesaj(null)
    const { error } = await sb.rpc('ekibe_katil', { p_kod: kod })
    setCalisiyor(false)
    if (error) return setMesaj(error.message.includes('bulunamadı') ? 'Bu ekip kodu bulunamadı.' : error.message)
    onBitti()
  }
  return (
    <form className="kp-orta kp-kart kp-ikinci" onSubmit={gonder}>
      <h2>Ya da bir kurumun ekibine katıl</h2>
      <p className="kp-ikincil">Ziraat mühendisiysen kurum yöneticisinden ekip kodunu (EK-…) iste.</p>
      <label className="kp-alan"><span>Ekip kodu</span>
        <input value={kod} onChange={(e) => setKod(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12))} placeholder="EK-7B20DE" />
      </label>
      {mesaj && <p className="kp-mesaj hata">{mesaj}</p>}
      <button className="kp-dugme ikincil" disabled={calisiyor || kod.length < 6}>{calisiyor ? 'Katılınıyor…' : 'Ekibe katıl'}</button>
    </form>
  )
}

// ---------- Yardımcılar ----------
const ciftciAdi = (c) => [c?.ad, c?.soyad].filter(Boolean).join(' ') || 'Adı girilmemiş çiftçi'
const yerAdi = (t) => [t.mahalle, t.ilce, t.il].filter(Boolean).join(', ')
const tarlaM2 = (t) => t.alan_m2 ?? alanHesapla(t.noktalar)
const tarlaDonum = (t) => donum(tarlaM2(t))
const alanYaz = (t) => `${sayi(tarlaM2(t))} m² (${sayi(tarlaDonum(t), 1)} dönüm)`
const r1 = (v) => (Math.round(v * 10) / 10).toLocaleString('tr-TR')
const gunYaz = (t) => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })

function urunSatiri(r, t) {
  const p = r?.profil || gecerliProfil(t.profil)
  if (!p) return 'Ürün girilmemiş'
  const u = urunBilgisi(p)
  return `${u.ad} · ${u.donemler[p.donem]?.ad || ''}`
}

// Don riskinin 4 günlük en soğuk anı: "-2,1 °C yarın"
function enSoguk(r) {
  const g = r?.liste?.[0]?.gunler
  if (!g?.length) return null
  const en = g.reduce((a, b) => (b.en.sicaklik < a.en.sicaklik ? b : a))
  return `${r1(en.en.sicaklik)} °C ${en.etiketUzun || ''}`.trim()
}

// Uyarıdan sonra çiftçi tarla defterine bir işlem yazdıysa "önlem aldı" sayılır
const ONLEM = new Set(['sulama', 'ilac', 'gubre', 'not'])
function onlemAlanlar(bildirim, tarlalar) {
  const gun = bildirim.tarih.slice(0, 10)
  const ciftciler = new Map()
  for (const t of tarlalar) if (bildirim.tarlalar.includes(t.id)) ciftciler.set(t.ciftci_id, t.ciftciler)
  let say = 0
  for (const c of ciftciler.values()) if ((c?.defter || []).some((d) => d.tarih >= gun && ONLEM.has(d.tur))) say++
  return { ciftci: ciftciler.size, onlem: say }
}

// ---------- SKA 12 (sorumlu üretim) katkısı ----------
// Sadece çiftçinin kendi kayıtlarından: günlük risk geçmişi (uyari_gecmisi) ve tarla defteri.
// Sulama kuralı "yağmur bekleniyor, sulamayı ertele" dediği her yağmur dönemi (art arda günler tek sayılır)
// çiftçi başına bir erteleme sayılır; alan, o uyarının çıktığı sulanan tarlaların gerçek ölçülen alanıdır.
// Geçmiş kaydı tarla kimliği taşır; kimliksiz eski kayıt en son güncellenen sulanan tarlaya yazılır. Varsayım yok.
const SULANAN = new Set(['damla', 'yagmurlama', 'salma'])
const GUN_MS = 864e5
function ska12(tarlalar) {
  const yil = new Date(Date.now() - 365 * GUN_MS).toISOString().slice(0, 10)
  const ciftciler = new Map() // ciftci_id -> { c, sulanan } (sulanan tarlalar, en son güncellenen önce)
  for (const t of tarlalar) {
    const s = t.profil?.sulama
    if (!ciftciler.has(t.ciftci_id)) ciftciler.set(t.ciftci_id, { c: t.ciftciler, sulanan: [] })
    const x = ciftciler.get(t.ciftci_id)
    if (SULANAN.has(s) && t.alan_m2) x.sulanan.push(t)
  }
  let erteleme = 0, alan = 0, ilac = 0, gubre = 0
  for (const { c, sulanan } of ciftciler.values()) {
    for (const d of c?.defter || []) {
      if (d.tarih < yil) continue
      if (d.tur === 'ilac') ilac++
      else if (d.tur === 'gubre') gubre++
    }
    if (!sulanan.length) continue
    const kayitlar = (c?.uyari_gecmisi || [])
      .filter((g) => g.risk === 'sulama' && g.gun >= yil && /yağmur bekleniyor/.test(g.ozet || ''))
      .map((g) => ({ ...g, tarla: g.tarla || sulanan[0].id }))
      .filter((g) => sulanan.some((t) => t.id === g.tarla))
    const gunler = kayitlar
      .map((g) => Date.parse(g.gun)).sort((a, b) => a - b)
    const donem = gunler.filter((g, i) => i === 0 || g - gunler[i - 1] > GUN_MS).length
    erteleme += donem
    for (const t of sulanan) if (kayitlar.some((g) => g.tarla === t.id)) alan += t.alan_m2
  }
  return { erteleme, alan, ilac, gubre }
}

function Rozet({ r }) {
  if (!r) return <em className="kp-rozet bekliyor">…</em>
  if (r.hata) return <em className="kp-rozet bekliyor" title={r.hata}>Veri yok</em>
  const o = r.oncelikli
  return <em className="kp-rozet" style={{ '--renk': RENK[o.seviye] }}>{o.ad}: {o.seviyeAdi || SEVIYE_ADI[o.seviye]}</em>
}

// ---------- Panel ----------
function Panel({ sb, kurum, rol, uid, eposta, cikis }) {
  const yonetici = rol === 'yonetici'
  const [tarlalar, setTarlalar] = useState(null)
  const [baglantilar, setBaglantilar] = useState([])
  const [ekip, setEkip] = useState([])
  const [bildirimler, setBildirimler] = useState([])
  const [riskler, setRiskler] = useState({}) // tarla id -> { liste, oncelikli } | { hata }
  const [hata, setHata] = useState(null)
  const [secili, setSecili] = useState(null)
  const [sekme, setSekme] = useState('tarlalar')
  const [filtre, setFiltre] = useState('hepsi')
  const [uyariAcik, setUyariAcik] = useState(false)
  const yukleme = useRef(0)

  const yukle = async () => {
    const no = ++yukleme.current
    setHata(null)
    const [t, b, e, n] = await Promise.all([
      sb.from('tarlalar').select('*, ciftciler(ad, soyad, telefon, defter, uyari_gecmisi, telegram_chat)').order('guncellendi', { ascending: false }),
      sb.from('baglantilar').select('ciftci_id, muhendis_id, riza_tarihi').eq('kurum_id', kurum.id),
      sb.from('kurum_uyeleri').select('kullanici_id, rol, eposta').eq('kurum_id', kurum.id),
      sb.from('bildirimler').select('*').eq('kurum_id', kurum.id).order('tarih', { ascending: false }).limit(200),
    ])
    if (no !== yukleme.current) return
    const ilkHata = [t, b, e, n].find((x) => x.error)?.error
    if (ilkHata) return setHata('Veri alınamadı: ' + ilkHata.message + ' (supabase/sema.sql dosyasını Supabase SQL Editor\'de yeniden çalıştırmak gerekebilir)')
    setTarlalar(t.data); setBaglantilar(b.data); setEkip(e.data); setBildirimler(n.data)
    setRiskler({})
    riskleriHesapla_(t.data, no)
  }

  // Her tarla için canlı hava + risk (çiftçinin son uydu/arazi analiziyle). Yakın tarlalar (≈1 km) aynı hava
  // verisini paylaşır; aynı anda en çok 4 istek.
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
          sonuc = { ...riskleriHesapla(h, p, t.uydu), profil: p, anlik: h.anlik }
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

  const muhendisi = useMemo(() => Object.fromEntries(baglantilar.map((b) => [b.ciftci_id, b.muhendis_id])), [baglantilar])
  const sirali = useMemo(() => {
    if (!tarlalar) return []
    const s = (t) => SIRA[riskler[t.id]?.oncelikli?.seviye] ?? 9
    return [...tarlalar].sort((a, b) => s(a) - s(b))
  }, [tarlalar, riskler])
  const gorunen = sirali.filter((t) =>
    (filtre !== 'riskli' || riskli(riskler[t.id]?.oncelikli?.seviye)) && (filtre !== 'benim' || muhendisi[t.ciftci_id] === uid))
  const riskliTarlalar = sirali.filter((t) => riskli(riskler[t.id]?.oncelikli?.seviye))

  const ozet = useMemo(() => {
    const l = tarlalar || []
    return {
      ciftci: baglantilar.length,
      tarla: l.length,
      donum: l.reduce((a, t) => a + tarlaDonum(t), 0),
      riskli: l.filter((t) => riskli(riskler[t.id]?.oncelikli?.seviye)).length,
      don: l.filter((t) => riskli(riskler[t.id]?.liste?.[0]?.seviye)).length,
      hesaplanan: l.filter((t) => riskler[t.id]).length,
    }
  }, [tarlalar, riskler, baglantilar])

  const s = secili && tarlalar?.find((t) => t.id === secili)
  // Çiftçinin kaydında adres yoksa tarlanın konumundan bul (sadece bu ekranda; çiftçinin kaydına yazılmaz)
  const adresEksik = s && !s.il && !s.ilce && !s.adresDurum ? s : null
  useEffect(() => {
    if (!adresEksik) return
    const { id, merkez } = adresEksik
    const yaz = (x) => setTarlalar((l) => l.map((t) => (t.id === id ? { ...t, ...x } : t)))
    yaz({ adresDurum: 'araniyor' })
    adresBul(...merkez).then((a) => yaz({ ...a, adresDurum: a.il || a.ilce ? 'konumdan' : 'yok' })).catch(() => yaz({ adresDurum: 'yok' }))
  }, [adresEksik?.id])
  // Tarla ya da sayfa değişince panel baştan görünsün (telefonda önemli: liste aşağı kaydırılmış olur)
  const yanRef = useRef(null)
  useEffect(() => { yanRef.current?.scrollTo(0, 0) }, [secili, uyariAcik, sekme])
  const sekmeSec = (x) => { setSekme(x); setSecili(null); setUyariAcik(false) }

  let yan
  if (s) {
    yan = <TarlaDetay sb={sb} t={s} r={riskler[s.id]} tekTarla={tarlalar.filter((x) => x.ciftci_id === s.ciftci_id).length === 1} ekip={ekip} muhendis={muhendisi[s.ciftci_id]} yonetici={yonetici} onAtandi={yukle} onGeri={() => setSecili(null)} />
  } else if (uyariAcik) {
    yan = <TopluUyari sb={sb} adaylar={riskliTarlalar} riskler={riskler} onKapat={() => setUyariAcik(false)} onGonderildi={yukle} />
  } else if (sekme === 'rapor') {
    yan = <Rapor tarlalar={tarlalar || []} riskler={riskler} bildirimler={bildirimler} ozet={ozet} />
  } else if (sekme === 'ekip') {
    yan = <Ekip kurum={kurum} ekip={ekip} baglantilar={baglantilar} yonetici={yonetici} uid={uid} />
  } else {
    yan = (
      <>
        <KodKutusu baslik="Çiftçi davet kodu" kod={kurum.davet_kodu} aciklama="Çiftçi uygulamada Profil › Kurumum ve mühendisim sayfasına bu kodu yazar ve onay verir." />
        <div className="kp-sayilar">
          <div><b>{ozet.ciftci}</b><span>çiftçi</span></div>
          <div><b>{ozet.tarla}</b><span>tarla</span></div>
          <div><b>{sayi(ozet.donum)}</b><span>dönüm</span></div>
          <div className={ozet.riskli ? 'kirmizi' : ''}><b>{ozet.riskli}</b><span>riskli tarla</span></div>
        </div>
        {ozet.hesaplanan < ozet.tarla && <p className="kp-ikincil kp-kucuk">Riskler hesaplanıyor… {ozet.hesaplanan}/{ozet.tarla}</p>}
        {ozet.don > 0 && <p className="kp-uyari">❄ Önümüzdeki 4 günde <b>{ozet.don} tarlada</b> yüksek don riski var.</p>}
        {riskliTarlalar.length > 0 && (
          <button className="kp-dugme kp-genis" onClick={() => setUyariAcik(true)}>📢 Riskli {riskliTarlalar.length} tarlaya Telegram uyarısı gönder</button>
        )}

        <div className="kp-filtre">
          <button className={filtre === 'hepsi' ? 'on' : ''} onClick={() => setFiltre('hepsi')}>Hepsi</button>
          <button className={filtre === 'riskli' ? 'on' : ''} onClick={() => setFiltre('riskli')}>Riskli</button>
          {!yonetici && <button className={filtre === 'benim' ? 'on' : ''} onClick={() => setFiltre('benim')}>Bana atanan</button>}
          <span style={{ flex: 1 }} />
          <button className="kp-metin" onClick={yukle}>Yenile</button>
        </div>

        {tarlalar && !tarlalar.length && (
          <div className="kp-bos">
            <b>Henüz bağlı tarla yok</b>
            <p>Davet kodunu çiftçilerinle paylaş. Bir çiftçi bağlanıp tarlasını kaydedince burada görünür.</p>
          </div>
        )}
        <div className="kp-liste">
          {gorunen.map((t) => <TarlaSatiri key={t.id} t={t} r={riskler[t.id]} onSec={() => setSecili(t.id)} />)}
          {tarlalar && tarlalar.length > 0 && !gorunen.length && ozet.hesaplanan === ozet.tarla && <p className="kp-ikincil">Bu filtrede tarla yok.</p>}
        </div>
        <p className="kp-kaynak">{HAVA_KAYNAK}. Riskler çiftçi panelindeki kurallarla hesaplanır; değerler yaklaşıktır.</p>
      </>
    )
  }

  return (
    <Kabuk ust={<><span className="kp-ikincil kp-eposta">{eposta} · {yonetici ? 'Yönetici' : 'Mühendis'}</span>{cikis}</>}>
      <div className={`kp-duzen${s ? ' detayda' : ''}${!s && (uyariAcik || sekme !== 'tarlalar') ? ' haritasiz' : ''}`}>
        <aside className="kp-yan" ref={yanRef}>
          <div className="kp-kurum">
            <h1>{kurum.ad}</h1>
            <span className="kp-ikincil">{KURUM_TURU[kurum.tur]}</span>
          </div>
          <nav className="kp-sekmeler">
            {[['tarlalar', 'Tarlalar'], ['rapor', 'Rapor'], ['ekip', 'Ekip']].map(([id, ad]) => (
              <button key={id} className={sekme === id && !s && !uyariAcik ? 'on' : ''} onClick={() => sekmeSec(id)}>{ad}</button>
            ))}
          </nav>
          {hata && <p className="kp-mesaj hata">{hata}</p>}
          {yan}
        </aside>
        <Harita tarlalar={tarlalar || []} riskler={riskler} secili={secili} onSec={(id) => { setSecili(id); setUyariAcik(false) }} />
      </div>
    </Kabuk>
  )
}

function KodKutusu({ baslik, kod, aciklama }) {
  const [kopyalandi, setKopyalandi] = useState(false)
  const kopyala = async () => {
    try { await navigator.clipboard.writeText(kod); setKopyalandi(true); setTimeout(() => setKopyalandi(false), 2000) } catch {}
  }
  return (
    <div className="kp-davet">
      <span>{baslik}</span>
      <b>{kod || '—'}</b>
      {kod && <button className="kp-metin" onClick={kopyala}>{kopyalandi ? 'Kopyalandı ✓' : 'Kopyala'}</button>}
      <small>{aciklama}</small>
    </div>
  )
}

function TarlaSatiri({ t, r, onSec }) {
  const soguk = enSoguk(r)
  return (
    <button className="kp-satir" onClick={onSec}>
      <i className="kp-nokta" style={{ background: RENK[r?.oncelikli?.seviye] || '#c7c7cc' }} />
      <span>
        <b>{t.ad || 'Tarla'} · {ciftciAdi(t.ciftciler)}</b>
        <small>{[yerAdi(t), `${sayi(tarlaDonum(t), 1)} dönüm`, urunSatiri(r, t)].filter(Boolean).join(' · ')}</small>
        {soguk && <small>En düşük: {soguk}{t.ciftciler?.telegram_chat ? '' : ' · Telegram bağlı değil'}</small>}
        {r?.oncelikli && <small className="kp-ozet">{r.oncelikli.ozet}</small>}
      </span>
      <Rozet r={r} />
    </button>
  )
}

// ---------- Toplu uyarı ----------
function TopluUyari({ sb, adaylar, riskler, onKapat, onGonderildi }) {
  const [secim, setSecim] = useState(() => new Set(adaylar.map((t) => t.id)))
  const [not, setNot] = useState('')
  const [durum, setDurum] = useState(null)
  const [calisiyor, setCalisiyor] = useState(false)
  const metin = (t) => {
    const o = riskler[t.id]?.oncelikli
    return o ? `${o.ad} riski ${(o.seviyeAdi || SEVIYE_ADI[o.seviye]).toLocaleLowerCase('tr-TR')}. ${o.ozet}${o.oneri ? ` Öneri: ${o.oneri}` : ''}` : ''
  }
  const secilen = adaylar.filter((t) => secim.has(t.id))
  const telegramli = new Set(secilen.filter((t) => t.ciftciler?.telegram_chat).map((t) => t.ciftci_id)).size
  const degistir = (id) => setSecim((s) => { const y = new Set(s); y.has(id) ? y.delete(id) : y.add(id); return y })

  const gonder = async () => {
    setCalisiyor(true); setDurum(null)
    try {
      const { data } = await sb.auth.getSession()
      const r = await fetch('/api/bildirim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ mesajlar: secilen.map((t) => ({ tarla: t.id, metin: metin(t) })), not }),
      })
      const j = await r.json().catch(() => ({ hata: 'Sunucudan yanıt alınamadı.' }))
      if (!r.ok) throw new Error(j.hata || 'Gönderilemedi.')
      setDurum({ tur: 'bilgi', metin: `${j.hedef} tarla için uyarı kaydedildi. Telegram'dan ${j.ulasan} çiftçiye ulaştı${j.telegramli > j.ulasan ? ` (${j.telegramli - j.ulasan} gönderilemedi)` : ''}.` })
      onGonderildi()
    } catch (e) {
      setDurum({ tur: 'hata', metin: e.message })
    } finally {
      setCalisiyor(false)
    }
  }

  return (
    <div className="kp-detay">
      <button className="kp-metin kp-geri" onClick={onKapat}>‹ Tarlalar</button>
      <h2 className="kp-bas">Riskli tarlalara uyarı</h2>
      <p className="kp-ikincil kp-kucuk">Her çiftçiye kendi tarlasının riski ve önerisi gider; notun mesajın sonuna eklenir. Telegram'ı bağlı olmayan çiftçiye mesaj gitmez, uyarı yine de rapora kaydedilir.</p>
      <div className="kp-liste">
        {adaylar.map((t) => (
          <label key={t.id} className="kp-satir kp-secim">
            <input type="checkbox" checked={secim.has(t.id)} onChange={() => degistir(t.id)} />
            <span>
              <b>{t.ad || 'Tarla'} · {ciftciAdi(t.ciftciler)}</b>
              <small className="kp-ozet">{metin(t)}</small>
              {!t.ciftciler?.telegram_chat && <small>Telegram bağlı değil</small>}
            </span>
            <Rozet r={riskler[t.id]} />
          </label>
        ))}
      </div>
      <label className="kp-alan kp-ust-bosluk"><span>Mühendis notu <i>(isteğe bağlı)</i></span>
        <textarea rows={3} maxLength={500} value={not} onChange={(e) => setNot(e.target.value)} placeholder="Örn. Bu gece rüzgâr makinelerini 02:00'de çalıştırın. Sorunuz olursa arayın." />
      </label>
      {durum && <p className={`kp-mesaj ${durum.tur}`}>{durum.metin}</p>}
      <button className="kp-dugme kp-genis" disabled={calisiyor || !secilen.length} onClick={gonder}>
        {calisiyor ? 'Gönderiliyor…' : `${secilen.length} tarlaya gönder (${telegramli} çiftçinin Telegram'ı bağlı)`}
      </button>
    </div>
  )
}

// ---------- Tarla detayı ----------
function TarlaDetay({ sb, t, r, tekTarla, ekip, muhendis, yonetici, onAtandi, onGeri }) {
  const c = t.ciftciler
  const p = r?.profil || gecerliProfil(t.profil)
  const [atamaHata, setAtamaHata] = useState(null)
  const ata = async (m) => {
    setAtamaHata(null)
    const { error } = await sb.rpc('muhendis_ata', { p_ciftci: t.ciftci_id, p_muhendis: m || null })
    if (error) return setAtamaHata(error.message)
    onAtandi()
  }
  // Sadece bu tarlanın uyarıları; tarla kimliği olmayan eski kayıt ancak çiftçinin tek tarlası varsa bunundur
  const gecmis = (c?.uyari_gecmisi || []).filter((x) => (x.tarla ? x.tarla === t.id : tekTarla) && x.seviye !== 'dusuk').reverse().slice(0, 12)
  const defter = (c?.defter || []).slice(0, 10)

  return (
    <div className="kp-detay">
      <button className="kp-metin kp-geri" onClick={onGeri}>‹ Tüm tarlalar</button>
      <div className="kp-detay-bas">
        <h2 className="kp-bas">{t.ad || 'Tarla'}</h2>
        <Rozet r={r} />
      </div>

      <dl className="kp-bilgi">
        <dt>Yeri</dt>
        <dd>{yerAdi(t) || (t.adresDurum === 'araniyor' ? 'Adres bulunuyor…' : 'Adres bulunamadı')}{t.adresDurum === 'konumdan' && <small>Konumdan bulundu · © OpenStreetMap</small>}</dd>
        <dt>Alanı</dt><dd>{alanYaz(t)}</dd>
        {t.ada !== undefined && <><dt>Ada / parsel</dt><dd>{t.ada || t.parsel ? `${t.ada || '—'} / ${t.parsel || '—'}` : 'Çiftçi yazmamış'}</dd></>}
        <dt>Ürün</dt><dd>{urunSatiri(r, t)}</dd>
        {p && <><dt>Sulama</dt><dd>{SULAMA[p.sulama] || '—'}</dd></>}
        {p && <><dt>Don ekipmanı</dt><dd>{EKIPMAN[p.ekipman] || '—'}</dd></>}
        {r?.anlik != null && <><dt>Şu an</dt><dd>{Math.round(r.anlik)} °C</dd></>}
      </dl>
      <a className="kp-dugme ikincil kp-genis kp-yol" target="_blank" rel="noreferrer"
        href={`https://www.google.com/maps/dir/?api=1&destination=${t.merkez[0]},${t.merkez[1]}`}>Yol tarifi al</a>

      <div className="kp-kisi">
        <span className="pp-avatar kucuk">{(c?.ad || '?')[0].toLocaleUpperCase('tr-TR')}</span>
        <span><b>{ciftciAdi(c)}</b><small>{c?.telefon || 'Telefon girilmemiş'} · Telegram {c?.telegram_chat ? 'bağlı' : 'bağlı değil'}</small></span>
        {c?.telefon && <a className="kp-dugme kucuk" href={`tel:${c.telefon.replace(/\s/g, '')}`}>Ara</a>}
      </div>

      <dl className="kp-bilgi">
        <dt>Mühendis</dt>
        <dd>
          {yonetici ? (
            <select className="kp-sec" value={muhendis || ''} onChange={(e) => ata(e.target.value)}>
              <option value="">Atanmadı</option>
              {ekip.map((u) => <option key={u.kullanici_id} value={u.kullanici_id}>{u.eposta || 'Ekip üyesi'}</option>)}
            </select>
          ) : (ekip.find((u) => u.kullanici_id === muhendis)?.eposta || 'Atanmadı')}
        </dd>
        <dt>Son güncelleme</dt><dd>{new Date(t.guncellendi).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</dd>
      </dl>
      {atamaHata && <p className="kp-mesaj hata">{atamaHata}</p>}

      <h3>Riskler</h3>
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

      <h3>Bitki sağlığı (NDVI)</h3>
      <Ndvi uydu={t.uydu} />

      <h3>Uyarı geçmişi</h3>
      {gecmis.length ? (
        <div className="kp-kutu">
          {gecmis.map((x, i) => (
            <div key={i} className="kp-gecmis-satir">
              <i className="kp-nokta" style={{ background: RENK[x.seviye] || '#c7c7cc' }} />
              <span><b>{gunYaz(x.gun)} · {x.ad}: {x.seviyeAdi || SEVIYE_ADI[x.seviye]}</b><small>{x.ozet}</small></span>
            </div>
          ))}
        </div>
      ) : <p className="kp-ikincil kp-kucuk">Kayıtlı "dikkat" ya da üstü uyarı yok. Çiftçi uygulamayı açtıkça her gün kaydedilir.</p>}

      <h3>Tarla defteri</h3>
      {defter.length ? (
        <div className="kp-kutu">
          {defter.map((d) => (
            <div key={d.id} className="kp-gecmis-satir">
              <span className="kp-simge">{DEFTER_SIMGE[d.tur] || '📝'}</span>
              <span><b>{gunYaz(d.tarih)} · {DEFTER_TUR[d.tur] || 'Not'}</b>{d.not && <small>{d.not}</small>}</span>
            </div>
          ))}
        </div>
      ) : <p className="kp-ikincil kp-kucuk">Çiftçi henüz deftere bir şey yazmamış.</p>}
    </div>
  )
}

// NDVI: son değer, 4 haftalık değişim ve küçük bir çizgi (tek seri, tek renk)
function Ndvi({ uydu }) {
  const seri = uydu?.seri || []
  if (!uydu || !seri.length) return <p className="kp-ikincil kp-kucuk">Uydu analizi yok. Çiftçi tarlasını uygulamada açınca gelir.</p>
  const son = uydu.ndvi?.ort ?? seri.at(-1).ortalama
  const e = uydu.egilim
  const W = 360, H = 70, P = 6
  const min = Math.min(0, ...seri.map((s) => s.ortalama)), max = Math.max(1, ...seri.map((s) => s.ortalama))
  const x = (i) => P + (seri.length === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (seri.length - 1))
  const y = (v) => H - P - ((v - min) / (max - min)) * (H - 2 * P)
  const iki = (v) => v.toLocaleString('tr-TR', { maximumFractionDigits: 2 })
  return (
    <div className="kp-kutu">
      <div className="kp-ndvi-ust">
        <div><b>{iki(son)}</b><span>son değer</span></div>
        {e && <div><b className={e.degisim < -0.05 ? 'dusus' : ''}>{e.degisim >= 0 ? '+' : ''}{iki(e.degisim)}</b><span>{e.gun} günde değişim</span></div>}
        {uydu.ndvi?.zayif && <div><b className="dusus">{uydu.ndvi.zayif.ad}</b><span>tarafı zayıf</span></div>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="kp-cizgi" role="img" aria-label="NDVI zaman serisi">
        <line x1={P} x2={W - P} y1={y(0.5)} y2={y(0.5)} className="kp-izgara" />
        <polyline points={seri.map((s, i) => `${x(i)},${y(s.ortalama)}`).join(' ')} />
        {seri.map((s, i) => (
          <circle key={i} cx={x(i)} cy={y(s.ortalama)} r={i === seri.length - 1 ? 4 : 2.5}>
            <title>{`${gunYaz(s.tarih)}: NDVI ${iki(s.ortalama)}`}</title>
          </circle>
        ))}
      </svg>
      <small className="kp-ikincil">Kesikli çizgi 0,5. 0 çıplak toprak, 0,8 ve üstü çok sağlıklı bitki. Contains modified Copernicus Sentinel data {new Date(uydu.guncellendi || Date.now()).getFullYear()}.</small>
    </div>
  )
}

// ---------- Rapor ----------
function Rapor({ tarlalar, riskler, bildirimler, ozet }) {
  const urunler = useMemo(() => {
    const m = new Map()
    for (const t of tarlalar) {
      const p = gecerliProfil(t.profil)
      const ad = p ? urunBilgisi(p).ad : 'Girilmemiş'
      const x = m.get(ad) || { ad, donum: 0, tarla: 0 }
      x.donum += tarlaDonum(t); x.tarla++
      m.set(ad, x)
    }
    return [...m.values()].sort((a, b) => b.donum - a.donum)
  }, [tarlalar])
  const bolgeler = useMemo(() => {
    const m = new Map()
    for (const t of tarlalar) {
      const ad = [t.ilce, t.il].filter(Boolean).join(', ') || 'Konumu yazılmamış'
      const x = m.get(ad) || { ad, tarla: 0, donum: 0, riskli: 0 }
      x.tarla++; x.donum += tarlaDonum(t)
      if (riskli(riskler[t.id]?.oncelikli?.seviye)) x.riskli++
      m.set(ad, x)
    }
    return [...m.values()].sort((a, b) => b.riskli - a.riskli || b.tarla - a.tarla)
  }, [tarlalar, riskler])
  const uyarilar = useMemo(() => bildirimler.map((b) => ({ ...b, ...onlemAlanlar(b, tarlalar) })), [bildirimler, tarlalar])
  const ulasan = bildirimler.reduce((a, b) => a + b.ulasan, 0)
  const uyarilan = uyarilar.reduce((a, b) => a + b.ciftci, 0)
  const onlem = uyarilar.reduce((a, b) => a + b.onlem, 0)
  const enCok = Math.max(1, ...urunler.map((u) => u.donum))
  const ska = useMemo(() => ska12(tarlalar), [tarlalar])

  return (
    <div className="kp-rapor">
      <div className="kp-sayilar">
        <div><b>{ozet.ciftci}</b><span>bağlı çiftçi</span></div>
        <div><b>{sayi(ozet.donum)}</b><span>dönüm takipte</span></div>
        <div><b>{bildirimler.length}</b><span>gönderilen uyarı</span></div>
        <div><b>{ulasan}</b><span>Telegram'dan ulaşan</span></div>
      </div>
      {uyarilan > 0 && (
        <p className="kp-uyari yesil">Uyarı alan {uyarilan} çiftçiden <b>{onlem}</b> tanesi sonrasında tarla defterine işlem yazdı (sulama, ilaçlama, gübre ya da not).</p>
      )}

      <h3>SKA 12 katkısı <span className="kp-ikincil">(sorumlu üretim, son 12 ay)</span></h3>
      <div className="kp-sayilar">
        <div><b>{ska.erteleme}</b><span>yağmur yüzünden ertelenen sulama</span></div>
        <div><b>{sayi(donum(ska.alan), 1)}</b><span>dönüm tarlada sulama yağmura bırakıldı</span></div>
        <div><b>{onlem}</b><span>uyarı sonrası alınan önlem</span></div>
        <div><b>{ska.ilac} / {ska.gubre}</b><span>deftere yazılan ilaçlama / gübre</span></div>
      </div>
      <p className="kp-kaynak">BM Sürdürülebilir Kalkınma Amacı 12: su tasarrufu (12.2), don ve hastalık kaybını önleme (12.3), ilaç ve gübre kaydı (12.4). Sayıların hepsi gerçek kayıttır: çiftçilerin uyarı geçmişi, tarla defteri ve haritadan ölçülen tarla alanı. Tahmini değer kullanılmaz.</p>

      <h3>Ürün dağılımı <span className="kp-ikincil">(dönüm)</span></h3>
      <div className="kp-kutu">
        {urunler.length ? urunler.map((u) => (
          <div key={u.ad} className="kp-cubuk" title={`${u.ad}: ${sayi(u.donum, 1)} dönüm, ${u.tarla} tarla`}>
            <span>{u.ad}</span>
            <div><i style={{ width: `${(u.donum / enCok) * 100}%` }} /></div>
            <b>{sayi(u.donum, 1)}</b>
          </div>
        )) : <p className="kp-ikincil kp-kucuk">Henüz tarla yok.</p>}
      </div>

      <h3>Bölgelere göre</h3>
      <table className="kp-tablo">
        <thead><tr><th>Bölge</th><th>Tarla</th><th>Dönüm</th><th>Riskli</th></tr></thead>
        <tbody>
          {bolgeler.map((b) => (
            <tr key={b.ad}><td>{b.ad}</td><td>{b.tarla}</td><td>{sayi(b.donum, 1)}</td><td className={b.riskli ? 'kirmizi' : ''}>{b.riskli}</td></tr>
          ))}
        </tbody>
      </table>

      <h3>Gönderilen uyarılar</h3>
      {uyarilar.length ? (
        <div className="kp-kutu">
          {uyarilar.map((b) => (
            <div key={b.id} className="kp-gecmis-satir">
              <span className="kp-simge">📢</span>
              <span>
                <b>{new Date(b.tarih).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })} · {b.hedef} tarla</b>
                <small>Telegram'dan {b.ulasan} çiftçiye ulaştı · {b.onlem}/{b.ciftci} çiftçi sonrasında işlem yazdı</small>
                {b.not_metni && <small>Not: {b.not_metni}</small>}
              </span>
            </div>
          ))}
        </div>
      ) : <p className="kp-ikincil kp-kucuk">Henüz uyarı gönderilmedi. Tarlalar sekmesinde riskli tarla olunca "Telegram uyarısı gönder" düğmesi çıkar.</p>}
      <p className="kp-kaynak">Yönetime ya da sigortaya gösterilebilecek sezon özeti. "İşlem yazdı" bilgisi çiftçinin uygulamadaki tarla defterinden gelir.</p>
    </div>
  )
}

// ---------- Ekip ----------
function Ekip({ kurum, ekip, baglantilar, yonetici, uid }) {
  const say = (id) => baglantilar.filter((b) => b.muhendis_id === id).length
  const atanmamis = baglantilar.filter((b) => !b.muhendis_id).length
  return (
    <div>
      {yonetici && (
        <KodKutusu baslik="Mühendis ekip kodu" kod={kurum.ekip_kodu}
          aciklama="Mühendis #kurum sayfasında e-postayla hesap açar ve 'Ekibe katıl' bölümüne bu kodu yazar. Bu kodu çiftçilerle paylaşma." />
      )}
      <h3>Ekip ({ekip.length})</h3>
      <div className="kp-kutu">
        {ekip.map((u) => (
          <div key={u.kullanici_id} className="kp-gecmis-satir">
            <span className="pp-avatar kucuk">{(u.eposta || '?')[0].toLocaleUpperCase('tr-TR')}</span>
            <span><b>{u.eposta || 'Ekip üyesi'}{u.kullanici_id === uid ? ' (sen)' : ''}</b><small>{u.rol === 'yonetici' ? 'Yönetici' : 'Mühendis'} · {say(u.kullanici_id)} çiftçi atanmış</small></span>
          </div>
        ))}
      </div>
      <p className="kp-ikincil kp-kucuk">{atanmamis} çiftçi henüz bir mühendise atanmamış. {yonetici ? 'Atamak için Tarlalar sekmesinde bir tarlaya dokun, "Mühendis" satırından seç.' : 'Atamayı kurum yöneticisi yapar.'}</p>
    </div>
  )
}

// ---------- Harita ----------
// Haritadaki yazılar çiftçiden gelir: HTML olarak değil, düz metin olarak eklenir
const metinKutu = (etiket, sinif, metin) => {
  const e = document.createElement(etiket)
  if (sinif) e.className = sinif
  e.textContent = metin
  return e
}
function haritaOzeti(t, r) {
  const k = metinKutu('div', 'kp-balon', '')
  k.append(metinKutu('b', '', `${t.ad || 'Tarla'} · ${ciftciAdi(t.ciftciler)}`))
  for (const x of [yerAdi(t), alanYaz(t), urunSatiri(r, t)]) if (x) k.append(metinKutu('span', '', x))
  const o = r?.oncelikli
  if (o) {
    const e = metinKutu('em', 'kp-rozet', `${o.ad}: ${o.seviyeAdi || SEVIYE_ADI[o.seviye]}`)
    e.style.setProperty('--renk', RENK[o.seviye])
    k.append(e)
  }
  return k
}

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
    // Telefonda harita gizlenip açılınca ya da ekran dönünce boyutunu yeniden ölç
    const g = new ResizeObserver(() => h.invalidateSize())
    g.observe(kutu.current)
    return () => { g.disconnect(); h.remove() }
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
      if (t.id !== secili) p.bindTooltip(metinKutu('span', '', `${t.ad || 'Tarla'} · ${ciftciAdi(t.ciftciler)}`))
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
    // Üstte, tarla özeti balonuna yer bırak
    if (p) harita.current.fitBounds(p.getBounds(), { paddingTopLeft: [40, 160], paddingBottomRight: [40, 30], maxZoom: 17 })
  }, [secili])

  // Seçilen tarlanın üstünde kısa özet; risk ya da adres gelince yenilenir
  const s = tarlalar.find((t) => t.id === secili)
  useEffect(() => {
    if (!s) return
    const b = L.latLngBounds(s.noktalar.map(([lon, lat]) => [lat, lon]))
    const balon = L.popup({ autoPan: false, closeOnClick: false, autoClose: false, maxWidth: 260 })
      .setLatLng([b.getNorth(), b.getCenter().lng]).setContent(haritaOzeti(s, riskler[s.id])).openOn(harita.current)
    return () => { balon.remove() }
  }, [s, riskler[secili]])

  return <div className="kp-harita" ref={kutu} />
}
