export default function SquareMorphLoader({
  label,
  className = '',
}: {
  label?: string
  className?: string
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-4 ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="square-morph-loader" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      {label && <p className="text-sm font-medium tracking-tight text-gray-500">{label}</p>}
    </div>
  )
}
