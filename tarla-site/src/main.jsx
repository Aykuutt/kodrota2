import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import UyduView from './UyduView.jsx'
import Tanitim from './Tanitim.jsx'
import Giris from './Giris.jsx'
import CiftciPanel from './CiftciPanel.jsx'
import './styles.css'

// Sayfalar: #hikaye kaydırmalı 3D hikâye, #uydu gerçek uydu verisi (örnek tarla),
// #giris giriş ekranı, #ciftci çiftçi paneli (canlı veri), diğer her şey tanıtım sayfası.
// Tanıtım içindeki #ozellikler gibi bağlantılar sayfa değiştirmez, sadece kaydırır.
const SAYFALAR = { '#hikaye': App, '#uydu': UyduView, '#giris': Giris, '#ciftci': CiftciPanel }
const sayfaAdi = () => (SAYFALAR[window.location.hash] ? window.location.hash : 'tanitim')

const ilk = sayfaAdi()
const Sayfa = SAYFALAR[ilk] || Tanitim
document.body.dataset.sayfa = ilk.replace('#', '')
window.addEventListener('hashchange', () => {
  if (sayfaAdi() !== ilk) window.location.reload()
})

createRoot(document.getElementById('root')).render(<Sayfa />)
