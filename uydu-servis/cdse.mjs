// Copernicus Data Space (Sentinel Hub API'leri) için ortak yardımcılar.
// Secret ve token hiçbir yere yazdırılmaz.

// Yerelde .env dosyasından okunur. Sunucuda .env yoksa ortam değişkenleri kullanılır.
try {
  process.loadEnvFile(new URL('./.env', import.meta.url))
} catch {}

const TOKEN_URL = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token'
export const SH = 'https://sh.dataspace.copernicus.eu/api/v1'

let cached = null

export async function getToken() {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token
  const { CDSE_CLIENT_ID: id, CDSE_CLIENT_SECRET: secret } = process.env
  if (!id || !secret) throw new Error('.env içinde CDSE_CLIENT_ID veya CDSE_CLIENT_SECRET boş.')
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  })
  if (!res.ok) throw new Error(`Giriş başarısız (HTTP ${res.status}).`)
  const j = await res.json()
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 }
  return cached.token
}

// Sentinel Hub API'sine POST. Hata olursa yanıtın ilk kısmını gösterir.
export async function shPost(path, body, accept = 'application/json') {
  const res = await fetch(`${SH}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json', Accept: accept },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`)
  return accept === 'application/json' ? res.json() : Buffer.from(await res.arrayBuffer())
}
