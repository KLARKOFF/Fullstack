import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  server: { proxy: { '/api': 'http://localhost:8000' } },
  plugins: [react()],
  resolve: {
    // Алиас @/ → src/, чтобы писать '@/shared/ui' вместо '../../../shared/ui'
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
