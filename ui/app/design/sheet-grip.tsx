import { useEffect, useRef, type PointerEvent, type RefObject } from 'react'

// Browsers can shrink only the visual viewport when a keyboard opens.
export function useVisibleViewport(panel: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport
    const sheet = panel.current
    if (!viewport || !sheet) return
    let height = viewport.height
    const adjust = () => {
      // Leave pinch zoom and panning to the browser.
      if (viewport.scale !== 1) return
      const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      sheet.style.setProperty('--keyboard', bottom + 'px')
      sheet.style.setProperty('--visible-height', viewport.height + 'px')
      const focused = document.activeElement
      if (viewport.height < height && focused?.matches('input, textarea, select') && sheet.contains(focused))
        focused.scrollIntoView({ block: 'center', inline: 'nearest' })
      height = viewport.height
    }
    adjust()
    viewport.addEventListener('resize', adjust)
    viewport.addEventListener('scroll', adjust)
    return () => {
      viewport.removeEventListener('resize', adjust)
      viewport.removeEventListener('scroll', adjust)
    }
  }, [panel])
}

export function SheetGrip({
  panel,
  dismiss,
}: {
  panel: RefObject<HTMLDivElement | null>
  dismiss: () => void
}) {
  const drag = useRef<{ pointerId: number; start: number; offset: number } | null>(null)
  useVisibleViewport(panel)

  function finish(event: PointerEvent<HTMLDivElement>) {
    const sheet = panel.current
    if (!sheet || drag.current?.pointerId !== event.pointerId) return
    const distance = event.clientY - drag.current.start
    const close = event.type === 'pointerup' && distance > Math.min(100, sheet.offsetHeight * 0.3)
    drag.current = null
    delete sheet.dataset.dragging
    sheet.style.removeProperty('--pull')
    if (close) dismiss()
  }

  return (
    <div
      aria-hidden
      className="sheet-grip"
      onPointerDown={(event) => {
        if (drag.current || !event.isPrimary || event.button !== 0) return
        const sheet = panel.current
        if (!sheet || sheet.dataset.state !== 'open') return
        // Pick up a sheet still opening or settling exactly where the finger touched it.
        const offset = Math.round(sheet.getBoundingClientRect().top - sheet.offsetTop)
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { pointerId: event.pointerId, start: event.clientY, offset }
        sheet.dataset.dragging = ''
        sheet.style.setProperty('--pull', offset + 'px')
      }}
      onPointerMove={(event) => {
        if (drag.current?.pointerId !== event.pointerId) return
        const distance = Math.max(0, drag.current.offset + event.clientY - drag.current.start)
        panel.current?.style.setProperty('--pull', distance + 'px')
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
    />
  )
}
