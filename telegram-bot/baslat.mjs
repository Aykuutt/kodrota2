// Telegram sesli asistanını tek komutla başlatır:
//   1) Ses servisi (Piper: yazı -> ses, Whisper: ses -> yazı)   http://127.0.0.1:8790
//   2) n8n                                                       http://localhost:5678
//   3) Telegram köprüsü: Telegram'dan mesajları çekip n8n'e aktarır (tünel gerekmez)
// İlk çalıştırmada n8n-akis.json akışını n8n'e yükler.
//
// Çalıştır: node telegram-bot/baslat.mjs     Durdurmak için: Ctrl+C
// Bot anahtarı: telegram-bot/.env  ->  TELEGRAM_BOT_TOKEN=...   (GitHub'a gitmez)
// Kurulumların yeri: C:\Users\<sen>\tarla-ajani-bot (n8n, piper-venv, whisper-venv, sesler, whisper-small)

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, writeFileSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BURASI = dirname(fileURLToPath(import.meta.url))
const KOK = process.env.TARLA_BOT_KOK || join(homedir(), 'tarla-ajani-bot')
const N8N = join(KOK, 'n8n', 'node_modules', 'n8n', 'bin', 'n8n')
const N8N_VERI = join(KOK, 'n8n-veri')
const AKIS = join(BURASI, 'n8n-akis.json')
const AKIS_YUKLENDI = join(N8N_VERI, '.akis-yuklendi')
const N8N_PORT = 5678

const n8nOrtam = () => ({
  ...process.env,
  N8N_USER_FOLDER: N8N_VERI,
  N8N_PORT: String(N8N_PORT),
  N8N_DIAGNOSTICS_ENABLED: 'false',
  N8N_PERSONALIZATION_ENABLED: 'false',
  GENERIC_TIMEZONE: 'Europe/Istanbul',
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

if (!existsSync(N8N)) { console.error(`n8n bulunamadı: ${N8N}`); process.exit(1) }
const envYolu = join(BURASI, '.env')
if (!existsSync(envYolu) || !/^\s*(TELEGRAM_BOT_TOKEN\s*=\s*)?["']?\d+:[\w-]{20,}/m.test(readFileSync(envYolu, 'utf8'))) {
  console.error('telegram-bot/.env dosyasında TELEGRAM_BOT_TOKEN yok. Not Defteri ile şu satırı ekle:\n  TELEGRAM_BOT_TOKEN=<BotFather anahtarı>')
  process.exit(1)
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

// 2) n8n
const n8n = baslat('n8n', process.execPath, [N8N, 'start'], { env: n8nOrtam() })
n8n.stdout.on('data', (d) => process.stdout.write(`[n8n] ${d}`))
n8n.stderr.on('data', (d) => { if (!/Strapi|community-nodes|timeout of 6000|^\s+at /.test(d)) process.stderr.write(`[n8n] ${d}`) })

// 3) Köprü: n8n ayağa kalkınca başlat
for (let i = 0; i < 120; i++) {
  try { if ((await fetch(`http://localhost:${N8N_PORT}/healthz`)).ok) break } catch {}
  await new Promise((r) => setTimeout(r, 1000))
}
const kopru = baslat('köprü', process.execPath, [join(BURASI, 'telegram-kopru.mjs')])
kopru.stdout.on('data', (d) => process.stdout.write(String(d)))
kopru.stderr.on('data', (d) => process.stderr.write(String(d)))

console.log(`
==============================================================
 Tarla Ajanı Telegram asistanı çalışıyor
   n8n arayüzü : http://localhost:${N8N_PORT}
   Ses servisi : http://127.0.0.1:8790
 Telegram mesajları köprüyle alınıyor (tünel gerekmez).
 Kapatmak için: Ctrl+C
==============================================================
`)
