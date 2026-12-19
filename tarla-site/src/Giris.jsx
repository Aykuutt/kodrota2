import { useState } from 'react'

// Giriş ekranı: görüntü amaçlı. Şifre ya da hesap yok; ad sadece bu tarayıcı sekmesinde selamlamak için tutulur.
export default function Giris() {
  const [ad, setAd] = useState(() => sessionStorage.getItem('ciftciAdi') || '')

  const gir = (e) => {
    e.preventDefault()
    sessionStorage.setItem('ciftciAdi', ad.trim().slice(0, 40))
    window.location.hash = '#ciftci'
  }

  return (
    <div className="giris-sayfa">
      <a className="giris-logo" href="#"><span className="logo-isaret" />Tarla Ajanı</a>

      <div className="giris-ic">
        <h1>Hoş geldin.</h1>
        <p className="giris-alt">Nasıl giriş yapmak istersin?</p>

        <div className="giris-kartlar">
          <form className="giris-kart" onSubmit={gir}>
            <span className="giris-rozet yesil">Çiftçi</span>
            <h2>Çiftçi girişi</h2>
            <p>Tarlanı haritadan seç. Uydudan bitki sağlığını, canlı hava verisini ve don, hastalık, yağmur, sulama risklerini gör.</p>
            <label>
              Adın <span>(isteğe bağlı)</span>
              <input value={ad} onChange={(e) => setAd(e.target.value)} placeholder="Örn. Ahmet" maxLength={40} autoComplete="given-name" />
            </label>
            <button className="giris-dugme" type="submit">Tarlama bak ›</button>
          </form>

          <div className="giris-kart pasif" aria-disabled="true">
            <span className="giris-rozet">Yakında</span>
            <h2>Ziraat mühendisi / kurum</h2>
            <p>Birden fazla çiftçinin tarlasını tek ekranda takip et, riskli tarlaları önceden gör.</p>
            <button className="giris-dugme" type="button" disabled>Yakında</button>
          </div>
        </div>

        <p className="giris-not">Demo sürümüdür: şifre ya da hesap gerekmez.</p>
      </div>
    </div>
  )
}
