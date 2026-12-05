function Block({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-gray-200 ${className}`} />
}

function BalanceCardSkeleton() {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6">
      <div className="flex items-center gap-3 mb-4">
        <Block className="w-8 h-8 rounded-full" />
        <Block className="w-16 h-3" />
      </div>
      <Block className="w-24 h-7 mb-2" />
      <Block className="w-20 h-3" />
    </div>
  )
}

export default function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-white text-black">
      <main className="w-full px-6 py-6">
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <div>
              <Block className="w-40 h-7 mb-3" />
              <Block className="w-64 h-4" />
            </div>
            <Block className="w-28 h-8" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <BalanceCardSkeleton />
          <BalanceCardSkeleton />
          <div className="bg-green-800 rounded-xl p-6">
            <Block className="w-24 h-3 mb-4 bg-green-700" />
            <Block className="w-28 h-7 mb-2 bg-green-700" />
            <Block className="w-20 h-3 bg-green-700" />
          </div>
          <BalanceCardSkeleton />
        </div>

        <div className="space-y-6">
          <div className="bg-white border border-gray-200 rounded-xl p-6">
            <Block className="w-32 h-4 mb-6" />
            <Block className="w-full h-48" />
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <Block className="w-36 h-4" />
              <Block className="w-40 h-7" />
            </div>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 py-3 border-b border-gray-100 last:border-0">
                <Block className="w-9 h-9 rounded-full" />
                <div className="flex-1">
                  <Block className="w-32 h-3 mb-2" />
                  <Block className="w-20 h-3" />
                </div>
                <Block className="w-16 h-4" />
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}