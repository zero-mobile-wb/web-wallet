import { lazy, Suspense, useState, type ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { Menu, Bell } from 'lucide-react'
import { PrivyProvider, usePrivyAuth } from './lib/privy.tsx'
import { AuthProvider } from './contexts/AuthContext'
import LoginPage from './pages/LoginPage'
import Dashboard from './pages/Dashboard'
import TokensPage from './pages/TokensPage'
import WalletPage from './pages/WalletPage'
import BillsPage from './pages/BillsPage'
import ReceivePage from './pages/ReceivePage'
import TransactionsPage from './pages/TransactionsPage'
import TransactionDetailPage from './pages/TransactionDetailPage'
import MerchantsPage from './pages/MerchantsPage'
import SettingsPage from './pages/SettingsPage'
import PayoutPage from './features/payout/PayoutPage'
import PaymentSuccessPage from './pages/PaymentSuccessPage'
import PublicInvoicePage from './pages/PublicInvoicePage'
import PublicCheckoutPage from './pages/PublicCheckoutPage'
import MerchantOnboardingPage from './features/merchant/pages/MerchantOnboardingPage'
import MerchantDashboardPage from './features/merchant/pages/MerchantDashboardPage'
import MerchantInvoicesPage from './features/merchant/pages/MerchantInvoicesPage'
import MerchantInvoiceCreatePage from './features/merchant/pages/MerchantInvoiceCreatePage'
import MerchantCheckoutsPage from './features/merchant/pages/MerchantCheckoutsPage'
import MerchantCheckoutCreatePage from './features/merchant/pages/MerchantCheckoutCreatePage'
import MerchantTransactionsPage from './features/merchant/pages/MerchantTransactionsPage'
import Sidebar from './components/layout/Sidebar'
import NotificationSidebar from './components/layout/NotificationSidebar'
import SetupModal from './components/auth/ZerospendSetupModal'
import Header from './components/layout/Header'
import SquareMorphLoader from './components/SquareMorphLoader'
import './App.css'

const OnOffRampPage = lazy(() => import('./pages/OnOffRampPage'))

function FullScreenLoader() {
  return (
    <div className="min-h-screen bg-white flex items-center justify-center">
      <SquareMorphLoader label="Loading Zero Wallet…" />
    </div>
  )
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { ready, authenticated } = usePrivyAuth()
  if (!ready) return <FullScreenLoader />
  if (!authenticated) return <Navigate to="/login" replace />
  return <>{children}</>
}

function PublicRoute({ children }: { children: ReactNode }) {
  const { ready, authenticated } = usePrivyAuth()
  if (!ready) return <FullScreenLoader />
  if (authenticated) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

function DashboardLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)

  return (
    <div className="min-h-screen bg-white text-black overflow-x-hidden">
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
        />
      )}

      {/* Mobile top bar */}
      <div className="app-mobile-bar md:hidden fixed top-0 inset-x-0 z-40 h-14 bg-white border-b border-gray-200 flex items-center px-3 print:hidden">
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="w-10 h-10 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-600"
        >
          <Menu size={20} />
        </button>
        <span className="ml-2 text-base font-bold tracking-tight text-black">Zero Wallet</span>
        <div className="ml-auto">
          <button
            onClick={() => setNotifOpen(true)}
            aria-label="Notifications"
            className="w-10 h-10 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-600 relative"
          >
            <Bell size={20} />
          </button>
        </div>
      </div>

      <div
        className={`app-shell transition-all duration-300 ease-in-out min-h-screen pt-14 md:pt-0 print:ml-0 print:pt-0 ${
          collapsed ? 'md:ml-20' : 'md:ml-72'
        }`}
      >
        {/* Header with merchant toggle */}
        <Header />

        <Outlet
          context={{
            onOpenZerospendSetup: () => setSetupOpen(true),
          }}
        />
      </div>
      {setupOpen && (
        <SetupModal onDone={() => setSetupOpen(false)} />
      )}
      {notifOpen && (
        <NotificationSidebar open={notifOpen} onClose={() => setNotifOpen(false)} />
      )}
    </div>
  )
}

export default function App() {
  return (
    <PrivyProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
            <Route path="/payment/success" element={<PaymentSuccessPage />} />
            <Route path="/invoice/:reference" element={<PublicInvoicePage />} />
            <Route path="/checkout/:reference" element={<PublicCheckoutPage />} />
            <Route
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/tokens" element={<TokensPage />} />
              <Route path="/wallet" element={<WalletPage />} />
              <Route path="/ramp" element={<Suspense fallback={<FullScreenLoader />}><OnOffRampPage /></Suspense>} />
              <Route path="/bills" element={<BillsPage />} />
              <Route path="/airtime" element={<Navigate to="/bills" replace />} />
              <Route path="/receive" element={<ReceivePage />} />
              <Route path="/transactions" element={<TransactionsPage />} />
              <Route path="/transactions/:reference" element={<TransactionDetailPage />} />
              <Route path="/merchants" element={<MerchantsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/payout" element={<PayoutPage />} />
              {/* Merchant routes */}
              <Route path="/merchant/onboarding" element={<MerchantOnboardingPage />} />
              <Route path="/merchant/dashboard" element={<MerchantDashboardPage />} />
              <Route path="/merchant/invoices" element={<MerchantInvoicesPage />} />
              <Route path="/merchant/invoices/new" element={<MerchantInvoiceCreatePage />} />
              <Route path="/merchant/invoices/:id" element={<MerchantDashboardPage />} />
              <Route path="/merchant/checkouts" element={<MerchantCheckoutsPage />} />
              <Route path="/merchant/checkouts/new" element={<MerchantCheckoutCreatePage />} />
              <Route path="/merchant/checkouts/:id" element={<MerchantDashboardPage />} />
              <Route path="/merchant/transactions" element={<MerchantTransactionsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </PrivyProvider>
  )
}
