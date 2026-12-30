// Vercel fonksiyonu: GET /api/don-uyarisi -> her akşam don uyarısı (vercel.json "crons": 15.00 ve 16.00 UTC =
// Türkiye 18.00 ve 19.00). İkinci çalışma sadece bakılmamış ya da hata vermiş tarlaları dener.
import { gorevAdresi } from '../sunucu/gorev-adresi.mjs'
import { donGorevi } from '../sunucu/don-gorevi.mjs'

export default gorevAdresi('don', donGorevi)
