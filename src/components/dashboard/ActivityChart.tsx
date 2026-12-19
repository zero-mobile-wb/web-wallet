import { useState } from 'react'

export interface ActivityPoint {
  date: string // YYYY-MM-DD (local)
  web3: number
  virtual: number
}

interface Props {
  data: ActivityPoint[]
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export default function ActivityChart({ data }: Props) {
  const now = new Date()
  const [view, setView] = useState({ year: now.getFullYear(), month: now.getMonth() })
  const [hovered, setHovered] = useState<number | null>(null)

  const monthName = MONTHS[view.month]
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
  const byDate = new Map(data.map((d) => [d.date, d]))

  const points = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1
    const key = `${view.year}-${String(view.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const match = byDate.get(key)
    const web3 = match?.web3 || 0
    const virtual = match?.virtual || 0
    return { day, web3, virtual, total: web3 + virtual }
  })

  const maxValue = Math.max(...points.map(p => p.total), 1)
  const total = points.reduce((sum, p) => sum + p.total, 0)
  const isCurrentMonth = view.year === now.getFullYear() && view.month === now.getMonth()

  const prevMonth = () => setView(v =>
    v.month === 0 ? { year: v.year - 1, month: 11 } : { year: v.year, month: v.month - 1 }
  )
  const nextMonth = () => setView(v =>
    v.month === 11 ? { year: v.year + 1, month: 0 } : { year: v.year, month: v.month + 1 }
  )

  const ticks = [maxValue, Math.round(maxValue * 0.75), Math.round(maxValue * 0.5), Math.round(maxValue * 0.25), 0]

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6">
      <div className="flex items-start justify-between mb-5">
        <div>
          <h3 className="text-sm font-semibold text-gray-700">Activity</h3>
          <p className="text-[10px] text-gray-400 mt-0.5">
            {monthName} {view.year}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={prevMonth}
            aria-label="Previous month"
            className="w-7 h-7 rounded-md border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            onClick={nextMonth}
            aria-label="Next month"
            className="w-7 h-7 rounded-md border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      <div className="flex gap-3">
        {/* Y axis */}
        <div className="flex flex-col justify-between h-44 text-[9px] text-gray-400 text-right w-8 shrink-0 tabular-nums">
          {ticks.map((t, i) => (
            <span key={i}>{t}</span>
          ))}
        </div>

        {/* Plot */}
        <div className="relative flex-1 h-44">
          {/* gridlines */}
          <div className="absolute inset-0 flex flex-col justify-between">
            {ticks.map((_, i) => (
              <div key={i} className="border-t border-dashed border-gray-100" />
            ))}
          </div>

          {/* bars */}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {points.map((p) => {
              const height = p.total === 0 ? 2 : Math.max(6, (p.total / maxValue) * 100)
              const isToday = isCurrentMonth && p.day === now.getDate()
              return (
                <div
                  key={p.day}
                  onMouseEnter={() => setHovered(p.day)}
                  onMouseLeave={() => setHovered(null)}
                  className="relative flex-1 flex flex-col items-center justify-end h-full group"
                >
                  {hovered === p.day && p.total > 0 && (
                    <div className="absolute -top-7 px-1.5 py-0.5 rounded bg-black text-white text-[9px] whitespace-nowrap z-10 tabular-nums">
                      {p.total} · Web3 {p.web3} · Virtual {p.virtual}
                    </div>
                  )}
                  {p.total === 0 ? (
                    <div className="w-full rounded-t bg-gray-100" style={{ height: '2%' }} />
                  ) : (
                    <div
                      className={`w-full flex flex-col rounded-t overflow-hidden transition-all duration-300 ${
                        isToday ? 'ring-1 ring-green-700' : ''
                      }`}
                      style={{ height: `${height}%` }}
                    >
                      {p.web3 > 0 && (
                        <div
                          className={`w-full ${hovered === p.day ? 'bg-green-700' : 'bg-green-800'}`}
                          style={{ height: `${(p.web3 / p.total) * 100}%` }}
                        />
                      )}
                      {p.virtual > 0 && (
                        <div
                          className={`w-full ${hovered === p.day ? 'bg-green-400' : 'bg-green-300'}`}
                          style={{ height: `${(p.virtual / p.total) * 100}%` }}
                        />
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* X axis */}
      <div className="flex gap-3 mt-2">
        <div className="w-8 shrink-0" />
        <div className="flex-1 flex justify-between text-[9px] text-gray-400 tabular-nums">
          <span>1</span>
          <span>{Math.ceil(daysInMonth / 2)}</span>
          <span>{daysInMonth}</span>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider">Total Activity</span>
          <span className="inline-flex items-center gap-1 text-[10px] text-gray-500">
            <span className="w-2 h-2 rounded-sm bg-green-800" /> Web3
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-gray-500">
            <span className="w-2 h-2 rounded-sm bg-green-300" /> Virtual
          </span>
        </div>
        <span className="text-sm font-semibold text-black tabular-nums">{total.toLocaleString()}</span>
      </div>
    </div>
  )
}
