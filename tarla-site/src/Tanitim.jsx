import { useEffect } from 'react'
import Scene from './Scene.jsx'
import VerimoLogo from './VerimoLogo.jsx'
import { DOGRULUK } from './dogruluk.js'

// Basit çizgi ikonlar (24x24)
const ikon = {
  kar: <path d="M12 2v20M4.9 6l14.2 12M4.9 18L19.1 6M9 3.5L12 6l3-2.5M9 20.5l3-2.5 3 2.5" />,
  yaprak: <path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15M5 19l7-7" />,
  damla: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  uydu: <path d="M4 10l4-4 4 4-4 4zM12 12l4-4 4 4-4 4zM10 10l4 4M7 17a3 3 0 0 0 3 3M4 17a6 6 0 0 0 6 6" />,
  mikrofon: <path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3" />,
  soru: <path d="M9 9a3 3 0 1 1 4 2.8c-.6.3-1 .9-1 1.6V15M12 18.5v.5M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20z" />,
  ciftci: <path d="M4 9h16M7 9V7a5 5 0 0 1 10 0v2M8 13a4 4 0 0 0 8 0M6 21a6 6 0 0 1 12 0" />,
  muhendis: <path d="M9 3h6v4l4 12H5L9 7zM8 13h8" />,
  koop: <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0" />,
  kurum: <path d="M3 10l9-6 9 6M5 10v9M19 10v9M9 10v9M15 10v9M3 21h18" />,
}
const Ikon = ({ ad }) => (
  <svg className="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {ikon[ad]}
  </svg>
)

const OZELLIK = [
  {
    ad: 'kar', sinif: 'k-don', baslik: 'Donu gelmeden söyler.',
    metin: 'Önümüzdeki 4 günün gece sıcaklığını, bulutu ve rüzgârı saat saat hesaba katar, ürününün o dönemdeki dayanım derecesiyle karşılaştırır. Tarlan çevresine göre çukurdaysa soğuk havanın birikeceğini de hesaba katar ve ne yapman gerektiğini söyler.',
    not: 'Örnek cevap: “03:00’te −1,8 °C, gökyüzü açık. Örtü ser ya da don savarı çalıştır.”',
  },
  {
    ad: 'yaprak', sinif: 'k-hastalik', baslik: 'Hastalığı başlamadan sezer.',
    metin: 'Yaprak uzun süre ıslak kalıp sıcaklık da uygunsa mantar riski yükselir. Verimo bu ikisini birlikte hesaplar; uydudan tarlanın zayıf kalan tarafını da gösterir.',
  },
  {
    ad: 'damla', sinif: 'k-sulama', baslik: 'Ne zaman sulayacağını bilir.',
    metin: 'Son yağışı, toprak nemini ve yarının buharlaşmasını hesaplar. “Bugün sula, gün doğmadan” der; gereksiz sulamayı da önler.',
  },
  {
    ad: 'uydu', sinif: 'k-uydu', baslik: 'Tarlana uzaydan bakar.',
    metin: 'Avrupa Birliği’nin Sentinel-2 uydularıyla tarlanın her 10 metresinde bitki sağlığını (NDVI) ölçer, aylar içindeki değişimi çizer.',
  },
  {
    ad: 'mikrofon', sinif: 'k-ses', baslik: 'Sesli konuşur.',
    metin: 'Telegram’dan sesli mesaj at, sesli cevap al: don, ilaçlama saati, biçim ve hasat günü, gübre zamanı, yağmurun saati, dönüm başına su ihtiyacı. Uygulama indirmek gerekmez.',
  },
  {
    ad: 'soru', sinif: 'k-neden', baslik: 'Kararının nedenini söyler.',
    metin: 'Her uyarının altında “neden böyle dedim” listesi var. Çiftçi neye güvendiğini bilir, ziraat mühendisi de kontrol edebilir.',
  },
]

const KIMLER = [
  { ad: 'ciftci', baslik: 'Çiftçiler', metin: 'Küçük ve orta ölçekli üreticiler. Ek sensör ya da cihaz almadan, telefondaki Telegram ile kullanır.' },
  { ad: 'muhendis', baslik: 'Ziraat mühendisleri', metin: 'Danışmanlık verdiği tarlaları tek yerden izler, uyarıların nedenlerini görüp çiftçiye yönlendirir.' },
  { ad: 'koop', baslik: 'Kooperatifler ve birlikler', metin: 'Üyelerin tarlalarındaki don ve hastalık riskini bölge bölge görür, zamanında haber verir.' },
  { ad: 'kurum', baslik: 'Kurumlar', metin: 'Tarım müdürlükleri ve sigorta gibi kurumlar için açık veriye dayalı, açıklanabilir risk bilgisi.' },
]

export default function Tanitim() {
  // Kaydırdıkça bölümler yumuşakça belirsin
  useEffect(() => {
    const els = document.querySelectorAll('.belir')
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('gorundu'); io.unobserve(e.target) } }),
      { threshold: 0.15 }
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <div className="tanitim">
      <header className="ust-menu">
        <div className="ic">
          <a className="logo" href="#"><VerimoLogo />Verimo</a>
          <nav>
            <a href="#ozellikler">Neye yarar</a>
            <a href="#nasil">Nasıl çalışır</a>
            <a href="#kimler">Kimler için</a>
            <a href="#kurumlar">Kurumlar için</a>
            <a href="#demo">Demo</a>
          </nav>
          <a className="dugme kucuk" href="#giris">Giriş yap</a>
        </div>
      </header>

      {/* Giriş: 3D maket */}
      <section className="giris">
        <h1>Tarlan artık konuşuyor.</h1>
        <p className="alt-baslik">
          Don, hastalık ve sulama riskini önceden söyleyen, kararının nedenini de açıklayan sesli tarla asistanı.
        </p>
        <div className="dugmeler">
          <a className="dugme" href="#hikaye">Hikâyeyi izle</a>
          <a className="baglanti" href="#uydu">Gerçek uydu verisini gör ›</a>
        </div>
        <div className="vitrin">
          <Scene vitrin />
          <div className="vitrin-not">
            <span><i style={{ background: '#7dd3fc' }} />Don riski</span>
            <span><i style={{ background: '#f59e0b' }} />Hastalık riski</span>
            <span><i style={{ background: '#ef4444' }} />Kuruluk</span>
            <span className="soluk">Sürükleyerek çevir</span>
          </div>
        </div>
      </section>

      {/* Bir bakışta */}
      <section className="rakamlar belir">
        <div><b>4 risk</b><span>tek asistanda: don, hastalık, yağmur, sulama</span></div>
        <div><b>10 m</b><span>uydu çözünürlüğü, tarlanın her köşesi</span></div>
        <div><b>0</b><span>ek sensör ya da cihaz gerekmez</span></div>
        <div><b>Türkçe</b><span>sesli sor, sesli cevap al</span></div>
      </section>

      {/* Neye yarar */}
      <section id="ozellikler" className="bolum">
        <h2 className="belir">Her sorduğunda tarlanı baştan kontrol eder.</h2>
        <p className="bolum-giris belir">Hava tahmini, uydu görüntüsü ve basit tarım kuralları bir araya gelir. Sonuç: sana ne zaman, nerede, ne yapman gerektiğini söyleyen bir asistan.</p>
        <div className="bento">
          {OZELLIK.map((o, i) => (
            <article key={o.baslik} className={`kutu ${o.sinif} ${i === 0 ? 'genis' : ''} belir`}>
              <Ikon ad={o.ad} />
              <h3>{o.baslik}</h3>
              <p>{o.metin}</p>
              {o.not && <small>{o.not}</small>}
            </article>
          ))}
        </div>
      </section>

      {/* Nasıl çalışır */}
      <section id="nasil" className="bolum gri">
        <h2 className="belir">Üç adımda çalışır.</h2>
        <ol className="adimlar">
          <li className="belir">
            <span>1</span>
            <h3>Tarlanı işaretle</h3>
            <p>Telegram’dan konumunu gönder ya da haritada tarlanın sınırını çiz. Hepsi bu kadar.</p>
          </li>
          <li className="belir">
            <span>2</span>
            <h3>Verimo hesaplar</h3>
            <p>Her soruda o anki saatlik hava tahmini (Open-Meteo) ve tarlanın son uydu görüntüsü (Sentinel-2) açık kurallardan geçer.</p>
          </li>
          <li className="belir">
            <span>3</span>
            <h3>Cevap nedeniyle gelir</h3>
            <p>İstediğin an sorarsın: “Bu gece don var mı?” Kooperatifine bağlıysan riskli günde mühendisin de Telegram’dan uyarı gönderir.</p>
          </li>
        </ol>
      </section>

      {/* Sohbet */}
      <section className="bolum koyu">
        <div className="iki-sutun">
          <div className="belir">
            <p className="ust-yazi">Telegram’da</p>
            <h2>Sor. Cevabı nedeniyle gelsin.</h2>
            <p className="bolum-giris">
              Kara kutu yok. Verimo hangi veriye bakıp hangi sonuca vardığını tek tek söyler. Yanılırsa nerede yanıldığı da görünür.
            </p>
            <ul className="sorular">
              {['“Ne zaman ilaç atayım?”', '“Yoncayı ne zaman biçeyim?”', '“Gübre atayım mı?”', '“Ne kadar su lazım?”', '“Cuma yağmur yağacak mı?”', '“Dün gece kaç derece oldu?”'].map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
          <div className="chat belir">
            <div className="chat-ust">
              <VerimoLogo boyut={36} />
              <div><b>Verimo</b><small>bot · çevrimiçi</small></div>
            </div>
            <div className="msg ben">
              <span className="ses">🎤 <i /><i /><i /><i /><i /><i /><i /> 0:03</span>
              “Bu gece don var mı?”
              <em>22:41 ✓✓</em>
            </div>
            <div className="msg bot">
              Bu gece don riski yüksek. Alçak köşeyi örtmeni öneririm.
              <ul>
                <li>03:00’te −1.8 °C bekleniyor</li>
                <li>Gökyüzü açık, ısı hızlı kaybolur</li>
                <li>Rüzgâr zayıf, soğuk hava çukura çöküyor</li>
              </ul>
              <span className="ses">🔊 <i /><i /><i /><i /><i /><i /><i /> 0:09</span>
              <em>22:41</em>
            </div>
          </div>
        </div>
      </section>

      {/* Kimler için */}
      <section id="kimler" className="bolum">
        <h2 className="belir">Toprakla uğraşan herkes için.</h2>
        <div className="kimler">
          {KIMLER.map((k) => (
            <article key={k.baslik} className="belir">
              <Ikon ad={k.ad} />
              <h3>{k.baslik}</h3>
              <p>{k.metin}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Kurumlar için */}
      <section id="kurumlar" className="bolum gri">
        <h2 className="belir">Kooperatif ve firmalar için kurum paneli.</h2>
        <p className="bolum-giris belir">Çiftçi davet koduyla bağlanır ve neyin paylaşılacağını görüp onaylar. Kurum, bütün tarlaları tek ekranda gerçek veriyle izler.</p>
        <div className="neden belir">
          {[
            ['Harita ve risk listesi', 'Bağlı tarlalar haritada risk rengiyle; en riskliden başlayan liste, her tarlada riskin nedeni, NDVI değişimi, tarla defteri.'],
            ['Toplu Telegram uyarısı', 'Riskli tarlaları seç, mühendis notunu ekle, tek tuşla gönder. Her çiftçiye kendi tarlasının riski ve önerisi gider.'],
            ['Haftalık rapor', 'Önce ilgilenilecek tarlalar, haftanın havası, görülen riskler, gönderilen uyarılar. PDF ve Excel olarak indir.'],
            ['Mühendis ekibi ve SKA 12', 'Mühendisleri ekip koduyla ekle, çiftçileri paylaştır. Su tasarrufu ve sorumlu ilaç kullanımına katkıyı gerçek kayıtlardan raporla.'],
          ].map(([b, m]) => (
            <div key={b}>
              <span className="tik">✓</span>
              <div><h3>{b}</h3><p>{m}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* Neden */}
      <section className="bolum">
        <h2 className="belir">Neden Verimo?</h2>
        <div className="neden belir">
          {[
            ['Donanım yok', 'Sensör, istasyon ya da drone almadan çalışır. Veri uydudan ve hava modellerinden gelir.'],
            ['Açıklanabilir', 'Her karar, dayandığı verilerle birlikte gelir. Uzman kontrol edebilir.'],
            ['Kendi dilinde', 'Türkçe, sesli ve Telegram üzerinden. Yeni uygulama öğrenmek gerekmez.'],
            ['Açık veri', 'Copernicus ve Open-Meteo gibi açık kaynaklara dayanır, maliyeti düşük kalır.'],
          ].map(([b, m]) => (
            <div key={b}>
              <span className="tik">✓</span>
              <div><h3>{b}</h3><p>{m}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* Doğruluk: ölçülen sonuç, zayıf yanıyla birlikte */}
      <section id="dogruluk" className="bolum gri">
        <h2 className="belir">Ne kadar tutuyoruz?</h2>
        <p className="bolum-giris belir">{DOGRULUK.giris}</p>
        <div className="tutma belir">
          <ul className="tutma-yerler">
            {DOGRULUK.yerler.map((y) => (
              <li key={y.ad}>
                <b>{y.ad}</b>
                <span className="tutma-cubuk" aria-hidden="true"><i style={{ width: `${(100 * y.bilinen) / y.don}%` }} /></span>
                <span>{y.sonuc}</span>
              </li>
            ))}
          </ul>
          <ul className="tutma-notlar">{DOGRULUK.notlar.map((n) => <li key={n}>{n}</li>)}</ul>
          <small>{DOGRULUK.kaynak}</small>
        </div>
      </section>

      {/* Demo */}
      <section id="demo" className="bolum">
        <h2 className="belir">Kendin gör.</h2>
        <div className="demolar">
          <a className="demo-kart d-ciftci belir" href="#giris">
            <p className="ust-yazi">Canlı veri</p>
            <h3>Kendi tarlana bak.</h3>
            <p>Haritadan tarlanı seç. Uydudan bitki sağlığını ve canlı hava verisiyle don, hastalık, yağmur, sulama risklerini gör.</p>
            <span className="baglanti">Çiftçi girişi ›</span>
          </a>
          <a className="demo-kart d-kurum belir" href="#kurum">
            <p className="ust-yazi">Kurum paneli</p>
            <h3>Bütün çiftçilerin tek ekranda.</h3>
            <p>Davet koduyla bağlanan tarlalar haritada risk rengiyle. Toplu Telegram uyarısı, haftalık rapor ve mühendis ekibi.</p>
            <span className="baglanti">Kurum paneline git ›</span>
          </a>
          <a className="demo-kart d-hikaye belir" href="#hikaye">
            <p className="ust-yazi">3D hikâye</p>
            <h3>Uzaydan tarlaya in.</h3>
            <p>Gezegenden başlayıp tarlanın içine, yaprağın üstüne ve toprağın altına kadar kaydırarak git.</p>
            <span className="baglanti">Hikâyeyi başlat ›</span>
          </a>
          <a className="demo-kart d-uydu belir" href="#uydu">
            <p className="ust-yazi">Gerçek veri</p>
            <h3>Burdur’da gerçek bir tarla.</h3>
            <p>Sentinel-2 görüntüsü, NDVI haritası ve 30 m yükseklik verisiyle 3D arazi. Tarih kaydırıcısıyla aylar içinde gez.</p>
            <span className="baglanti">Uydu demosunu aç ›</span>
          </a>
        </div>
      </section>

      {/* Ekip */}
      <section className="bolum gri ortala belir">
        <p className="ust-yazi">Ekip</p>
        <h2>3 kişilik bir ekip, tek hedef.</h2>
        <p className="bolum-giris">
          Verimo, çiftçinin tarlasını uydu ve hava verisiyle takip eden sesli bir asistan olarak geliştiriliyor.
        </p>
      </section>

      <footer className="alt">
        <a className="logo" href="#"><VerimoLogo boyut={26} />Verimo</a>
        <p>
          Hava verisi: Open-Meteo (CC BY 4.0). Uydu: Contains modified Copernicus Sentinel data 2026. Yükseklik: Copernicus DEM GLO-30.
          3D modeller: Quaternius ve Kenney (CC0).
        </p>
        <p>Çiftçi paneli, kurum paneli ve Telegram botu gerçek veriyle çalışır; bu sayfadaki örnek sohbet, 3D maket ve hikâye temsilidir. © 2026 Verimo ekibi</p>
      </footer>
    </div>
  )
}
