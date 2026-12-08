import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // Default to active tunnel or local backend; override via VITE_API_BASE_URL in .env.development.local
  const defaultTarget = 'https://fiddling-suitably-cusp.ngrok-free.dev'
  const apiTarget = (env.VITE_API_BASE_URL || env.REACT_APP_API_BASE_URL || defaultTarget).trim().replace(/\/+$/, '')
  console.log(`[Vite Proxy] Effective /api target: ${apiTarget}`)

  return {
    plugins: [react({ jsxImportSource: '@pms/i18n' })],
    resolve: { alias: { '@pms/i18n': fileURLToPath(new URL('./src/i18n', import.meta.url)) } },
    optimizeDeps: { exclude: ['@pms/i18n/jsx-runtime', '@pms/i18n/jsx-dev-runtime'] },
    server: {
      host: '0.0.0.0',
      port: 5000,
      watch: {
        ignored: ['**/.vs/**', '**/Backend/**', '**/obj/**', '**/bin/**'],
      },
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          headers: { 'ngrok-skip-browser-warning': 'true' },
        },
      },
    },
  }
})
