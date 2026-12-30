// Vercel fonksiyonu: GET /api/sabah-sorusu -> dün gece uyarı gitmiş tarlalara "Dün gece don vurdu mu?"
// (vercel.json "crons": 06.00 UTC = Türkiye 09.00; Vercel o saat içinde bir dakikada çalıştırır)
import { gorevAdresi } from '../sunucu/gorev-adresi.mjs'
import { sabahGorevi } from '../sunucu/sabah-gorevi.mjs'

export default gorevAdresi('sabah', sabahGorevi)
