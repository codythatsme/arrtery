import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Plus, ArrowRight } from 'lucide-react'
import { Stack } from '.'
import './search.css'

function moveToResult(event: KeyboardEvent<HTMLDivElement>) {
  if (
    (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('input, a[href], button:enabled'),
  )
  const index = items.indexOf(event.target as HTMLElement)
  if (index < 0) return
  const next = items[index + (event.key === 'ArrowDown' ? 1 : -1)]
  if (next) {
    event.preventDefault()
    next.focus()
  }
}

export function SearchPanel({
  quick,
  query,
  field,
  announcement,
  children,
}: {
  quick: boolean
  query: string
  field: ReactNode
  announcement: string
  children: ReactNode
}) {
  return (
    <div className={quick ? 'quick-search' : 'title-search'} onKeyDown={moveToResult}>
      {field}
      <span className="sr-only" role="status">
        {announcement}
      </span>
      <div key={query} className="search-results">
        {children}
      </div>
    </div>
  )
}

export function ResultGroup({
  title,
  children,
  focusIndex,
}: {
  title: string
  children: ReactNode
  focusIndex?: number
}) {
  const group = useRef<HTMLElement>(null)
  useEffect(() => {
    if (focusIndex !== undefined)
      group.current?.querySelectorAll<HTMLElement>(':scope > :is(a, button)')[focusIndex]?.focus()
  }, [focusIndex])
  return (
    <section className="result-group" ref={group}>
      <h3>{title}</h3>
      {children}
    </section>
  )
}

export function ResultRow({
  poster,
  action,
  children,
}: {
  poster: ReactNode
  action: ReactNode
  children: ReactNode
}) {
  return (
    <span className="result-row">
      {poster}
      <Stack as="span" gap="none">
        {children}
      </Stack>
      {typeof action === 'string' ? (
        <span className="result-action">
          {action === 'Add' ? <Plus aria-hidden /> : <ArrowRight aria-hidden />}
          {action}
        </span>
      ) : (
        action
      )}
    </span>
  )
}
