import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    'import.meta.env.VITE_API_BASE': JSON.stringify(process.env.VITE_API_BASE || ''),
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify(process.env.VITE_API_BASE_URL || ''),
  },
  server: {
    port: 5173,
    proxy: {
      '/auth': 'http://localhost:3002',
      '/groups': 'http://localhost:3002',
      '/expenses': 'http://localhost:3002',
      '/settlements': 'http://localhost:3002',
      '/users': 'http://localhost:3002',
      '/notifications': 'http://localhost:3002',
      '/admin': 'http://localhost:3002',
    },
  },
})