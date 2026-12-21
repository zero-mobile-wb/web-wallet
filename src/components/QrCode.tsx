import { useEffect, useRef } from 'react'
import QRCodeStyling from 'qr-code-styling'

export default function QrCode({
  data,
  size = 180,
  className = '',
}: {
  data: string
  size?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!ref.current || !data) return
    ref.current.innerHTML = ''
    const qr = new QRCodeStyling({
      width: size,
      height: size,
      data,
      margin: 2,
      type: 'svg',
      qrOptions: { errorCorrectionLevel: 'M' },
    })
    qr.append(ref.current)
  }, [data, size])

  return <div ref={ref} className={className} role="img" aria-label="Payment QR code" />
}
