import { useState, useCallback, useEffect } from 'react'
import { LazorkitProvider, useWallet } from '@lazorkit/wallet'

const LAZORKIT_PORTAL_URL = import.meta.env.VITE_LAZORKIT_PORTAL_URL || 'https://portal.lazor.sh'
const LAZORKIT_PAYMASTER_URL = import.meta.env.VITE_LAZORKIT_PAYMASTER_URL || 'https://kora.mainnet.lazorkit.com'
const LAZORKIT_RPC_URL = import.meta.env.VITE_LAZORKIT_RPC_URL || import.meta.env.VITE_RPCFAST_URL || 'https://api.mainnet-beta.solana.com'

const paymasterConfig = { paymasterUrl: LAZORKIT_PAYMASTER_URL }

export default function PasskeyCreateWallet({ onCreated }: { onCreated: () => void }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [secureContext, setSecureContext] = useState<boolean | null>(null)
  const { connect, vaultPubkey, isConnected, isConnecting, error: walletError } = useWallet()

  useEffect(() => {
    setSecureContext(Boolean(window.isSecureContext))
  }, [])

  const handleCreate = useCallback(async () => {
    setLoading(true)
    setError(null)
    if (!window.isSecureContext) {
      setError('Passkeys require HTTPS. Please open the site over a secure connection.')
      setLoading(false)
      return
    }
    try {
      await connect({
        feeMode: 'paymaster',
        onSuccess: () => {
          setLoading(false)
          onCreated()
        },
        onFail: (err) => {
          setLoading(false)
          setError(err?.message || 'Passkey wallet creation failed.')
        },
      })
    } catch (err: any) {
      setLoading(false)
      setError(err?.message || 'Passkey creation failed. Try again.')
    }
  }, [connect, onCreated])

  if (isConnected && vaultPubkey) {
    onCreated()
    return null
  }

  if (secureContext === false) {
    return (
      <div className="flex flex-col items-center gap-3 py-4">
        <p className="text-sm text-red-600 text-center">
          Passkeys require HTTPS. Please open Zero Wallet over a secure connection.
        </p>
      </div>
    )
  }

  return (
    <LazorkitProvider
      cluster="mainnet"
      rpcUrl={LAZORKIT_RPC_URL}
      portalUrl={LAZORKIT_PORTAL_URL}
      paymasterConfig={paymasterConfig}
      v1PaymasterConfig={paymasterConfig}
    >
      <div className="flex flex-col items-center gap-3 py-4">
        {error && (
          <p className="text-sm text-red-600 text-center">{error}</p>
        )}
        {walletError && (
          <p className="text-sm text-red-600 text-center">{walletError.message}</p>
        )}
        <button
          disabled={loading || isConnecting}
          onClick={handleCreate}
          className="w-full flex items-center justify-center gap-2 py-3.5 rounded-lg border border-gray-200 text-black font-medium bg-white hover:bg-gray-50 transition-colors disabled:opacity-60"
        >
          {loading || isConnecting ? 'Creating…' : 'Create with Passkey'}
        </button>
        <p className="text-xs text-gray-500 text-center">
          Use your device passkey to create a wallet.
        </p>
      </div>
    </LazorkitProvider>
  )
}
