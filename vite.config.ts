import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Settings come from ONE variable, APP_CONFIG (a JSON object), in client-ui/.env, this app's own env
// file. The dev server proxies the API so the browser talks to one origin (no CORS in dev).
// For a production build set api_url to the API base and add this app's origin to the backend's
// app.web_origins. VITE_API_URL (the Dockerfile's build arg) wins over APP_CONFIG.
type WebConfig = { api_proxy_target?: string; api_url?: string }

const KNOWN = new Set(['api_proxy_target', 'api_url'])

function webConfig(raw: string | undefined): WebConfig {
  if (!raw?.trim()) return {}
  let cfg: unknown
  try {
    cfg = JSON.parse(raw)
  } catch (e) {
    throw new Error(`APP_CONFIG in client-ui/.env is not valid JSON: ${(e as Error).message}`)
  }
  if (typeof cfg !== 'object' || cfg === null || Array.isArray(cfg)) throw new Error('APP_CONFIG in client-ui/.env must be a JSON object')
  const unknown = Object.keys(cfg).filter((k) => !KNOWN.has(k))
  if (unknown.length) throw new Error(`APP_CONFIG in client-ui/.env has unknown settings: ${unknown.join(', ')}`)
  return cfg as WebConfig
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const web = webConfig(process.env.APP_CONFIG || env.APP_CONFIG)
  const target = web.api_proxy_target || 'http://localhost:1000'
  const apiURL = process.env.VITE_API_URL || web.api_url || ''
  return {
    plugins: [react()],
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify(apiURL) },
    server: {
      port: 1001,
      strictPort: true,
      proxy: {
        '/v1': { target, changeOrigin: true },
        '/pay': { target, changeOrigin: true },
      },
    },
  }
})
