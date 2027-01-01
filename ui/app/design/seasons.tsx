import { useId, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  type LucideIcon,
} from 'lucide-react'
import { Button, ErrorNote, IconButton, InlineConfirmations, Row, Toggle } from './index'

export function SeasonList({ children }: { children: ReactNode }) {
  return <div className="seasons">{children}</div>
}

export function SeasonPanel({
  name,
  availability,
  total,
  monitored,
  listed,
  initiallyOpen,
  onMonitor,
  review,
  children,
}: {
  name: string
  availability: boolean[]
  total: number
  monitored: number
  listed: number
  initiallyOpen: boolean
  onMonitor: (enabled: boolean) => Promise<unknown>
  review: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(initiallyOpen)
  const [asking, ask] = useState(false)
  const [saving, save] = useState(false)
  const [error, fail] = useState<Error | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const warning = useId()
  const mixed = monitored > 0 && monitored < listed
  const available = availability.filter(Boolean).length
  const Chevron = open ? ChevronDown : ChevronRight
  function closePrompt() {
    ask(false)
    fail(null)
    requestAnimationFrame(() => trigger.current?.focus())
  }
  async function change(enabled: boolean) {
    save(true)
    fail(null)
    try {
      await onMonitor(enabled)
      closePrompt()
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return closePrompt()
      fail(e instanceof Error ? e : new Error('Couldn’t save monitoring. Try again.'))
    } finally {
      save(false)
    }
  }
  return (
    <section className="season" aria-label={name}>
      <div className="season-head">
        <h2>
          <button
            type="button"
            aria-expanded={open}
            disabled={saving}
            onClick={() => {
              setOpen(!open)
              ask(false)
              fail(null)
            }}
          >
            <Chevron aria-hidden />
            <span className="season-heading">
              <span>{name}</span>
              {total > 0 && (
                <span className="season-count">
                  {total <= 24 && availability.length === total && (
                    <span className="season-progress" aria-hidden>
                      {availability.map((here, i) => (
                        <span key={i} data-here={here} />
                      ))}
                    </span>
                  )}
                  {available} of {total} available
                </span>
              )}
            </span>
          </button>
        </h2>
        {open &&
          listed > 0 &&
          (mixed ? (
            <Button
              variant="ghost"
              ref={trigger}
              aria-expanded={asking}
              disabled={saving}
              onClick={() => ask(!asking)}
            >
              {monitored} of {listed} monitored <ChevronDown aria-hidden />
            </Button>
          ) : (
            <Toggle
              ref={trigger}
              label={
                <>
                  <span aria-hidden>Monitor</span>
                  <span className="sr-only">Monitor {name.toLowerCase()}</span>
                </>
              }
              checked={monitored === listed}
              disabled={saving}
              onChange={change}
            />
          ))}
      </div>
      {open && (
        <>
          {(review || (asking && mixed)) && (
            <div
              className="season-prompt"
              role="group"
              aria-label={'Monitoring for ' + name}
              aria-describedby={warning}
            >
              <p id={warning}>
                Stop searching for the current episodes of {name}. Files stay in your library. Downloads in
                progress may still finish.
              </p>
              {review || (
                <Row>
                  <Button autoFocus disabled={saving} onClick={closePrompt}>
                    Cancel
                  </Button>
                  <Button disabled={saving} onClick={() => change(true)}>
                    Monitor entire season
                  </Button>
                  <Button disabled={saving} onClick={() => change(false)}>
                    Stop monitoring
                  </Button>
                </Row>
              )}
            </div>
          )}
          {error && (
            <div className="season-prompt">
              <ErrorNote error={error} />
            </div>
          )}
          {children}
        </>
      )}
    </section>
  )
}

type Episode = {
  id: number
  number: number | null
  title: string
  date: string
  runtime: string
  status: string
  icon: LucideIcon
  tone?: 'warning' | 'success' | 'info'
  content: ReactNode
}

function numberOf(episode: Episode) {
  return episode.number == null ? 'Extra' : String(episode.number).padStart(2, '0')
}

function episodeName(episode: Episode) {
  return episode.number == null ? 'Extra' : 'Episode ' + episode.number
}

export function EpisodeInspector({ episodes }: { episodes: Episode[] }) {
  const [selected, select] = useState<number>()
  const [list, showList] = useState(true)
  const current = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLDivElement>(null)
  const index = Math.max(
    0,
    episodes.findIndex((e) => e.id === selected),
  )
  const episode = episodes[index]
  if (!episode) return null

  function inspect(id: number) {
    select(id)
    showList(false)
    requestAnimationFrame(() => {
      if (back.current?.offsetWidth) {
        back.current.focus({ preventScroll: true })
        back.current.scrollIntoView({ block: 'nearest' })
      } else {
        current.current?.focus()
        heading.current?.scrollIntoView({ block: 'nearest' })
      }
    })
  }
  function returnToList() {
    showList(true)
    requestAnimationFrame(() => current.current?.focus())
  }

  return (
    <div className="episode-inspector" data-list={list}>
      <div className="episode-index">
        <div className="episode-list" role="group" aria-label="Episodes">
          {episodes.map((item) => {
            const active = episode.id === item.id
            const label = episodeName(item)
            const Icon = item.icon
            return (
              <button
                key={item.id}
                ref={active ? current : undefined}
                type="button"
                aria-current={active || undefined}
                aria-label={[label, item.title !== label && item.title, item.status, item.date]
                  .filter(Boolean)
                  .join(', ')}
                title={item.status}
                onClick={() => inspect(item.id)}
              >
                <span className="episode-number" data-extra={item.number == null || undefined}>
                  {numberOf(item)}
                </span>
                <span className="episode-title">{item.title || 'Untitled'}</span>
                <Icon aria-hidden data-tone={item.tone} />
                {active && <ChevronRight aria-hidden />}
              </button>
            )
          })}
        </div>
      </div>
      <div className="episode-detail">
        <div className="episode-navigation">
          <button type="button" ref={back} onClick={returnToList}>
            <ArrowLeft aria-hidden /> Episodes
          </button>
          <IconButton
            label="Previous episode"
            icon={ChevronLeft}
            disabled={!index}
            onClick={() => select(episodes[index - 1]!.id)}
          />
          <span>
            {index + 1} of {episodes.length}
          </span>
          <IconButton
            label="Next episode"
            icon={ChevronRight}
            disabled={index === episodes.length - 1}
            onClick={() => select(episodes[index + 1]!.id)}
          />
        </div>
        <div className="episode-heading" ref={heading} aria-live="polite" aria-atomic>
          <div>
            {episode.title && episode.title !== episodeName(episode) && (
              <span className="episode-label">
                {episode.number == null ? 'Extra' : 'Episode ' + numberOf(episode)}
              </span>
            )}
            <span className="episode-status" data-tone={episode.tone}>
              <episode.icon aria-hidden />
              {episode.status}
            </span>
          </div>
          <h3>{episode.title || episodeName(episode)}</h3>
          <div className="episode-facts">
            <span>
              <CalendarDays aria-hidden />
              <span className="sr-only">Air date</span>
              {episode.date || 'Unknown air date'}
            </span>
            {episode.runtime && (
              <span>
                <Clock aria-hidden />
                <span className="sr-only">Runtime</span>
                {episode.runtime}
              </span>
            )}
          </div>
        </div>
        <InlineConfirmations.Provider value key={episode.id}>
          {episode.content}
        </InlineConfirmations.Provider>
      </div>
    </div>
  )
}
