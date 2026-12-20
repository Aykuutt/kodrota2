import { useState } from 'react'
import { hesapOku, hesapYaz, varsayilanHesap, aktifTarla, oturumAc, hepsiniSil, donum, alanHesapla } from './hesap.js'
import { baglantiOku, kurumdanAyril, bulutVar } from './bulut.js'

// Giriş ekranı: görüntü amaçlı. Şifre yok; bilgiler bu cihazda saklanır.
// Daha önce tarlasını kaydetmiş çiftçi "Tarlama git" ile doğrudan kendi ekranına gider.
export default function Giris() {
  const [hesap, setHesap] = useState(hesapOku)
  const [tarla, setTarla] = useState(aktifTarla)
  const [ad, setAd] = useState(() => hesap?.ad || sessionStorage.getItem('ciftciAdi') || '')
  const kayitli = hesap && tarla

  const gir = (e) => {
    e.preventDefault()
    const temiz = ad.trim().slice(0, 40)
    sessionStorage.setItem('ciftciAdi', temiz)
    hesapYaz({ ...(hesap || varsayilanHesap()), ad: temiz })
    oturumAc()
    window.location.hash = '#ciftci'
  }
  const devam = () => { oturumAc(); window.location.hash = '#ciftci' }
  const sifirla = async () => {
    if (!confirm('Bu cihazdaki hesap ve tarla kaydı silinsin mi?')) return
    // Kuruma bağlıysa sunucudaki kopyası da silinsin
    if (baglantiOku()) {
      try { await kurumdanAyril() } catch (e) { return alert(e.message) }
    }
    hepsiniSil()
    setHesap(null); setTarla(null); setAd('')
  }
  const alan = tarla ? (tarla.alanM2 ?? alanHesapla(tarla.noktalar)) : 0
  const yer = tarla ? [tarla.mahalle, tarla.ilce, tarla.il].filter(Boolean).join(', ') : ''

  return (
    <div className="giris-sayfa">
      <a className="giris-logo" href="#"><span className="logo-isaret" />Verimo</a>

      <div className="giris-ic">
        <h1>{kayitli && hesap.ad ? `Tekrar hoş geldin, ${hesap.ad}.` : 'Hoş geldin.'}</h1>
        <p className="giris-alt">Nasıl giriş yapmak istersin?</p>

        <div className="giris-kartlar">
          {kayitli ? (
            <div className="giris-kart">
              <span className="giris-rozet yesil">Çiftçi</span>
              <h2>Çiftçi girişi</h2>
              <div className="giris-tarla">
                <b>{tarla.ad || 'Tarlam'}</b>
                <span>{[yer, `${donum(alan).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} dönüm`].filter(Boolean).join(' · ')}</span>
              </div>
              <p>Tarlan kayıtlı. Riskleri, uydu görüntüsünü ve ajanın tavsiyelerini görmek için devam et.</p>
              <button className="giris-dugme" type="button" onClick={devam} style={{ marginTop: 'auto' }}>Tarlama git ›</button>
              <button className="giris-metin" type="button" onClick={sifirla}>Farklı bir hesapla başla</button>
            </div>
          ) : (
            <form className="giris-kart" onSubmit={gir}>
              <span className="giris-rozet yesil">Çiftçi</span>
              <h2>Çiftçi girişi</h2>
              <p>Tarlanı haritadan seç. Uydudan bitki sağlığını, canlı hava verisini ve don, hastalık, yağmur, sulama risklerini gör.</p>
              <label>
                Adın <span>(isteğe bağlı)</span>
                <input value={ad} onChange={(e) => setAd(e.target.value)} placeholder="Örn. Ahmet" maxLength={40} autoComplete="given-name" />
              </label>
              <button className="giris-dugme" type="submit">Tarlamı bul ›</button>
            </form>
          )}

          {bulutVar && (
          <div className="giris-kart">
            <span className="giris-rozet mavi">Kurum</span>
            <h2>Kooperatif / kurum</h2>
            <p>Davet koduyla bağlanan çiftçilerin tarlalarını tek ekranda takip et, bu gece riskli olanları önceden gör.</p>
            <a className="giris-dugme" href="#kurum" style={{ marginTop: 'auto', textAlign: 'center', textDecoration: 'none' }}>Kurum paneline git ›</a>
          </div>
          )}
        </div>

        <p className="giris-not">Çiftçi girişinde şifre gerekmez, bilgilerin bu cihazda saklanır. Bir kuruma bağlanırsan sadece o kurumla paylaşılır.</p>
      </div>
    </div>
  )
}
