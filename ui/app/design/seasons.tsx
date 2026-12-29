import { useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Ellipsis, type LucideIcon } from 'lucide-react'
import { Button, ErrorNote, InlineConfirmations, Row, Stack, Toggle } from './index'

export function SeasonList({ children }: { children: ReactNode }) {
  return <div className="seasons">{children}</div>
}

export function SeasonTable({
  name,
  available,
  total,
  monitored,
  listed,
  initiallyOpen,
  onMonitor,
  review,
  children,
}: {
  name: string
  available: number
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
              size="sm"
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
                  <span aria-hidden>
                    Monitor<span className="season-word"> season</span>
                  </span>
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
                Stopping will cancel pending downloads for {name}. Your files will stay in the library.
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
          <div className="episode-labels" aria-hidden>
            <span>Episode</span>
            <span>Air date</span>
            <span>Status</span>
          </div>
          {children}
        </>
      )}
    </section>
  )
}

export function EpisodeRow({
  number,
  title,
  date,
  status,
  icon: Icon,
  tone,
  upcoming,
  children,
}: {
  number: number | null
  title: string
  date: string
  status: string
  icon: LucideIcon
  tone?: 'warning' | 'success' | 'info'
  upcoming: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const Chevron = open ? ChevronDown : ChevronRight
  const episode = number == null ? 'Extra' : 'Episode ' + number
  return (
    <div className="episode">
      <button
        className="episode-row"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        aria-label={[episode, title !== episode && title, status, date].filter(Boolean).join(', ')}
      >
        {number == null ? (
          <span className="episode-number episode-extra">Extra</span>
        ) : (
          <span className="episode-number">{String(number).padStart(2, '0')}</span>
        )}
        <span className="episode-title">{title}</span>
        <span className="episode-date">{date || 'Unknown'}</span>
        <span className="episode-status" data-tone={tone}>
          <Icon aria-hidden />
          {upcoming && date ? (
            <>
              <span className="episode-date">{status}</span>
              <span className="episode-mobile">Airs {date}</span>
            </>
          ) : (
            status
          )}
        </span>
        <Chevron aria-hidden />
      </button>
      {open && (
        <div className="episode-detail">
          {date && !upcoming && <div className="episode-mobile">Aired {date}</div>}
          {children}
        </div>
      )}
    </div>
  )
}

export function EpisodeActions({
  title,
  releases,
  file,
  more,
  children,
}: {
  title: string
  releases: ReactNode
  file: ReactNode
  more: ReactNode
  children: ReactNode
}) {
  const [panel, setPanel] = useState<'releases' | 'file' | 'more' | null>(null)
  const content = panel && { releases, file, more }[panel]
  function toggle(key: NonNullable<typeof panel>) {
    return { 'aria-expanded': panel === key, onClick: () => setPanel(panel === key ? null : key) }
  }
  return (
    <div className="episode-actions">
      <Row>
        {releases && <Button {...toggle('releases')}>Choose release</Button>}
        {file && <Button {...toggle('file')}>File and tracks</Button>}
        {more && (
          <Button size="icon" aria-label={'More actions for ' + title} {...toggle('more')}>
            <Ellipsis aria-hidden />
          </Button>
        )}
        <InlineConfirmations.Provider value>{children}</InlineConfirmations.Provider>
      </Row>
      {content && (
        <div className="episode-panel">
          <InlineConfirmations.Provider value>
            <Stack gap="sm">{content}</Stack>
          </InlineConfirmations.Provider>
        </div>
      )}
    </div>
  )
}
