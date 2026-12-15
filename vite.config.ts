import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    nodePolyfills({
      include: ['buffer'],
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
    }),
  ],
  optimizeDeps: {
    include: ['buffer'],
  },
  server: {
    host: true,
    port: 5173,
    // Browser calls to api.mainnet-beta.solana.com are Cloudflare-blocked
    // (403), so the app POSTs to same-origin /solana-rpc and Vite proxies
    // it server-side. Production uses the matching rewrite in vercel.json.
    proxy: {
      '/solana-rpc': {
        target: 'https://api.mainnet-beta.solana.com',
        changeOrigin: true,
        rewrite: () => '/',
        // Cloudflare 403s when a browser Origin header is forwarded
        // ("Access forbidden"). Strip it so the upstream sees a plain
        // server-side request, exactly like the curl calls that succeed.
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
})
