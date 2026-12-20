// Ses servisi: metni Türkçe sese çevirir (Piper) ve Telegram'ın çalabileceği MP3'e dönüştürür (ffmpeg).
// n8n akışı bunu çağırır: POST http://127.0.0.1:8790/konus  {"metin": "..."}  ->  audio/mpeg
// Sadece bu bilgisayardan erişilir (127.0.0.1); internete açılmaz.
//
// Piper'ı kendi sunucu modunda (piper.http_server) başlatır; model bir kez yüklenip hafızada kalır.
//
// Ayarlar (ortam değişkeni, yoksa varsayılan):
//   PIPER_PYTHON  Piper'ın kurulu olduğu Python   (C:\Users\<sen>\tarla-ajani-bot\piper-venv\Scripts\python.exe)
//   PIPER_MODEL   Türkçe ses modeli               (C:\Users\<sen>\tarla-ajani-bot\sesler\tr_TR-dfki-medium.onnx)
//   SES_PORT      bu servisin portu               (8790)
//   PIPER_PORT    Piper sunucusunun portu         (5005)

import http from 'node:http'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const KOK = join(homedir(), 'tarla-ajani-bot')
const PIPER_PYTHON = process.env.PIPER_PYTHON || join(KOK, 'piper-venv', 'Scripts', 'python.exe')
const PIPER_MODEL = process.env.PIPER_MODEL || join(KOK, 'sesler', 'tr_TR-dfki-medium.onnx')
const PORT = +process.env.SES_PORT || 8790
const PIPER_PORT = +process.env.PIPER_PORT || 5005
const WHISPER_PYTHON = process.env.WHISPER_PYTHON || join(KOK, 'whisper-venv', 'Scripts', 'python.exe')
const WHISPER_PORT = +process.env.WHISPER_PORT || 5006
const EN_UZUN = 1500 // karakter

// ---- Whisper (ses -> yazı) sunucusu ----
const whisper = spawn(WHISPER_PYTHON, [fileURLToPath(new URL('yazi_servis.py', import.meta.url))], {
  windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', WHISPER_PORT: String(WHISPER_PORT) },
})
whisper.stdout.on('data', (d) => process.stdout.write(`[whisper] ${d}`))
whisper.stderr.on('data', (d) => { if (/error|Traceback|hata/i.test(d)) console.error(`[whisper] ${String(d).trim().slice(-300)}`) })
whisper.on('exit', (kod) => console.error(`[whisper] kapandı (kod ${kod})`))

// ---- Piper sunucusu ----
const piper = spawn(PIPER_PYTHON, ['-m', 'piper.http_server', '-m', PIPER_MODEL, '--host', '127.0.0.1', '--port', String(PIPER_PORT)], { windowsHide: true })
piper.stderr.on('data', (d) => { if (/error|Traceback/i.test(d)) console.error(`[piper] ${String(d).trim().slice(-300)}`) })
piper.on('exit', (kod) => { console.error(`[piper] kapandı (kod ${kod})`); process.exit(1) })
const kapat = () => { piper.kill(); whisper.kill(); process.exit(0) }
process.on('SIGINT', kapat)
process.on('SIGTERM', kapat)

async function piperHazir() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PIPER_PORT}/health`)
      if (r.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('Piper sunucusu açılmadı.')
}

// ffmpeg ile bellek içinde dönüştürme
function ffmpeg(girdi, cikti) {
  return new Promise((coz, reddet) => {
    const p = spawn('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', ...cikti, 'pipe:1'], { windowsHide: true })
    const parcalar = []
    let hata = ''
    p.stdout.on('data', (d) => parcalar.push(d))
    p.stderr.on('data', (d) => { hata += d })
    p.on('error', reddet)
    p.on('close', (kod) => (kod === 0 ? coz(Buffer.concat(parcalar)) : reddet(new Error(`ffmpeg ${kod}: ${hata.slice(-200)}`))))
    p.stdin.on('error', () => {})
    p.stdin.end(girdi)
  })
}

// Telegram sesi (ogg/opus) -> 16 kHz mono WAV -> Whisper
async function yaziya(ses) {
  const wav = await ffmpeg(ses, ['-ac', '1', '-ar', '16000', '-f', 'wav'])
  const r = await fetch(`http://127.0.0.1:${WHISPER_PORT}/yaziya`, { method: 'POST', body: wav })
  if (!r.ok) throw new Error(`Whisper HTTP ${r.status}`)
  return r.json()
}

function ikiliOku(req, sinir = 25 * 1024 * 1024) {
  return new Promise((coz, reddet) => {
    const parcalar = []
    let boy = 0
    req.on('data', (p) => { boy += p.length; if (boy > sinir) reddet(new Error('Ses çok büyük.')); else parcalar.push(p) })
    req.on('end', () => coz(Buffer.concat(parcalar)))
    req.on('error', reddet)
  })
}

// WAV -> MP3 (ffmpeg, bellek içinde)
function mp3(wav) {
  return new Promise((coz, reddet) => {
    const p = spawn('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3', 'pipe:1'], { windowsHide: true })
    const parcalar = []
    let hata = ''
    p.stdout.on('data', (d) => parcalar.push(d))
    p.stderr.on('data', (d) => { hata += d })
    p.on('error', reddet)
    p.on('close', (kod) => (kod === 0 ? coz(Buffer.concat(parcalar)) : reddet(new Error(`ffmpeg ${kod}: ${hata.slice(-200)}`))))
    p.stdin.end(wav)
  })
}

async function seslendir(metin) {
  const r = await fetch(`http://127.0.0.1:${PIPER_PORT}/synthesize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Cümle aralarında kısa bir es: yaşlı dinleyici için daha anlaşılır
    body: JSON.stringify({ text: metin, sentence_silence: 0.35, length_scale: 1.05 }),
  })
  if (!r.ok) throw new Error(`Piper HTTP ${r.status}`)
  return mp3(Buffer.from(await r.arrayBuffer()))
}

function govdeOku(req) {
  return new Promise((coz, reddet) => {
    let d = ''
    req.setEncoding('utf8')
    req.on('data', (p) => { d += p; if (d.length > 20000) reddet(new Error('Metin çok uzun.')) })
    req.on('end', () => coz(d))
    req.on('error', reddet)
  })
}

await piperHazir()
http.createServer(async (req, res) => {
  try {
    if (req.url === '/saglik') return res.end('ok')
    if (req.url === '/yaziya' && req.method === 'POST') {
      const t0 = Date.now()
      const sonuc = await yaziya(await ikiliOku(req))
      console.log(`[yazı] "${sonuc.text}" (${((Date.now() - t0) / 1000).toFixed(1)} sn)`)
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      return res.end(JSON.stringify(sonuc))
    }
    if (req.url !== '/konus' || req.method !== 'POST') { res.writeHead(404); return res.end() }
    const { metin } = JSON.parse(await govdeOku(req))
    if (!metin || typeof metin !== 'string') { res.writeHead(400); return res.end('metin gerekli') }
    const t0 = Date.now()
    const ses = await seslendir(metin.slice(0, EN_UZUN))
    console.log(`[ses] ${metin.length} karakter -> ${(ses.length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)} sn`)
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': ses.length, 'Content-Disposition': 'attachment; filename="tarla-ajani.mp3"' })
    res.end(ses)
  } catch (e) {
    console.error(`[ses] hata: ${e.message}`)
    if (!res.headersSent) { res.writeHead(500); res.end('ses üretilemedi') }
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Ses servisi hazır: http://127.0.0.1:${PORT}/konus`))
