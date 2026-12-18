import { useState, useEffect, useCallback } from 'react'
import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  FileText,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Send,
  Clock,
  Store,
  Receipt,
  CreditCard,
  Phone,
  List,
  ChevronDown,
  ArrowUpCircle,
  ArrowDownCircle,
  RefreshCw,
} from 'lucide-react'
import { NavLink, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import { mapPrivyUser, usePrivyAuth } from '../../lib/privy.tsx'
import { useAuth } from '../../contexts/AuthContext'
import { zerospendApi } from '../../services/zerospend'
import zeroLogo from '../../assets/zero-logo.png'

interface NavItem {
  href: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  merchantOnly?: boolean
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/wallet', label: 'Actions', icon: ArrowLeftRight },
  { href: '/tokens', label: 'Tokens', icon: Wallet },
  { href: '/payout', label: 'Payout', icon: Send },
  { href: '/transactions', label: 'Transactions', icon: FileText },
  { href: '/merchants', label: 'Merchants', icon: Store },
  { href: '/settings', label: 'Settings', icon: Settings },
]

const MERCHANT_NAV: NavItem[] = [
  { href: '/merchant/dashboard', label: 'Dashboard', icon: LayoutDashboard, merchantOnly: true },
  { href: '/merchant/invoices', label: 'Invoices', icon: Receipt, merchantOnly: true },
  { href: '/merchant/checkouts', label: 'Checkouts', icon: CreditCard, merchantOnly: true },
  { href: '/merchant/transactions', label: 'All Transactions', icon: List, merchantOnly: true },
  { href: '/settings', label: 'Settings', icon: Settings, merchantOnly: true },
]

interface Props {
  collapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onMobileClose: () => void
}

export default function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }: Props) {
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const { account, logout: zsLogout } = useAuth()
  const { logout: privyLogout } = usePrivyAuth()
  const navigate = useNavigate()
  const location = useLocation()

const [vaBalance, setVaBalance] = useState<number | null>(null)
const [balanceLoading, setBalanceLoading] = useState(false)
const [actionsOpen, setActionsOpen] = useState(false)
const [searchParams] = useSearchParams()

const ACTION_ITEMS: { id: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'send-token', label: 'Send Token', icon: Send },
  { id: 'onramp', label: 'Onramp', icon: ArrowUpCircle },
  { id: 'offramp', label: 'Offramp', icon: ArrowDownCircle },
  { id: 'send-naira', label: 'Send Naira', icon: CreditCard },
  { id: 'receive', label: 'Receive USDC', icon: RefreshCw },
  { id: 'airtime', label: 'Buy Airtime', icon: Phone },
]

  const loadBalance = useCallback(() => {
    if (!account?.bitnobVirtualAccount?.account_number) return
    setBalanceLoading(true)
    zerospendApi.vaBalance(account.token || '')
      .then((bal) => setVaBalance(bal.available || 0))
      .catch(() => {})
      .finally(() => setBalanceLoading(false))
  }, [account?.bitnobVirtualAccount?.account_number, account?.token])

  useEffect(() => {
    loadBalance()
    // Refetch on tab focus, route change, and after a withdrawal (custom event).
    const onFocus = () => loadBalance()
    const onRefresh = () => loadBalance()
    window.addEventListener('focus', onFocus)
    window.addEventListener('zs:balance-refresh', onRefresh)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('zs:balance-refresh', onRefresh)
    }
  }, [loadBalance, location.pathname])

  const handleLogout = () => {
    privyLogout()
    zsLogout()
    navigate('/login', { replace: true })
  }

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-50 bg-white border-r border-gray-200 flex flex-col w-72 transition-all duration-300 ease-in-out ${
        collapsed ? 'md:w-20' : 'md:w-72'
      } ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
    >
      <div className="flex items-center justify-between h-16 px-4 border-b border-gray-200 shrink-0">
        {!collapsed && (
          <div className="flex items-center gap-2">
            <img src={zeroLogo} alt="Zero Logo" className="w-7 h-7 rounded-lg object-cover" />
            <span className="text-lg font-bold tracking-tight text-black">Zero Wallet</span>
          </div>
        )}
        <button
          onClick={() => {
            if (mobileOpen) onMobileClose()
            else onToggle()
          }}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500"
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>

      <nav className="p-3 space-y-1">
        {!(account?.isMerchant && account?.merchantProfile?.isActive) && NAV.map((item) => {
          if (item.href === '/wallet') {
            const Icon = item.icon
            const activeFlow = (searchParams.get('action') || '') as string
            const isWallet = location.pathname === '/wallet'
            return (
              <div key={item.href} className="space-y-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    if (mobileOpen) onMobileClose()
                    setActionsOpen((o) => !o)
                  }}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                    isWallet ? 'bg-green-800 text-white' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                  <ChevronDown
                    className={`w-4 h-4 ml-auto shrink-0 transition-transform duration-200 ${actionsOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {actionsOpen && !collapsed && (
                  <div className="ml-8 space-y-0.5 border-l-2 border-gray-100 pl-3">
                    {ACTION_ITEMS.map((a) => {
                      const AIcon = a.icon
                      const itemActive = activeFlow === a.id || (activeFlow === '' && a.id === 'offramp')
                      return (
                        <button
                          key={a.id}
                          onClick={(e) => {
                            e.stopPropagation()
                            setActionsOpen(false)
                            if (mobileOpen) onMobileClose()
                          if (a.id === 'airtime') navigate('/airtime')
                          else if (a.id === 'receive') navigate('/receive')
                          else navigate(`/wallet?action=${a.id}`, { replace: true })
                          }}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                            itemActive
                              ? 'bg-green-800 text-white'
                              : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                          }`}
                        >
                          <AIcon className="w-4 h-4 shrink-0" />
                          <span>{a.label}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          }

          const Icon = item.icon
          return (
            <NavLink
              key={item.href}
              to={item.href}
              end
              title={collapsed ? item.label : undefined}
              onClick={() => {
                if (mobileOpen) onMobileClose()
              }}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                  isActive
                    ? 'bg-green-800 text-white'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                }`
              }
            >
              <Icon className="w-5 h-5 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          )
        })}

        {/* Merchant section */}
        {account?.isMerchant && account?.merchantProfile?.isActive && (
          <>
            <div className="pt-2 pb-1 px-3">
              <h3 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-2">
                <Store className="w-3 h-3" />
                Merchant
              </h3>
            </div>
            {MERCHANT_NAV.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.href}
                  to={item.href}
                  end
                  title={collapsed ? item.label : undefined}
                  onClick={() => {
                    if (mobileOpen) onMobileClose()
                  }}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                      isActive
                        ? 'bg-green-800 text-white'
                        : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                    }`
                  }
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              )
            })}
          </>
        )}
      </nav>

      <div className="mt-auto shrink-0">
        {!collapsed && (
          <div className="px-4 pb-3">
            <div className="rounded-xl bg-gray-50 border border-gray-100 p-3 space-y-2">
              <h3 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Account</h3>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider shrink-0">Wallet</span>
                <span className="text-xs font-mono text-black truncate">{privyUser?.walletAddress || '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider shrink-0">Email</span>
                <span className="text-xs text-gray-600 truncate">{privyUser?.email || account?.email || '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider shrink-0">Acct No.</span>
                <span className="text-xs font-medium text-gray-600 truncate">
                  {account?.bitnobVirtualAccount?.account_number || account?.virtualAccount?.account_number || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider shrink-0">Balance</span>
                <span className="text-xs font-medium text-gray-900 truncate flex items-center gap-1">
                  {balanceLoading && vaBalance == null ? (
                    <Clock size={12} className="animate-spin text-gray-400" />
                  ) : (
                    <>₦{Number(vaBalance ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</>
                  )}
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="border-t border-gray-100 p-3">
          <button
            onClick={handleLogout}
            title={collapsed ? 'Logout' : undefined}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 text-gray-600 hover:bg-gray-50 hover:text-black"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </div>
    </aside>
  )
}