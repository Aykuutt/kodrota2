import { useEffect, useState } from 'react'
import { urunBilgisi, SULAMA, EKIPMAN } from './urunler.js'
import { SEVIYE_ADI } from './risk.js'
import {
  alanHesapla, donum, adresBul, bildirimOku, bildirimYaz, muhendisOku, muhendisYaz,
  defterOku, defterYaz, DEFTER_TUR, DEFTER_SIMGE, gecmisOku, geriBildirimOku, hepsiniSil,
} from './hesap.js'

// Sağ üstteki profil düğmesinden açılan yan panel.
// Alt sayfalar: Hesabım, Tarlam (parsel bilgileri), Bildirimler ve izinler, Mühendisim,
// Tarla defteri, Uyarı geçmişi, Yardım. En altta Çıkış yap.

const sayi = (v, b = 0) => v.toLocaleString('tr-TR', { maximumFractionDigits: b })
const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
const tarihYaz = (t) => { const [y, a, g] = t.split('-').map(Number); return `${g} ${AYLAR[a - 1]} ${y}` }
const SIRA = { kritik: 0, yuksek: 1, orta: 2, bilgi: 2.5, dusuk: 3 }

export function basHarfler(hesap) {
  const s = [hesap?.ad, hesap?.soyad].filter(Boolean).map((x) => x.trim()[0]?.toLocaleUpperCase('tr-TR')).join('')
  return s || '👤'
}

function Anahtar({ acik, onDegis, etiket, alt }) {
  return (
    <label className="pp-satir pp-anahtar-satir">
      <span><b>{etiket}</b>{alt && <small>{alt}</small>}</span>
      <input type="checkbox" checked={!!acik} onChange={(e) => onDegis(e.target.checked)} />
      <i className="pp-anahtar" />
    </label>
  )
}

function Alan({ etiket, ...p }) {
  return (
    <label className="pp-alan">
      <span>{etiket}</span>
      <input {...p} />
    </label>
  )
}

// ---------- Alt sayfalar ----------
function Hesabim({ hesap, setHesap, onSil }) {
  const [h, setH] = useState(hesap)
  const degis = (x) => { const y = { ...h, ...x }; setH(y); setHesap(y) }
  return (
    <>
      <div className="pp-grup">
        <Alan etiket="Ad" value={h.ad} onChange={(e) => degis({ ad: e.target.value.slice(0, 40) })} placeholder="Örn. Yusuf" autoComplete="given-name" />
        <Alan etiket="Soyad" value={h.soyad} onChange={(e) => degis({ soyad: e.target.value.slice(0, 40) })} placeholder="Örn. Erim" autoComplete="family-name" />
        <Alan etiket="Telefon" type="tel" value={h.telefon} onChange={(e) => degis({ telefon: e.target.value.replace(/[^\d +]/g, '').slice(0, 16) })} placeholder="05xx xxx xx xx" autoComplete="tel" />
      </div>
      <h4 className="pp-ara-baslik">Telegram</h4>
      <div className="pp-grup">
        <div className="pp-satir">
          <span><b>Telegram botu</b><small>Uyarıları Telegram'dan sesli mesajla alacaksın.</small></span>
          <em className="pp-etiket">Yakında</em>
        </div>
      </div>
      <h4 className="pp-ara-baslik">Kolay kullanım</h4>
      <div className="pp-grup">
        <Anahtar etiket="Büyük yazı" alt="Ekrandaki yazıları büyütür." acik={h.yaziBuyuk} onDegis={(v) => degis({ yaziBuyuk: v })} />
        <Anahtar etiket="Sesli dinle düğmesi" alt="Ajanın söylediklerini sesli okur." acik={h.sesli} onDegis={(v) => degis({ sesli: v })} />
      </div>
      <button className="pp-tehlike" onClick={() => { if (confirm('Bu cihazdaki hesap, tarla ve defter kayıtların silinsin mi?')) onSil() }}>Bu cihazdaki kayıtlarımı sil</button>
      <p className="pp-not">Demo sürümünde bilgilerin sadece bu cihazda saklanır; hiçbir sunucuya gönderilmez.</p>
    </>
  )
}

function Tarlam({ tarla, setTarla, profil, onProfil, onTarlaDegistir }) {
  const [t, setT] = useState(tarla)
  const [bilgi, setBilgi] = useState('')
  const degis = (x) => { const y = { ...t, ...x }; setT(y); setTarla(y) }
  const alan = t.alanM2 ?? alanHesapla(t.noktalar)
  const urun = urunBilgisi(profil)

  const konumdanDoldur = async () => {
    setBilgi('Adres bulunuyor…')
    try {
      const a = await adresBul(t.merkez[0], t.merkez[1])
      degis(a)
      setBilgi(a.il ? '' : 'Adres bulunamadı; elle yazabilirsin.')
    } catch {
      setBilgi('Adres bulunamadı; elle yazabilirsin.')
    }
  }
  useEffect(() => { if (!t.ilce && t.merkez) konumdanDoldur() }, [])

  return (
    <>
      <h4 className="pp-ara-baslik">Genel bilgiler</h4>
      <div className="pp-grup">
        <Alan etiket="Tarlanın adı" value={t.ad || ''} onChange={(e) => degis({ ad: e.target.value.slice(0, 40) })} placeholder="Örn. Alt bahçe" />
        <div className="pp-satir">
          <span><b>Alan</b><small>Haritada seçtiğin sınırdan hesaplandı.</small></span>
          <strong className="pp-deger">{sayi(alan)} m²<small>{sayi(donum(alan), 1)} dönüm</small></strong>
        </div>
      </div>

      <h4 className="pp-ara-baslik">Parsel bilgileri</h4>
      <div className="pp-grup">
        <Alan etiket="İl" value={t.il || ''} onChange={(e) => degis({ il: e.target.value.slice(0, 40) })} />
        <Alan etiket="İlçe" value={t.ilce || ''} onChange={(e) => degis({ ilce: e.target.value.slice(0, 40) })} />
        <Alan etiket="Mahalle / köy" value={t.mahalle || ''} onChange={(e) => degis({ mahalle: e.target.value.slice(0, 60) })} />
        <div className="pp-iki">
          <Alan etiket="Ada no" inputMode="numeric" value={t.ada || ''} onChange={(e) => degis({ ada: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="—" />
          <Alan etiket="Parsel no" inputMode="numeric" value={t.parsel || ''} onChange={(e) => degis({ parsel: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="—" />
        </div>
      </div>
      <p className="pp-not">
        {bilgi || 'İl, ilçe ve mahalle tarlanın konumundan otomatik dolduruldu, değiştirebilirsin. Ada ve parsel numarasını tapundan ya da e-Devlet’ten bakıp yazabilirsin.'}
        {' '}<button className="ap-metin" onClick={konumdanDoldur}>Konumdan yeniden doldur</button>
      </p>

      <h4 className="pp-ara-baslik">Ürün ve tarla</h4>
      <div className="pp-grup">
        <button className="pp-satir pp-tik" onClick={onProfil}>
          <span><b>{urun.ad} · {urun.donemler[profil.donem].ad}</b><small>{SULAMA[profil.sulama]} sulama · Dona karşı: {EKIPMAN[profil.ekipman].toLocaleLowerCase('tr-TR')}</small></span>
          <i className="pp-ok">›</i>
        </button>
      </div>
      <button className="pp-ikincil-dugme" onClick={onTarlaDegistir}>Tarlayı haritada yeniden seç</button>
    </>
  )
}

function Bildirimler() {
  const [b, setB] = useState(bildirimOku)
  const degis = (x) => { const y = { ...b, ...x }; setB(y); bildirimYaz(y) }
  const konumIzni = (v) => {
    if (!v) return degis({ konum: false })
    if (!navigator.geolocation) return degis({ konum: false })
    navigator.geolocation.getCurrentPosition(() => degis({ konum: true }), () => degis({ konum: false }))
  }
  return (
    <>
      <p className="pp-not ust">Telegram botu hazır olunca uyarılar bu ayarlara göre gönderilecek.</p>
      <h4 className="pp-ara-baslik">Nereden haber verelim?</h4>
      <div className="pp-grup">
        <Anahtar etiket="Telegram" alt="Yazılı ve sesli mesaj" acik={b.kanal.telegram} onDegis={(v) => degis({ kanal: { ...b.kanal, telegram: v } })} />
        <Anahtar etiket="SMS" alt="İnternet yokken de ulaşır" acik={b.kanal.sms} onDegis={(v) => degis({ kanal: { ...b.kanal, sms: v } })} />
        <Anahtar etiket="Sesli arama" alt="Sadece don gecelerinde" acik={b.kanal.arama} onDegis={(v) => degis({ kanal: { ...b.kanal, arama: v } })} />
      </div>
      <h4 className="pp-ara-baslik">Hangi konularda?</h4>
      <div className="pp-grup">
        {[['don', 'Don'], ['hastalik', 'Hastalık'], ['yagmur', 'Yağmur'], ['sulama', 'Sulama']].map(([id, ad]) => (
          <Anahtar key={id} etiket={ad} acik={b.riskler[id]} onDegis={(v) => degis({ riskler: { ...b.riskler, [id]: v } })} />
        ))}
      </div>
      <h4 className="pp-ara-baslik">Ne zaman?</h4>
      <div className="ap-segment">
        <button className={b.esik === 'yuksek' ? 'on' : ''} onClick={() => degis({ esik: 'yuksek' })}>Sadece risk varsa</button>
        <button className={b.esik === 'hepsi' ? 'on' : ''} onClick={() => degis({ esik: 'hepsi' })}>Her gün</button>
      </div>
      <div className="pp-grup">
        <Anahtar etiket="Sabah özeti" alt="Her sabah 07:00'de tarlanın durumu" acik={b.sabahOzeti} onDegis={(v) => degis({ sabahOzeti: v })} />
        <Anahtar etiket="Sessiz saatler" alt={b.sessiz.acik ? `${b.sessiz.bas} – ${b.sessiz.bit}` : 'Kapalı'} acik={b.sessiz.acik} onDegis={(v) => degis({ sessiz: { ...b.sessiz, acik: v } })} />
        {b.sessiz.acik && (
          <>
            <div className="pp-iki">
              <Alan etiket="Başlangıç" type="time" value={b.sessiz.bas} onChange={(e) => degis({ sessiz: { ...b.sessiz, bas: e.target.value } })} />
              <Alan etiket="Bitiş" type="time" value={b.sessiz.bit} onChange={(e) => degis({ sessiz: { ...b.sessiz, bit: e.target.value } })} />
            </div>
            <Anahtar etiket="Don uyarısı sessiz saatte de gelsin" alt="Don genelde gece gelir; önerilir." acik={b.sessiz.donIstisna} onDegis={(v) => degis({ sessiz: { ...b.sessiz, donIstisna: v } })} />
          </>
        )}
      </div>
      <h4 className="pp-ara-baslik">İzinler</h4>
      <div className="pp-grup">
        <Anahtar etiket="Konum" alt="Tarlanı bulmak için kullanılır." acik={b.konum} onDegis={konumIzni} />
        <Anahtar etiket="Tarla verimi mühendisimle paylaş" alt="Bağlı ziraat mühendisin riskleri görebilir." acik={b.muhendisPaylas} onDegis={(v) => degis({ muhendisPaylas: v })} />
        <Anahtar etiket="Kişisel verilerin işlenmesine onay (KVKK)" alt="Tarla konumu ve iletişim bilgisi sadece uyarı göndermek için kullanılır." acik={b.kvkk} onDegis={(v) => degis({ kvkk: v })} />
      </div>
    </>
  )
}

function Muhendisim() {
  const [m, setM] = useState(muhendisOku)
  const [f, setF] = useState({ kod: '', ad: '', kurum: '', telefon: '' })
  if (m) {
    return (
      <>
        <div className="pp-grup">
          <div className="pp-kisi">
            <span className="pp-avatar kucuk">{(m.ad || '?')[0].toLocaleUpperCase('tr-TR')}</span>
            <span><b>{m.ad || 'Ziraat mühendisi'}</b><small>{m.kurum || 'Kurum belirtilmedi'}</small></span>
          </div>
          {m.telefon && <a className="pp-satir pp-tik" href={`tel:${m.telefon}`}><span><b>Ara</b><small>{m.telefon}</small></span><i className="pp-ok">›</i></a>}
        </div>
        <p className="pp-not">Ziraat mühendisi paneli hazır olunca mühendisin, paylaşım iznin açıksa tarlanın risklerini görebilecek.</p>
        <button className="pp-tehlike" onClick={() => { muhendisYaz(null); setM(null) }}>Bağlantıyı kaldır</button>
      </>
    )
  }
  const bagla = (e) => {
    e.preventDefault()
    if (!f.ad.trim() && !f.kod.trim()) return
    const y = { ...f, ad: f.ad.trim(), kurum: f.kurum.trim(), baglanma: new Date().toISOString() }
    muhendisYaz(y)
    setM(y)
  }
  return (
    <form onSubmit={bagla}>
      <p className="pp-not ust">Ziraat mühendisin ya da kooperatifin sana bir davet kodu verdiyse buraya yaz. Kod yoksa bilgilerini elle ekleyebilirsin.</p>
      <div className="pp-grup">
        <Alan etiket="Davet kodu" value={f.kod} onChange={(e) => setF({ ...f, kod: e.target.value.toLocaleUpperCase('tr-TR').slice(0, 12) })} placeholder="Örn. TARLA-4821" />
      </div>
      <h4 className="pp-ara-baslik">ya da elle ekle</h4>
      <div className="pp-grup">
        <Alan etiket="Ad soyad" value={f.ad} onChange={(e) => setF({ ...f, ad: e.target.value.slice(0, 60) })} />
        <Alan etiket="Kurum / kooperatif" value={f.kurum} onChange={(e) => setF({ ...f, kurum: e.target.value.slice(0, 60) })} />
        <Alan etiket="Telefon" type="tel" value={f.telefon} onChange={(e) => setF({ ...f, telefon: e.target.value.replace(/[^\d +]/g, '').slice(0, 16) })} />
      </div>
      <button className="ap-dugme" type="submit" disabled={!f.ad.trim() && !f.kod.trim()}>Bağlan</button>
    </form>
  )
}

function Defter({ onSonSulama }) {
  const bugun = new Date().toISOString().slice(0, 10)
  const [liste, setListe] = useState(defterOku)
  const [f, setF] = useState({ tur: 'sulama', tarih: bugun, not: '' })
  const ekle = (e) => {
    e.preventDefault()
    const y = [{ id: Date.now(), ...f, not: f.not.trim().slice(0, 200) }, ...liste]
    setListe(y); defterYaz(y)
    if (f.tur === 'sulama') onSonSulama(f.tarih)
    setF({ ...f, not: '' })
  }
  const sil = (id) => { const y = liste.filter((x) => x.id !== id); setListe(y); defterYaz(y) }
  const sirali = [...liste].sort((a, b) => b.tarih.localeCompare(a.tarih) || b.id - a.id)
  return (
    <>
      <form className="pp-grup pp-defter-form" onSubmit={ekle}>
        <div className="ap-secenekler">
          {Object.entries(DEFTER_TUR).map(([id, ad]) => (
            <button key={id} type="button" className={f.tur === id ? 'on' : ''} onClick={() => setF({ ...f, tur: id })}>{DEFTER_SIMGE[id]} {ad}</button>
          ))}
        </div>
        <Alan etiket="Tarih" type="date" value={f.tarih} max={bugun} onChange={(e) => setF({ ...f, tarih: e.target.value })} />
        <Alan etiket="Not (isteğe bağlı)" value={f.not} onChange={(e) => setF({ ...f, not: e.target.value })} placeholder={f.tur === 'ilac' ? 'Örn. Karaleke için bakırlı ilaç' : 'Örn. Alt bahçe'} />
        <button className="ap-dugme" type="submit">Deftere ekle</button>
      </form>
      <p className="pp-not">Sulama kaydı eklediğinde ajan sulama önerisini buna göre yapar.</p>
      {sirali.length === 0 ? (
        <p className="pp-bos">Henüz kayıt yok. Suladığında, ilaç attığında ya da hasat ettiğinde buraya yaz.</p>
      ) : (
        <div className="pp-grup">
          {sirali.map((x) => (
            <div key={x.id} className="pp-satir pp-kayit">
              <span><b>{DEFTER_SIMGE[x.tur]} {DEFTER_TUR[x.tur]}</b><small>{tarihYaz(x.tarih)}{x.not ? ` · ${x.not}` : ''}</small></span>
              <button className="pp-sil" onClick={() => sil(x.id)} aria-label="Kaydı sil">✕</button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Gecmis() {
  const gecmis = gecmisOku()
  const oylar = geriBildirimOku()
  const evet = oylar.filter((o) => o.oy === 'evet').length
  const hayir = oylar.filter((o) => o.oy === 'hayir').length
  const gunler = Object.values(gecmis.reduce((acc, x) => { (acc[x.gun] ||= []).push(x); return acc }, {}))
    .map((l) => [...l].sort((a, b) => SIRA[a.seviye] - SIRA[b.seviye])[0])
    .sort((a, b) => b.gun.localeCompare(a.gun))
  return (
    <>
      <div className="pp-isabet">
        <b>{evet + hayir ? `%${Math.round((evet / (evet + hayir)) * 100)}` : '—'}</b>
        <span>{evet + hayir ? `Verdiğin ${evet + hayir} cevabın ${evet} tanesinde bilgi işine yaradı.` : 'Uyarıların altındaki 👍 / 👎 ile cevap verdikçe ajanın ne kadar işe yaradığı burada görünecek.'}</span>
      </div>
      {gunler.length === 0 ? (
        <p className="pp-bos">Henüz geçmiş yok. Tarlana her baktığında o günün durumu buraya kaydedilir.</p>
      ) : (
        <div className="pp-grup">
          {gunler.map((x) => (
            <div key={x.gun} className={`pp-satir pp-gecmis ${x.seviye}`}>
              <span><b>{tarihYaz(x.gun)} · {x.ad}</b><small>{x.ozet}</small></span>
              <em className="pp-seviye">{x.seviyeAdi || SEVIYE_ADI[x.seviye]}</em>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Yardim() {
  const sorular = [
    ['Tarla Ajanı nasıl çalışır?', 'Tarlanın konumu için canlı hava tahminini (Open-Meteo), uydudan bitki sağlığını (Copernicus Sentinel-2) ve arazi yüksekliğini birleştirir. Ürününe ve dönemine göre don, hastalık, yağmur ve sulama risklerini hesaplar.'],
    ['Don riskini nasıl hesaplıyorsunuz?', 'MGM Zirai Don Uyarı Sistemi’ndeki yöntemle: tahmin edilen en düşük sıcaklığı, ürününün o dönemdeki kritik sıcaklığıyla karşılaştırırız. Açık ve rüzgârsız gecelerde ve çukur arazide bitki seviyesini daha soğuk hesaplarız. Riskler sekmesinde her adımı görebilirsin.'],
    ['“Ne kadar eminim” ne demek?', 'Tahminin ne kadar ileride olduğuna ve eşiğe ne kadar yakın olduğuna bakarız. Yarın için tahmin, 4 gün sonrası için tahminden daha güvenilirdir.'],
    ['Bilgilerim nerede saklanıyor?', 'Demo sürümünde her şey sadece bu cihazda saklanır. Hesabım bölümünden tümünü silebilirsin.'],
    ['Uyarı yanlış çıkarsa?', 'Uyarının altındaki 👎 düğmesine bas. Bu cevaplar uyarıların isabetini ölçmemizi ve iyileştirmemizi sağlar.'],
  ]
  return (
    <>
      <div className="pp-grup">
        {sorular.map(([s, c]) => (
          <details key={s} className="pp-sss">
            <summary>{s}</summary>
            <p>{c}</p>
          </details>
        ))}
      </div>
      <p className="pp-not">Kaynaklar: Open-Meteo.com (CC BY 4.0), Copernicus Sentinel-2, Copernicus DEM GLO-30, MGM Zirai Don Uyarı Sistemi, Washington State University kritik sıcaklık tabloları.</p>
    </>
  )
}

// ---------- Ana panel ----------
const SAYFALAR = {
  hesap: 'Hesabım', tarla: 'Tarlam', bildirim: 'Bildirimler ve izinler', muhendis: 'Mühendisim',
  defter: 'Tarla defteri', gecmis: 'Uyarı geçmişi', yardim: 'Yardım',
}

export default function ProfilPaneli({ hesap, setHesap, tarla, setTarla, profil, onProfil, onTarlaDegistir, onTarlalarim, onSonSulama, onCikis, onKapat }) {
  const [sayfa, setSayfa] = useState(null)
  const urun = urunBilgisi(profil)
  const alan = tarla ? (tarla.alanM2 ?? alanHesapla(tarla.noktalar)) : 0
  const m = muhendisOku()
  const defterSay = defterOku().length
  const b = bildirimOku()
  const acikKanal = [b.kanal.telegram && 'Telegram', b.kanal.sms && 'SMS', b.kanal.arama && 'Arama'].filter(Boolean).join(', ') || 'Kapalı'

  useEffect(() => {
    const tus = (e) => e.key === 'Escape' && (sayfa ? setSayfa(null) : onKapat())
    window.addEventListener('keydown', tus)
    return () => window.removeEventListener('keydown', tus)
  }, [sayfa])

  const satirlar = [
    ['hesap', '👤', 'Hesabım', hesap.telefon || 'Ad, telefon, kolay kullanım'],
    ['tarla', '🌾', 'Tarlam', tarla ? `${tarla.ad || 'Tarlam'} · ${sayi(donum(alan), 1)} dönüm · ${urun.ad}` : 'Tarla seçilmedi'],
    ['bildirim', '🔔', 'Bildirimler ve izinler', acikKanal],
    ['muhendis', '👨‍🌾', 'Mühendisim', m ? m.ad || 'Bağlı' : 'Bağlı değil'],
    ['defter', '📒', 'Tarla defteri', defterSay ? `${defterSay} kayıt` : 'Sulama, ilaç, gübre, hasat'],
    ['gecmis', '📜', 'Uyarı geçmişi', 'Geçmiş uyarılar ve isabet'],
    ['yardim', '❓', 'Yardım', 'Nasıl çalışır, sık sorulanlar'],
  ]

  return (
    <div className="pp-perde" onClick={onKapat}>
      <aside className="pp" onClick={(e) => e.stopPropagation()} aria-label="Profil">
        <div className="pp-ust">
          {sayfa
            ? <button className="pp-geri" onClick={() => setSayfa(null)}>‹ Profil</button>
            : <span />}
          <button className="pp-kapat" onClick={onKapat} aria-label="Kapat">✕</button>
        </div>

        {!sayfa ? (
          <>
            <div className="pp-kimlik">
              <span className="pp-avatar">{basHarfler(hesap)}</span>
              <h2>{[hesap.ad, hesap.soyad].filter(Boolean).join(' ') || 'Çiftçi'}</h2>
              <button className="ap-metin" onClick={() => setSayfa('hesap')}>Hesabı düzenle</button>
            </div>
            <div className="pp-grup">
              {satirlar.map(([id, simge, ad, alt]) => (
                <button key={id} className="pp-satir pp-tik" onClick={() => setSayfa(id)}>
                  <i className="pp-simge">{simge}</i>
                  <span><b>{ad}</b><small>{alt}</small></span>
                  <i className="pp-ok">›</i>
                </button>
              ))}
            </div>
            {onTarlalarim && (
              <button className="pp-tarla-degistir" onClick={onTarlalarim}>
                🌾 Tarlamı değiştir
                <small>Kayıtlı tarlaların arasında geç ya da yeni tarla ekle</small>
              </button>
            )}
            <button className="pp-cikis" onClick={onCikis}>Çıkış yap</button>
            <p className="pp-not orta">Tarla Ajanı · demo sürümü</p>
          </>
        ) : (
          <>
            <h2 className="pp-baslik">{SAYFALAR[sayfa]}</h2>
            {sayfa === 'hesap' && <Hesabim hesap={hesap} setHesap={setHesap} onSil={() => { hepsiniSil(); window.location.hash = '#giris' }} />}
            {sayfa === 'tarla' && tarla && <Tarlam tarla={tarla} setTarla={setTarla} profil={profil} onProfil={onProfil} onTarlaDegistir={onTarlaDegistir} />}
            {sayfa === 'bildirim' && <Bildirimler />}
            {sayfa === 'muhendis' && <Muhendisim />}
            {sayfa === 'defter' && <Defter onSonSulama={onSonSulama} />}
            {sayfa === 'gecmis' && <Gecmis />}
            {sayfa === 'yardim' && <Yardim />}
          </>
        )}
      </aside>
    </div>
  )
}
