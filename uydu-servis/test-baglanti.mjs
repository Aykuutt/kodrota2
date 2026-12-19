// Copernicus Data Space bağlantı testi.
// Çalıştır: node test-baglanti.mjs
// Secret ve token ekrana yazılmaz. Katalog araması PU harcamaz.

process.loadEnvFile(new URL('./.env', import.meta.url))

const { CDSE_CLIENT_ID: id, CDSE_CLIENT_SECRET: secret } = process.env
if (!id || !secret) {
  console.error('HATA: .env içinde CDSE_CLIENT_ID veya CDSE_CLIENT_SECRET boş.')
  process.exit(1)
}

const TOKEN_URL = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token'
const CATALOG_URL = 'https://sh.dataspace.copernicus.eu/api/v1/catalog/1.0.0/search'

// Örnek alan: Konya ovasında küçük bir kare (yaklaşık 1.7 x 2.2 km)
const BBOX = [32.48, 37.87, 32.50, 37.89]

// 1) Token al
const tokenRes = await fetch(TOKEN_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
})
if (!tokenRes.ok) {
  console.error(`HATA: Giriş başarısız (HTTP ${tokenRes.status}). Client ID/Secret'ı kontrol et.`)
  process.exit(1)
}
const { access_token, expires_in } = await tokenRes.json()
console.log(`✓ Giriş başarılı (token ${expires_in} sn geçerli)`)

// 2) Son 30 günün Sentinel-2 L2A geçişlerini ara
const now = new Date()
const from = new Date(now.getTime() - 30 * 24 * 3600 * 1000)
const catRes = await fetch(CATALOG_URL, {
  method: 'POST',
  headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    bbox: BBOX,
    datetime: `${from.toISOString()}/${now.toISOString()}`,
    collections: ['sentinel-2-l2a'],
    limit: 20,
  }),
})
if (!catRes.ok) {
  console.error(`HATA: Katalog araması başarısız (HTTP ${catRes.status}): ${(await catRes.text()).slice(0, 300)}`)
  process.exit(1)
}
const cat = await catRes.json()
const items = (cat.features || [])
  .map((f) => ({ tarih: f.properties.datetime.slice(0, 16).replace('T', ' '), bulut: f.properties['eo:cloud_cover'] }))
  .sort((a, b) => a.tarih.localeCompare(b.tarih))

console.log(`✓ Son 30 günde ${items.length} Sentinel-2 geçişi bulundu (örnek alan: Konya):`)
for (const it of items) console.log(`  ${it.tarih} UTC   bulut: %${Math.round(it.bulut)}`)
