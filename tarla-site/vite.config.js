import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Geliştirirken /api istekleri uydu-servis/sunucu.mjs'e (port 8787) gider.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:8787' } },
})
