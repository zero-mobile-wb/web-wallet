import './polyfills'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

async function boot() {
  try {
    const { default: App } = await import('./App.tsx')
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  } catch (err) {
    console.error('[Zero Wallet] Failed to boot:', err)
    const root = document.getElementById('root')
    if (root && !root.childElementCount) {
      root.innerHTML =
        '<div style="padding:24px;font-family:system-ui,sans-serif;text-align:center">Unable to load Zero Wallet. Please refresh the page.</div>'
    }
  }
}

void boot()
