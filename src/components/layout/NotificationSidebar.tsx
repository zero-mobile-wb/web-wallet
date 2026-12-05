import { useState, useEffect } from 'react'
import { Bell, X, ArrowRight, CheckCircle2, AlertTriangle, Loader2, ChevronRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

interface NotificationItem {
  id: string
  title: string
  body: string
  kind: 'va_migration' | 'kyc_pending' | 'general' | 'receive' | 'send'
  read: boolean
  createdAt: string
  action?: 'migrate_va' | 'complete_kyc' | 'none'
}

export default function NotificationSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { account, needsBitnobMigration, token } = useAuth()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    // Build default notifications based on account state
    const items: NotificationItem[] = []

    // Default VA migration notification for existing users with old VA
    const hasOldVA = account?.virtualAccount?.account_number && !account?.bitnobVirtualAccount?.account_number
    if (needsBitnobMigration || hasOldVA) {
      items.push({
        id: 'va_migration_default',
        title: 'Migrate your virtual account',
        body: 'Your NGN virtual account is moving to Bitnob. Complete KYC to create your new Bitnob VA — your old Flutterwave VA will be removed.',
        kind: 'va_migration',
        read: false,
        createdAt: new Date().toISOString(),
        action: 'migrate_va',
      })
    }

    // KYC pending notification
    if (account && !account.verified) {
      items.push({
        id: 'kyc_pending',
        title: 'Complete your KYC',
        body: 'Finish identity verification (BVN, phone, date of birth) to unlock your Bitnob virtual account and NGN deposits.',
        kind: 'kyc_pending',
        read: false,
        createdAt: new Date(Date.now() - 60000).toISOString(),
        action: 'complete_kyc',
      })
    }

    // Sample general notification
    items.push({
      id: 'welcome',
      title: 'Welcome to Zero Wallet',
      body: 'Your wallet is ready. Send, receive, and swap tokens with zero fees.',
      kind: 'general',
      read: true,
      createdAt: new Date(Date.now() - 300000).toISOString(),
      action: 'none',
    })

    setNotifications(items)
    setUnreadCount(items.filter(n => !n.read).length)
  }, [account, needsBitnobMigration, token])

  const handleAction = (action: NotificationItem['action']) => {
    onClose()
    if (action === 'migrate_va') {
      navigate('/settings?tab=migration')
    } else if (action === 'complete_kyc') {
      navigate('/settings?tab=migration')
    }
  }

  const markRead = (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n))
    setUnreadCount(prev => Math.max(0, prev - 1))
  }

  if (!open) return null

  return (
    <div
      className="fixed top-24 right-4 z-50 w-96 rounded-2xl border border-gray-100 shadow-2xl bg-white flex flex-col overflow-hidden"
      style={{ marginRight: '16px', marginTop: '24px' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50">
        <div className="flex items-center gap-2">
          <Bell size={20} className="text-gray-600" />
          <h3 className="font-semibold text-black">Notifications</h3>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500"
        >
          <X size={16} strokeWidth={2} />
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {notifications.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <CheckCircle2 size={32} className="mx-auto text-gray-300 mb-3" />
            <p className="text-sm text-gray-500">No new notifications</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => { markRead(n.id); handleAction(n.action) }}
                className={`px-5 py-4 cursor-pointer hover:bg-gray-50 transition-colors flex items-start gap-3 ${!n.read ? 'bg-blue-50/30 border-l-2 border-blue-500 pl-4' : ''}`}
              >
                <div className="flex items-center gap-2 mt-0.5">
                  {n.kind === 'va_migration' && <AlertTriangle size={16} className="text-amber-600" />}
                  {n.kind === 'kyc_pending' && <AlertTriangle size={16} className="text-amber-600" />}
                  {n.kind === 'general' && <Bell size={16} className="text-gray-400" />}
                  {n.kind === 'receive' && <CheckCircle2 size={16} className="text-green-600" />}
                  {n.kind === 'send' && <ChevronRight size={16} className="text-gray-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-semibold text-gray-900 truncate">{n.title}</h4>
                  <p className="text-xs text-gray-600 mt-1 line-clamp-2">{n.body}</p>
                  <p className="text-[10px] text-gray-400 mt-2">{new Date(n.createdAt).toLocaleDateString()}</p>
                </div>
                {n.action && !n.read && (
                  <ArrowRight size={14} className="text-gray-400 shrink-0" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 py-3 border-t border-gray-100 bg-gray-50 text-center">
        <button
          onClick={onClose}
          className="text-xs text-gray-500 hover:text-gray-700 underline"
        >
          Mark all as read
        </button>
      </div>
    </div>
  )
}
