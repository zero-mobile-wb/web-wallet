import './polyfills'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { env } from './lib/env'

async function boot() {
  try {
    const root = createRoot(document.getElementById('root')!)
    if (env.maintenanceMode) {
      const { default: MaintenanceScreen } = await import('./pages/MaintenanceScreen')
      root.render(
        <StrictMode>
          <MaintenanceScreen />
        </StrictMode>,
      )
      return
    }
    const { default: App } = await import('./App.tsx')
    root.render(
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
