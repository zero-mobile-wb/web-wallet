import { useSearchParams, Link } from 'react-router-dom'
import { CheckCircle, ArrowRight } from 'lucide-react'

// Public landing page after a Flipeet hosted checkout payment.
// Fulfilment is confirmed by webhook server-side; this page only reassures
// the customer and shows the reference when Flipeet appends one.
export default function PaymentSuccessPage() {
  const [params] = useSearchParams()
  const reference = params.get('reference') || params.get('tx_ref') || params.get('txRef')

  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md text-center">
        <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-6">
          <CheckCircle size={44} strokeWidth={2} className="text-green-600" />
        </div>
        <h1 className="text-2xl md:text-3xl font-bold text-black mb-2">Payment successful</h1>
        <p className="text-gray-500 mb-6">
          Thank you — your payment went through. The merchant will receive it
          as soon as it settles, usually within a few minutes.
        </p>

        {reference && (
          <div className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 mb-6">
            <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Reference</p>
            <p className="font-mono text-sm text-gray-900 break-all">{reference}</p>
          </div>
        )}

        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700 transition-colors"
        >
          Go to my wallet <ArrowRight size={18} strokeWidth={2} />
        </Link>
        <p className="text-xs text-gray-400 mt-4">Keep this reference if you need help with your payment.</p>
      </div>
    </div>
  )
}
