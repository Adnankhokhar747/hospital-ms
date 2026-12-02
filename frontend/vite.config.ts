import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Laravel runs on :8000 (php artisan serve); /api calls are forwarded there.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
