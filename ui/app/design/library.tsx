import { Fragment, useId, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react'
import { Button, IconButton, Muted, Row } from '.'
import './library.css'

export function LibraryTools({
  field,
  expanded,
  toggle,
  summary,
  result,
  pagination,
  clear,
  children,
}: {
  field: ReactNode
  expanded: boolean
  toggle: () => void
  summary: string
  result: string
  pagination?: ReactNode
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
      {summary && <Muted>{summary}</Muted>}
      <Row spread>
        <span role="status" className="muted">
          {result}
        </span>
        {pagination}
        {clear && (
          <Button variant="link" onClick={clear}>
            Clear filters
          </Button>
        )}
      </Row>
    </div>
  )
}

export function LibraryPages({
  current,
  pages,
  go,
}: {
  current: number
  pages: number
  go: (page: number) => void
}) {
  const start = Math.max(2, Math.min(current - 1, pages - 3))
  const numbers = [1]
  for (let i = start; i < pages && i < start + 3; i++) numbers.push(i)
  numbers.push(pages)
  return (
    <nav className="library-pages" aria-label="Library pages">
      <IconButton
        icon={ChevronLeft}
        label="Previous page"
        disabled={current === 1}
        onClick={() => go(current - 1)}
      />
      {numbers.map((n, i) => (
        <Fragment key={n}>
          {i > 0 && n > numbers[i - 1]! + 1 && (
            <span className="wide-gap" aria-hidden>
              …
            </span>
          )}
          {n === pages && current < pages - 1 && (
            <span className="narrow-gap" aria-hidden>
              …
            </span>
          )}
          <Button
            variant={n === current ? 'soft' : 'ghost'}
            size="sm"
            aria-label={'Page ' + n + ' of ' + pages}
            aria-current={n === current ? 'page' : undefined}
            onClick={() => go(n)}
          >
            {n}
          </Button>
          {n === 1 && current > 2 && (
            <span className="narrow-gap" aria-hidden>
              …
            </span>
          )}
        </Fragment>
      ))}
      <IconButton
        icon={ChevronRight}
        label="Next page"
        disabled={current === pages}
        onClick={() => go(current + 1)}
      />
    </nav>
  )
}
