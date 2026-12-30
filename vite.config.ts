import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version?: string }

type VersionInfo = {
  version: string
  buildId: string
  buildDate: string
}

function appVersionPlugin(info: VersionInfo): Plugin {
  const payload = JSON.stringify(info)

  return {
    name: 'subtrack-app-version',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
        res.end(payload)
      })
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      })
    },
  }
}

function getAutoVersion(baseVersion: string): string {
  try {
    const isShallow = execSync('git rev-parse --is-shallow-repository', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim()
    if (isShallow === 'true') return baseVersion

    const commitCount = parseInt(
      execSync('git rev-list --count HEAD', {
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim(),
      10,
    )
    if (!Number.isFinite(commitCount) || commitCount <= 0) return baseVersion

    const [major = '1', minor = '0', patch = '0'] = baseVersion.split('.')
    const computedPatch = Math.max(parseInt(patch, 10) || 0, commitCount - 109)
    return `${major}.${minor}.${computedPatch}`
  } catch {
    return baseVersion
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:3001'
  const buildDate =
    env.VITE_BUILD_DATE ||
    process.env.VITE_BUILD_DATE ||
    process.env.BUILD_DATE ||
    new Date().toISOString().slice(0, 10)
  const baseVersion = pkg.version || '1.0.2'
  const version =
    env.VITE_APP_VERSION ||
    process.env.VITE_APP_VERSION ||
    getAutoVersion(baseVersion)
  // A new build ID is generated for every deployment. Clients poll
  // /version.json and show the update notice when this ID changes.
  const buildId =
    env.VITE_BUILD_ID ||
    process.env.VITE_BUILD_ID ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    `${buildDate}-${Date.now()}`

  return {
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __BUILD_DATE__: JSON.stringify(buildDate),
    },
    plugins: [
      react(),
      tailwindcss(),
      appVersionPlugin({ version, buildId, buildDate }),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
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
          skipWaiting: false,
          clientsClaim: false,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/version\.json$/],
          runtimeCaching: [
            {
              urlPattern: /\/version\.json(\?.*)?$/,
              handler: 'NetworkOnly',
              options: {
                cacheName: 'app-version',
              },
            },
          ],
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
        '/financial': apiTarget,
        '/personal-expenses': apiTarget,
        '/subscriptions': apiTarget,
        '/trips': apiTarget,
        '/admin': apiTarget,
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Extract the heavy animation library into its own vendor chunk so the
          // main entry chunk (on the critical render path) stays smaller and the
          // animation code can load in parallel. Route chunks that use `motion`
          // reference this vendor chunk instead of duplicating code.
          manualChunks: (id) => {
            if (id.includes('framer-motion') || id.includes('motion-dom') || id.includes('motion-utils')) {
              return 'vendor-framer-motion';
            }
          },
        },
      },
    },
  }
})
