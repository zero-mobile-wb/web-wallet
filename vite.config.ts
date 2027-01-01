import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const rpcFastUrl = env.VITE_RPCFAST_URL || 'https://api.mainnet-beta.solana.com'

  let rpcTarget = 'https://api.mainnet-beta.solana.com'
  let rpcPath = '/'
  try {
    const u = new URL(rpcFastUrl)
    rpcTarget = u.origin
    rpcPath = `${u.pathname}${u.search}`
  } catch { /* keep public RPC fallback */ }


  return {
    plugins: [react(), tailwindcss()],
    define: {
      global: {},
    },
    optimizeDeps: {
      include: ['buffer'],
    },
    server: {
      host: true,
      port: 5173,
      // Same-origin RPC proxies. /solana-rpc targets RPCFast for account and
      // balance reads; /solana-history-rpc targets public mainnet-beta because
      // RPCFast does not index historical signatures/transactions.
      proxy: {
        '/solana-rpc': {
          target: rpcTarget,
          changeOrigin: true,
          rewrite: () => rpcPath,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin')
              proxyReq.removeHeader('referer')
            })
          },
        },
        '/solana-history-rpc': {
          target: 'https://api.mainnet-beta.solana.com',
          changeOrigin: true,
          rewrite: () => '/',
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin')
              proxyReq.removeHeader('referer')
              proxyReq.setHeader('User-Agent', 'curl/8.5.0')
            })
          },
        },
      },
      allowedHosts: [
        'precontinental-uninfected-monty.ngrok-free.dev',
        '.ngrok-free.dev',
        '.ngrok-free.app',
      ],
    },
  }
})
