// Sunucudan Supabase'e gizli anahtarla (sb_secret_...) erişim. Bu anahtar satır bazlı yetkiyi (RLS) aşar:
// sadece Vercel ortam değişkeni SUPABASE_SECRET_KEY'de durur; VITE_ ile başlayan değişkene, koda ve loglara girmez.
// Sadece supabase/sema.sql içindeki don_* fonksiyonları çağrılır, tablolara doğrudan gidilmez.

export const gizliAnahtarVar = () =>
  /^sb_secret_\S+$/.test((process.env.SUPABASE_SECRET_KEY || '').trim()) && !!process.env.VITE_SUPABASE_URL

export async function rpc(ad, govde) {
  if (!gizliAnahtarVar()) throw new Error('SUPABASE_SECRET_KEY tanımlı değil ya da sb_secret_ ile başlamıyor')
  const r = await fetch(`${process.env.VITE_SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${ad}`, {
    method: 'POST',
    // Yeni anahtarlar JWT değildir: Authorization ile değil, sadece apikey başlığıyla gönderilir
    headers: { apikey: process.env.SUPABASE_SECRET_KEY.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify(govde),
    signal: AbortSignal.timeout(10000),
  })
  const metin = await r.text()
  if (!r.ok) throw new Error(`Supabase ${ad}: HTTP ${r.status}`)
  return metin ? JSON.parse(metin) : null
}
