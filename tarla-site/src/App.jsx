import { useEffect, useRef, useState } from 'react'
import Scene, { N_SECTIONS } from './Scene.jsx'
import VerimoLogo from './VerimoLogo.jsx'

function Card({ side = 'left', tag, tagColor, title, children, reasons, note }) {
  return (
    <section className={`sec ${side}`}>
      <div className="card">
        {tag && <span className="tag" style={{ background: tagColor }}>{tag}</span>}
        <h2>{title}</h2>
        <p>{children}</p>
        {reasons && (
          <>
            <h3>Neden böyle dedi?</h3>
            <ul>{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          </>
        )}
        {note && <small>{note}</small>}
      </div>
    </section>
  )
}

export default function App() {
  const hudRef = useRef(null)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const onScroll = () => setActive(Math.round(window.scrollY / window.innerHeight))
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const goTo = (i) => window.scrollTo({ top: i * window.innerHeight, behavior: 'smooth' })

  return (
    <>
      <Scene hudRef={hudRef} />
      <a className="hikaye-logo" href="#" aria-label="Verimo ana sayfasına dön"><VerimoLogo boyut={42} /></a>
      <div className="hud">
        <span>İrtifa</span>
        <b ref={hudRef}>—</b>
      </div>

      <nav className="dots">
        {Array.from({ length: N_SECTIONS }, (_, i) => (
          <button key={i} className={i === active ? 'on' : ''} onClick={() => goTo(i)} aria-label={`Bölüm ${i + 1}`} />
        ))}
      </nav>

      <main>
        <section className="sec center">
          <div className="hero">
            <h1>Verimo</h1>
            <p>Çiftçiye sesli konuşan, kararlarının nedenini açıklayan bir tarla asistanı.</p>
            <div className="scroll">Kaydır ↓</div>
          </div>
        </section>

        <Card side="left" title="Gezegenden başlıyoruz">
          Hava durumu uydulardan gelir. Ajan bu veriyi alır ve senin tarlana indirir.
        </Card>

        <Card side="right" title="Tarlaya iniyoruz">
          Ajan önce tarlanın konumunu ve güncel hava tahminini çeker, sonra riskleri tek tek hesaplar.
        </Card>

        <Card side="left" title="Bu senin tarlan">
          Telegram'dan sesli sor: “Bu gece don var mı?” Ajan cevabı, kararın nedenleriyle birlikte verir.
        </Card>

        <Card
          side="left"
          tag="DON RİSKİ: YÜKSEK"
          tagColor="#0ea5e9"
          title="Gece 03:00: don çukuru"
          reasons={[
            'Gece 03:00 tahmini −1.8 °C',
            'Gökyüzü açık (bulut %5): ısı hızlı kaybolur',
            'Rüzgâr 3 km/s: soğuk hava çukura çöküyor',
            'Bitkiler çiçeklenme döneminde, don zararı yüksek',
          ]}
          note="Örnek senaryo verisi."
        >
          Gece oldu. Tarlanın alçak köşesinde soğuk hava sis gibi birikiyor. Önerisi: gece örtü ser veya don savar çalıştır.
        </Card>

        <Card
          side="right"
          tag="HASTALIK RİSKİ: ORTA"
          tagColor="#d97706"
          title="Turuncu bölge: nemli leke"
          reasons={[
            'Son 48 saatte 14 saat boyunca nem %90 üstü',
            'Sıcaklık 12–20 °C: mantar için uygun aralık',
            'Son 2 günde 6 mm yağış',
          ]}
          note="Eşik değerleri ön değerdir, uzman onayıyla netleşecek."
        >
          Yaprakta uzun süre kalan nem hastalık başlatabilir. Önerisi: bu bölgeyi 2 gün içinde kontrol et.
        </Card>

        <Card
          side="left"
          tag="YAKIN PLAN"
          tagColor="#d97706"
          title="Yaprağın üstünde ne oluyor?"
          reasons={[
            'Yaprak 14 saattir ıslak: su damlaları kurumuyor',
            'Havada mantar sporları var, ıslak yaprağa tutunuyor',
            'Yapraklar sararmaya başladı (uydu NDVI değeri de düşüyor)',
          ]}
          note="Örnek senaryo verisi."
        >
          Ajan nemi ve sıcaklığı birlikte izler. İkisi birden uygunsa hastalık riskini yükseltir ve nedenini söyler.
        </Card>

        <Card
          side="left"
          tag="SULAMA: BUGÜN SULA"
          tagColor="#dc2626"
          title="Kırmızı bölge: kuru toprak"
          reasons={[
            'Son anlamlı yağış 6 gün önce',
            'Tahmini toprak nemi eşiğin altında',
            'Yarın 22 °C ve rüzgâr: buharlaşma yüksek',
          ]}
          note="Örnek senaryo verisi."
        >
          Tarlanın bu kısmı kuruyor. Önerisi: sulamayı gün doğmadan önce yap, su kaybı az olur.
        </Card>

        <Card
          side="left"
          tag="TOPRAK KESİTİ"
          tagColor="#2563eb"
          title="Toprağın altına bakalım"
          reasons={[
            'Mavi katman: toprakta kalan su',
            'Kuru bölgenin altında nem 10 cm derinlikte bitiyor, kökler kısa kalıyor',
            'Sağ tarafta nem derin, kökler aşağıya kadar iniyor',
          ]}
          note="Nem değerleri örnek. Gerçekte Open-Meteo toprak nemi tahmininden gelecek."
        >
          Tarlayı bir maket gibi kesip açtık. Sulama kararı yüzeye değil, kök bölgesindeki suya bakarak verilir.
        </Card>

        <section className="sec center">
          <div className="card wide">
            <h2>Açıklanabilir karar</h2>
            <div className="flow">
              <div>Hava verisi</div><i>→</i>
              <div>Kurallar</div><i>→</i>
              <div>Karar + nedenler</div><i>→</i>
              <div>Sesli yanıt</div>
            </div>
            <div className="chat">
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
                Bu gece don riski yüksek. 03:00'te −1.8 °C bekliyorum, gökyüzü açık ve rüzgâr zayıf. Alçak köşeyi örtmeni öneririm.
                <span className="ses">🔊 <i /><i /><i /><i /><i /><i /><i /> 0:09</span>
                <em>22:41</em>
              </div>
              <div className="msg bot kisa">
                Ayrıca doğudaki nemli bölgeyi 2 gün içinde kontrol et. İstersen nedenlerini tek tek anlatayım.
                <em>22:41</em>
              </div>
            </div>
            <a className="btn" href="#uydu">Gerçek uydu verisiyle gör →</a>
            <a className="ana-don" href="#">← Ana sayfaya dön</a>
            <small>Hava verisi: Open-Meteo (CC BY 4.0). 3D modeller: Quaternius ve Kenney (CC0). Bu sayfa ön deneme, değerler örnektir.</small>
          </div>
        </section>
      </main>
    </>
  )
}
