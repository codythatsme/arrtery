import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import './timeline.css'

export function TimelineTools({ children }: { children: ReactNode }) {
  return <div className="timeline-tools">{children}</div>
}

export function TimelineDay({ children }: { children: ReactNode }) {
  return <h2 className="timeline-day">{children}</h2>
}

export function TimelineEntry({
  at,
  label,
  meta,
  outcome,
  initial,
  children,
}: {
  at: number
  label: string
  meta: string
  outcome: ReactNode
  initial: boolean
  children: ReactNode
}) {
  const [open, toggle] = useState(initial)
  const id = useId()
  const time = new Date(at * 1000)
  const [action, ...details] = label.split(' · ')
  return (
    <div className="timeline-entry">
      <button aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => toggle(!open)}>
        <time dateTime={time.toISOString()}>{time.toLocaleTimeString(undefined, { hour12: false })}</time>
        <span className="timeline-summary">
          <span className="strong">{action}</span>
          {!!details.length && <span className="timeline-detail">{details.join(' · ')}</span>}
          {meta && <span className="muted">{meta}</span>}
        </span>
        {outcome}
        <ChevronDown aria-hidden />
      </button>
      {open && (
        <div id={id} className="timeline-body">
          {children}
        </div>
      )}
    </div>
  )
}

// The bar is supplementary. The whole timing, status and position are visible in text.
export function CallTiming({
  label,
  timing,
  start,
  end,
  failed,
}: {
  label: string
  timing: string
  start: number
  end: number
  failed: boolean
}) {
  return (
    <div className="call-timing">
      <span>{label}</span>
      <span className="call-track" aria-hidden>
        <span
          className={failed ? 'call-failed' : ''}
          style={{ left: start + '%', width: end - start + '%' }}
        />
      </span>
      <span className="muted">{timing}</span>
    </div>
  )
}
