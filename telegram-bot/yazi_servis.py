# Ses -> yazı servisi: Whisper (faster-whisper), bu bilgisayarda çalışır, hesap gerekmez.
# ses-servis.mjs bunu başlatır ve kullanır:  POST http://127.0.0.1:5006/yaziya  (gövde: 16 kHz mono WAV)  ->  {"text": "..."}
# Model bir kez yüklenir, hafızada kalır. Sadece 127.0.0.1'den erişilir.
#
# Ayarlar (ortam değişkeni): WHISPER_MODEL (model klasörü), WHISPER_PORT (5006)

import io
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock

from faster_whisper import WhisperModel

# Varsayılan: Whisper small (bu dizüstünde ~3 sn). Daha doğru ama ~13 sn süren large-v3-turbo için:
#   WHISPER_MODEL=C:\Users\<sen>\tarla-ajani-bot\whisper-model
MODEL = os.environ.get("WHISPER_MODEL", os.path.join(os.path.expanduser("~"), "tarla-ajani-bot", "whisper-small"))
PORT = int(os.environ.get("WHISPER_PORT", "5006"))
# Tarım sözcüklerini doğru yazsın diye ipucu
IPUCU = "Çiftçi tarlası hakkında soru soruyor: don, ayaz, sulama, yağmur, ilaçlama, hastalık, elma, kiraz, zeytin, yonca, şeker pancarı."

t0 = time.time()
model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)
kilit = Lock()  # model aynı anda tek iş yapsın
print(f"Whisper hazır ({time.time() - t0:.1f} sn)", flush=True)


class Isleyici(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, kod, veri):
        govde = json.dumps(veri, ensure_ascii=False).encode("utf-8")
        self.send_response(kod)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(govde)))
        self.end_headers()
        self.wfile.write(govde)

    def do_GET(self):
        if self.path == "/saglik":
            return self._json(200, {"durum": "ok"})
        self._json(404, {"hata": "yok"})

    def do_POST(self):
        if self.path != "/yaziya":
            return self._json(404, {"hata": "yok"})
        uzunluk = int(self.headers.get("Content-Length", "0"))
        if uzunluk <= 0 or uzunluk > 25 * 1024 * 1024:
            return self._json(400, {"hata": "ses boş ya da çok büyük"})
        ses = self.rfile.read(uzunluk)
        try:
            t = time.time()
            with kilit:
                parcalar, _ = model.transcribe(io.BytesIO(ses), language="tr", initial_prompt=IPUCU, beam_size=5, vad_filter=True)
                metin = " ".join(p.text.strip() for p in parcalar).strip()
            print(f"[yazı] {len(ses) // 1024} KB -> {len(metin)} karakter, {time.time() - t:.1f} sn", flush=True)
            self._json(200, {"text": metin})
        except Exception as e:  # noqa: BLE001
            print(f"[yazı] hata: {e}", file=sys.stderr, flush=True)
            self._json(500, {"hata": "ses yazıya çevrilemedi"})


ThreadingHTTPServer(("127.0.0.1", PORT), Isleyici).serve_forever()
