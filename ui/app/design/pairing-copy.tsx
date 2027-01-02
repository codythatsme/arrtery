import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button, Field } from './index'

// Plain HTTP has no navigator.clipboard, but browsers can still copy selected text during a click.
// The field stays beside the button because the dialog takes focus back from anything outside it.
function copySelected(text: string, button: HTMLButtonElement) {
  const field = document.createElement('textarea')
  field.className = 'sr-only'
  field.readOnly = true
  field.value = text
  button.after(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    button.focus({ preventScroll: true })
    field.remove()
  }
}

/** Render this only while the code is active. Unmounting it removes any text shown for manual copying. */
export function PairingCopy({ value }: { value: string }) {
  const button = useRef<HTMLButtonElement>(null)
  const [copied, setCopied] = useState(false)
  const [manual, showText] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      // The code may have ended while the browser asked for permission.
      if (!button.current) return
      if (copySelected(value, button.current)) setCopied(true)
      else showText(true)
    }
  }
  if (manual)
    return (
      <Field
        label="Pairing code"
        hint="Your browser blocked copying. Select all of this text and copy it."
        readOnly
        autoFocus
        autoComplete="off"
        value={value}
        onFocus={(e) => e.currentTarget.select()}
      />
    )
  return (
    <Button ref={button} onClick={copy}>
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied ? 'Code copied' : 'Copy code'}
    </Button>
  )
}
