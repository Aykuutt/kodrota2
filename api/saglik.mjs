// Vercel fonksiyonu: GET /api/saglik -> sunucu ayakta mı, CDSE bilgileri tanımlı mı
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.status(200).json({
    durum: 'ok',
    cdse: Boolean(process.env.CDSE_CLIENT_ID && process.env.CDSE_CLIENT_SECRET),
  })
}
