import { useId, type ReactNode } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Button, Muted, Row } from '.'
import './library.css'

export function LibraryTools({
  field,
  expanded,
  toggle,
  summary,
  result,
  clear,
  children,
}: {
  field: ReactNode
  expanded: boolean
  toggle: () => void
  summary: string
  result: string
  clear?: () => void
  children: ReactNode
}) {
  const group = useId()
  return (
    <div className="library-tools">
      <div className="library-controls">
        {field}
        <Button
          aria-controls={group}
          aria-expanded={expanded}
          variant={expanded || summary ? 'soft' : 'outline'}
          onClick={toggle}
        >
          <SlidersHorizontal aria-hidden />
          Filter &amp; sort
        </Button>
        <div className="library-options" id={group}>
          {children}
        </div>
      </div>
      {!expanded && summary && <Muted>{summary}</Muted>}
      <Row spread>
        <span role="status" className="muted">
          {result}
        </span>
        {clear && (
          <Button variant="link" onClick={clear}>
            Clear filters
          </Button>
        )}
      </Row>
    </div>
  )
}
