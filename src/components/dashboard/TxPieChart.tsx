// Simple SVG pie chart showing web3 vs naira transaction split.
interface Props {
  web3Pct?: number
  nairaPct?: number
}

export default function TxPieChart({ web3Pct = 40, nairaPct = 60 }: Props) {
  const r = 60
  const c = 2 * Math.PI * r
  const web3Len = (web3Pct / 100) * c
  const nairaLen = (nairaPct / 100) * c

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">Transaction Mix</h3>
      <div className="flex items-center justify-center">
        <svg width="160" height="160" viewBox="0 0 160 160">
          <circle cx="80" cy="80" r={r} fill="none" stroke="#e5e5e5" strokeWidth="24" />
          <circle
            cx="80" cy="80" r={r} fill="none" stroke="#000000" strokeWidth="24"
            strokeDasharray={`${web3Len} ${c - web3Len}`}
            strokeDashoffset={0}
            transform="rotate(-90 80 80)"
          />
          <circle
            cx="80" cy="80" r={r} fill="none" stroke="#9ca3af" strokeWidth="24"
            strokeDasharray={`${nairaLen} ${c - nairaLen}`}
            strokeDashoffset={-web3Len}
            transform="rotate(-90 80 80)"
          />
        </svg>
      </div>
      <div className="flex justify-center gap-6 mt-4 text-xs">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-black" />
          <span className="text-gray-600">Web3 ({web3Pct}%)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-gray-400" />
          <span className="text-gray-600">Naira ({nairaPct}%)</span>
        </div>
      </div>
    </div>
  )
}
