import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:8000'
  const buildDate =
    env.VITE_BUILD_DATE ||
    process.env.VITE_BUILD_DATE ||
    process.env.BUILD_DATE ||
    new Date().toISOString().slice(0, 10)

  return {
    define: {
      __BUILD_DATE__: JSON.stringify(buildDate),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['apple-touch-icon.png', 'pwa-icon.svg', 'pwa-192.png', 'pwa-512.png'],
        manifest: {
          name: 'SubTrack',
          short_name: 'SubTrack',
          description: 'Private group expenses, simply split.',
          theme_color: '#171923',
          background_color: '#F6F6F2',
          display: 'standalone',
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
        },
      }),
    ],
    server: {
      port: 5173,
      proxy: {
        '/auth': apiTarget,
        '/feedback': apiTarget,
        '/groups': apiTarget,
        '/expenses': apiTarget,
        '/settlements': apiTarget,
        '/users': apiTarget,
        '/notifications': apiTarget,
        '/admin': apiTarget,
      },
    },
  }
})