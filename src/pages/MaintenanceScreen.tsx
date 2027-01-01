import { RefreshCw, Wrench } from 'lucide-react'

export default function MaintenanceScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-5 py-12 text-gray-950">
      <section className="w-full max-w-lg text-center" aria-labelledby="maintenance-title">
        <div className="mx-auto mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-green-800 text-white shadow-sm">
          <Wrench size={24} strokeWidth={1.8} aria-hidden />
        </div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-green-800">Zero Wallet</p>
        <h1 id="maintenance-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">We’ll be back shortly</h1>
        <p className="mx-auto mt-4 max-w-md text-base leading-7 text-gray-600">
          Zero Wallet is temporarily unavailable while we carry out maintenance. Please check back soon.
        </p>
        <div className="mx-auto mt-8 inline-flex items-center gap-2 rounded-full border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700" role="status">
          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden />
          Maintenance in progress
        </div>
        <div className="mt-8">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-green-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-green-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2"
          >
            <RefreshCw size={16} aria-hidden />
            Refresh page
          </button>
        </div>
      </section>
    </main>
  )
}
