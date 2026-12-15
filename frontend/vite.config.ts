import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Listen on the local network too, so phones on the same Wi-Fi can open the
  // dev site (e.g. to scan the Demo Day QR code).
  server: { host: true },
})
