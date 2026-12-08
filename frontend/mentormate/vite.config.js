import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development, forward API calls to the Express backend.
    // Set API_PROXY_TARGET to point at a backend on another port.
    proxy: {
      '/api': process.env.API_PROXY_TARGET || 'http://localhost:5001',
    },
  },
})
