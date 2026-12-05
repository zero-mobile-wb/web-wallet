interface Props {
  label: string
  amount: string
  type: 'in' | 'out'
  date: string
  sublabel?: string
}

export default function TransactionRow({ label, amount, type, date, sublabel }: Props) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
      <div className="flex items-center gap-3 min-w-0">
        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
          type === 'in' ? 'bg-green-50 text-green-600' : 'bg-gray-100 text-gray-600'
        }`}>
          {type === 'in' ? '+' : '−'}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-black truncate">{label}</p>
          <p className="text-[10px] text-gray-400 uppercase tracking-wider truncate">
            {sublabel ? `${sublabel} · ` : ''}{new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          </p>
        </div>
      </div>
      <span className={`text-sm font-medium shrink-0 ml-3 ${type === 'in' ? 'text-green-600' : 'text-gray-500'}`}>
        {type === 'in' ? '+' : '−'}{amount}
      </span>
    </div>
  )
}
