import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { X, Camera, Keyboard } from 'lucide-react'

interface Props {
  open: boolean
  onClose: () => void
  onScan: (text: string) => void
  title?: string
}

export default function QrScannerModal({ open, onClose, onScan, title = 'Scan QR code' }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const scannedRef = useRef(false)
  const onScanRef = useRef(onScan)
  onScanRef.current = onScan

  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [manual, setManual] = useState('')
  const [showManual, setShowManual] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    scannedRef.current = false
    setError(null)
    setManual('')
    setShowManual(false)

    const stop = () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      if (videoRef.current) videoRef.current.srcObject = null
    }

    const tick = () => {
      if (cancelled || scannedRef.current) return
      const video = videoRef.current
      const canvas = canvasRef.current
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        const w = Math.min(video.videoWidth, 640)
        const h = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * w))
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h)
          const img = ctx.getImageData(0, 0, w, h)
          const result = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
          if (result?.data) {
            scannedRef.current = true
            stop()
            onScanRef.current(result.data)
            return
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick)
    }

    const start = async () => {
      setStarting(true)
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera is not supported in this browser.')
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (video) {
          video.srcObject = stream
          await video.play().catch(() => {})
        }
        rafRef.current = requestAnimationFrame(tick)
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message || 'Could not open the camera. You can paste the Solana Pay link instead.')
          setShowManual(true)
        }
      } finally {
        if (!cancelled) setStarting(false)
      }
    }
    start()
    return () => {
      cancelled = true
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-semibold text-black">
            <Camera size={18} strokeWidth={2} /> {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 hover:text-black"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={videoRef} playsInline muted className="h-64 w-full object-cover" />
          {starting && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-white/80">
              Starting camera…
            </div>
          )}
        </div>
        <canvas ref={canvasRef} className="hidden" />

        {error && <p className="mt-2 text-center text-xs text-red-500">{error}</p>}
        <p className="mt-2 text-center text-xs text-gray-500">Point the camera at a Solana Pay QR code.</p>

        <button
          type="button"
          onClick={() => setShowManual((v) => !v)}
          className="mx-auto mt-3 flex items-center gap-1.5 text-xs font-medium text-green-800 underline"
        >
          <Keyboard size={14} strokeWidth={2} /> Paste link instead
        </button>
        {showManual && (
          <div className="mt-2 flex gap-2">
            <input
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="solana:… or invoice link"
              className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-xs text-black outline-none focus:border-green-700"
            />
            <button
              type="button"
              onClick={() => {
                if (!manual.trim()) return
                scannedRef.current = true
                onScanRef.current(manual.trim())
              }}
              className="rounded-lg bg-green-800 px-3 py-2 text-xs font-medium text-white hover:bg-green-900"
            >
              Use
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
