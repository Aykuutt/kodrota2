// Telegram sesli asistanını tek komutla başlatır:
//   1) Ses servisi (Piper + ffmpeg)            http://127.0.0.1:8790
//   2) Cloudflare geçici tüneli                 https://....trycloudflare.com  (Telegram n8n'e buradan ulaşır)
//   3) n8n (WEBHOOK_URL = tünel adresi)         http://localhost:5678
// İlk çalıştırmada n8n-akis.json akışını n8n'e yükler.
//
// Çalıştır: node telegram-bot/baslat.mjs     Durdurmak için: Ctrl+C
// Kurulumların yeri: C:\Users\<sen>\tarla-ajani-bot (n8n, piper-venv, sesler, araclar/cloudflared.exe)

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BURASI = dirname(fileURLToPath(import.meta.url))
const KOK = process.env.TARLA_BOT_KOK || join(homedir(), 'tarla-ajani-bot')
const N8N = join(KOK, 'n8n', 'node_modules', 'n8n', 'bin', 'n8n')
const CLOUDFLARED = join(KOK, 'araclar', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared')
const N8N_VERI = join(KOK, 'n8n-veri')
const AKIS = join(BURASI, 'n8n-akis.json')
const AKIS_YUKLENDI = join(KOK, 'n8n-veri', '.akis-yuklendi')
const N8N_PORT = 5678

const n8nOrtam = (ek = {}) => ({
  ...process.env,
  N8N_USER_FOLDER: N8N_VERI,
  N8N_PORT: String(N8N_PORT),
  N8N_DIAGNOSTICS_ENABLED: 'false',
  N8N_PERSONALIZATION_ENABLED: 'false',
  GENERIC_TIMEZONE: 'Europe/Istanbul',
  ...ek,
})

const cocuklar = []
function baslat(ad, komut, argumanlar, secenek = {}) {
  const p = spawn(komut, argumanlar, { windowsHide: true, ...secenek })
  cocuklar.push(p)
  p.on('exit', (kod) => console.log(`[${ad}] kapandı (kod ${kod})`))
  return p
}
function kapat() {
  for (const p of cocuklar) try { p.kill() } catch {}
  process.exit(0)
}
process.on('SIGINT', kapat)
process.on('SIGTERM', kapat)

for (const [ad, yol] of [['n8n', N8N], ['cloudflared', CLOUDFLARED]]) {
  if (!existsSync(yol)) { console.error(`${ad} bulunamadı: ${yol}`); process.exit(1) }
}

// İlk sefer: akışı n8n'e yükle
if (!existsSync(AKIS_YUKLENDI)) {
  console.log('Akış n8n\'e yükleniyor (ilk çalıştırma)...')
  const r = spawnSync(process.execPath, [N8N, 'import:workflow', `--input=${AKIS}`], { env: n8nOrtam(), stdio: 'inherit' })
  if (r.status === 0) writeFileSync(AKIS_YUKLENDI, new Date().toISOString())
  else console.error('Akış yüklenemedi; n8n arayüzünden "Import from file" ile telegram-bot/n8n-akis.json dosyasını yükleyebilirsin.')
}

// 1) Ses servisi
const ses = baslat('ses', process.execPath, [join(BURASI, 'ses-servis.mjs')])
ses.stdout.on('data', (d) => process.stdout.write(`[ses] ${d}`))
ses.stderr.on('data', (d) => process.stderr.write(`[ses] ${d}`))

// 2) Tünel: adresini çıktısından yakala
const tunel = baslat('tünel', CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${N8N_PORT}`])
const adres = await new Promise((coz, reddet) => {
  const zaman = setTimeout(() => reddet(new Error('Tünel adresi 60 sn içinde gelmedi.')), 60000)
  const oku = (d) => {
    const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)
    if (m) { clearTimeout(zaman); coz(m[0]) }
  }
  tunel.stdout.on('data', oku)
  tunel.stderr.on('data', oku)
}).catch((e) => { console.error(e.message); kapat() })

// 3) n8n
const n8n = baslat('n8n', process.execPath, [N8N, 'start'], { env: n8nOrtam({ WEBHOOK_URL: `${adres}/` }) })
n8n.stdout.on('data', (d) => process.stdout.write(`[n8n] ${d}`))
n8n.stderr.on('data', (d) => process.stderr.write(`[n8n] ${d}`))

console.log(`
==============================================================
 Tarla Ajanı Telegram asistanı başlıyor
   n8n arayüzü : http://localhost:${N8N_PORT}
   Tünel       : ${adres}
   Ses servisi : http://127.0.0.1:8790
 Akış n8n'de "Tarla Ajanı - Telegram sesli asistan" adıyla duruyor.
 Kimlik bilgileri girildikten sonra akışı "Active" yap.
 Kapatmak için: Ctrl+C
==============================================================
`)
