import { ArrowRight, ShieldCheck } from 'lucide-react'

interface Props {
  onOpenSetup: () => void
  onClose: () => void
}

export default function ZerospendPromptModal({ onOpenSetup, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={onClose}>
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm transition-opacity duration-300" />
      <div
        className="relative z-10 w-full max-w-md mx-6 bg-background rounded-2xl border border-border shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-10 text-center">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mx-auto mb-5">
            <ShieldCheck size={26} strokeWidth={2.5} />
          </div>
          <h2 className="text-xl font-bold text-text mb-2">Set up ZeroSpend</h2>
          <p className="text-textLight text-sm leading-relaxed mb-10 px-2">
            Connect your ZeroSpend account to send, receive and hold Naira directly from your wallet.
          </p>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onOpenSetup()
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-primary text-white font-medium text-sm transition-all shadow-md hover:shadow-lg hover:bg-primary/90"
          >
            Set up account <ArrowRight size={16} strokeWidth={2} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onClose()
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border border-border text-text font-medium text-sm transition-colors hover:bg-gray-50 mt-3"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>
  )
}
