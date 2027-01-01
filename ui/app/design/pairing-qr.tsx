import { QRCodeSVG } from 'qrcode.react'

export function PairingQR({ value }: { value: string }) {
  return (
    <QRCodeSVG
      className="pairing-qr"
      value={value}
      level="M"
      marginSize={4}
      title="One-time music pairing code"
    />
  )
}
