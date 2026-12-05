import { useState } from 'react'

interface Props {
  data: { value: number; label: string }[]
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export default function ActivityChart({ data }: Props) {
  const now = new Date()
  const [monthIndex, setMonthIndex] = useState(now.getMonth())
  const [hovered, setHovered] = useState<number | null>(null)

  const monthName = MONTHS[monthIndex]
  const daysInMonth = new Date(now.getFullYear(), monthIndex + 1, 0).getDate()

  const points = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1
    const match = data.find(d => d.label === `Day ${day}` || d.label === `T${day}`)
    return { day, value: match ? match.value : 0 }
  })

  const maxValue = Math.max(...points.map(p => p.value), 1)
  const total = points.reduce((sum, p) => sum + p.value, 0)
  const isCurrentMonth = monthIndex === now.getMonth() && now.getFullYear() === new Date().getFullYear()

  const prevMonth = () => setMonthIndex((m) => (m === 0 ? 11 : m - 1))
  const nextMonth = () => setMonthIndex((m) => (m === 11 ? 0 : m + 1))

  const ticks = [maxValue, Math.round(maxValue * 0.75), Math.round(maxValue * 0.5), Math.round(maxValue * 0.25), 0]

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6">
      <div className="flex items-start justify-between mb-5">
        <div>
          <h3 className="text-sm font-semibold text-gray-700">Activity</h3>
          <p className="text-[10px] text-gray-400 mt-0.5">
            {monthName} {now.getFullYear()}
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
              const height = p.value === 0 ? 2 : Math.max(6, (p.value / maxValue) * 100)
              const isToday = isCurrentMonth && p.day === now.getDate()
              return (
                <div
                  key={p.day}
                  onMouseEnter={() => setHovered(p.day)}
                  onMouseLeave={() => setHovered(null)}
                  className="relative flex-1 flex flex-col items-center justify-end h-full group"
                >
                  {hovered === p.day && p.value > 0 && (
                    <div className="absolute -top-7 px-1.5 py-0.5 rounded bg-black text-white text-[9px] whitespace-nowrap z-10 tabular-nums">
                      {p.value.toLocaleString()}
                    </div>
                  )}
                  <div
                    className={`w-full rounded-t transition-all duration-300 ${
                      isToday ? 'bg-green-700' : hovered === p.day ? 'bg-green-500' : 'bg-green-200 group-hover:bg-green-300'
                    }`}
                    style={{ height: `${height}%` }}
                  />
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

      <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
        <span className="text-[10px] text-gray-500 uppercase tracking-wider">Total Activity</span>
        <span className="text-sm font-semibold text-black tabular-nums">{total.toLocaleString()}</span>
      </div>
    </div>
  )
}