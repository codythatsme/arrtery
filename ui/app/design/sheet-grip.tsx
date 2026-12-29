import { useEffect, useRef, type PointerEvent, type RefObject } from 'react'

// Keep the sheet above the on-screen keyboard in browsers that resize only
// the visual viewport. The panel and its fields stay mounted across resizes.
export function SheetGrip({
  panel,
  dismiss,
}: {
  panel: RefObject<HTMLDivElement | null>
  dismiss: () => void
}) {
  const start = useRef<number | null>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    const sheet = panel.current
    if (!viewport || !sheet) return
    const adjust = () => {
      // Leave pinch zoom and panning to the browser.
      if (viewport.scale !== 1) return
      const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      sheet.style.setProperty('--keyboard', bottom + 'px')
      sheet.style.setProperty('--visible-height', viewport.height + 'px')
    }
    adjust()
    viewport.addEventListener('resize', adjust)
    viewport.addEventListener('scroll', adjust)
    return () => {
      viewport.removeEventListener('resize', adjust)
      viewport.removeEventListener('scroll', adjust)
    }
  }, [panel])

  function finish(event: PointerEvent<HTMLDivElement>) {
    const sheet = panel.current
    if (!sheet || start.current === null) return
    const distance = event.clientY - start.current
    start.current = null
    delete sheet.dataset.dragging
    if (event.type === 'pointerup' && distance > Math.min(100, sheet.offsetHeight * 0.3)) {
      dismiss()
    } else {
      sheet.style.removeProperty('--pull')
    }
  }

  return (
    <div
      aria-hidden
      className="sheet-grip"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || !panel.current) return
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = event.clientY
        panel.current.dataset.dragging = ''
      }}
      onPointerMove={(event) => {
        if (!event.isPrimary || start.current === null) return
        const distance = Math.max(0, event.clientY - start.current)
        panel.current?.style.setProperty('--pull', distance + 'px')
      }}
      onPointerUp={finish}
      onLostPointerCapture={finish}
    />
  )
}
