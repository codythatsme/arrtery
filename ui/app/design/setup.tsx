import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Minus,
  type LucideIcon,
} from 'lucide-react'
import { Brand, Button, ErrorNote, Modal, Notice, Row, Stack } from '.'
import films from '../assets/films.svg?url'
import shows from '../assets/shows.svg?url'
import { useVisibleViewport } from './sheet-grip'
import './setup.css'

export type SetupItem<K extends string> = {
  id: K
  label: string
  summary?: string
  problem?: boolean
  blocked?: boolean
  skipped?: boolean
  reached: boolean
  completed?: boolean
  locked?: boolean
}

type Navigation<K extends string> = {
  steps: SetupItem<K>[]
  active: K
  visit: (id: K) => void
  busy?: boolean
}

function Marker({ current, item }: { current: boolean; item: SetupItem<string> }) {
  return (
    <span className="step-marker" aria-hidden>
      {item.problem ? (
        <CircleAlert />
      ) : current ? (
        <i />
      ) : item.completed ? (
        item.skipped ? (
          <Minus />
        ) : (
          <Check />
        )
      ) : (
        <i />
      )}
    </span>
  )
}

export function SetupSteps<K extends string>({ steps, active, visit, busy }: Navigation<K>) {
  return (
    <nav aria-label="Setup steps" className="step-index">
      {steps.map((item) => {
        const current = item.id === active
        return (
          <button
            type="button"
            key={item.id}
            data-problem={item.problem || undefined}
            data-reached={item.reached}
            aria-current={current ? 'step' : undefined}
            disabled={busy || !item.reached || current || item.locked}
            onClick={() => visit(item.id)}
          >
            <Marker item={item} current={current} />
            <span>{item.label}</span>
            {item.problem ? (
              <span className="step-summary">Needs attention</span>
            ) : (
              item.reached && !current && item.summary && <span className="step-summary">{item.summary}</span>
            )}
          </button>
        )
      })}
    </nav>
  )
}

function Progress<K extends string>({ steps, active, visit, busy }: Navigation<K>) {
  const [open, show] = useState(false)
  const moved = useRef(false)
  const index = steps.findIndex((s) => s.id === active)
  const last = steps.length - 1
  const issues = steps.filter((s) => s.problem).length
  return (
    <Modal
      title="Setup steps"
      open={open}
      onOpenChange={show}
      onCloseAutoFocus={(event) => {
        if (!moved.current) return
        moved.current = false
        const heading = document.querySelector<HTMLElement>('.step-slide:not([inert]) h1')
        if (heading) {
          event.preventDefault()
          heading.focus({ preventScroll: true })
        }
      }}
      trigger={
        <button type="button" className="step-progress">
          <span>{index === last ? steps[last]!.label : `Step ${index + 1} of ${last}`}</span>
          <span>
            {issues > 0 && (
              <CircleAlert
                aria-label={issues === 1 ? '1 step needs attention' : issues + ' steps need attention'}
              />
            )}{' '}
            All steps <ChevronDown aria-hidden />
          </span>
          <span className="step-bars" aria-hidden>
            {steps.slice(0, last).map(({ id, problem, reached }) => (
              <i
                key={id}
                data-reached={reached}
                data-active={active === id}
                data-problem={problem || undefined}
              />
            ))}
          </span>
        </button>
      }
    >
      <SetupSteps
        steps={steps}
        active={active}
        busy={busy}
        visit={(id) => {
          moved.current = true
          show(false)
          visit(id)
        }}
      />
    </Modal>
  )
}

const CurrentCard = createContext<{ active?: boolean; busy?: boolean; notice?: ReactNode }>({})

// Center the live card and leave the same space at both edges of the stack.
function useStepStack(active: string, stepCount: number) {
  const deck = useRef<HTMLDivElement>(null)
  const last = useRef(active)
  useLayoutEffect(() => {
    const track = deck.current!
    const viewport = track.parentElement!
    const current = track.querySelector<HTMLElement>('.step-slide:not([inert])')!
    const align = () => {
      const middle = current.offsetTop + current.offsetHeight / 2
      track.style.translate = '0 ' + (track.clientHeight / 2 - middle) + 'px'
      const room = (viewport.clientHeight - current.offsetHeight) / 2
      viewport.style.setProperty('--clearance', room + 'px')
    }
    const before = track.getBoundingClientRect().top
    const moving = active !== last.current
    last.current = active
    for (const animation of track.getAnimations()) animation.cancel()
    align()
    const distance = before - track.getBoundingClientRect().top
    if (moving && distance && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      track.animate([{ transform: 'translateY(' + distance + 'px)' }, { transform: 'none' }], {
        duration: 420,
        easing: 'cubic-bezier(.24, .02, .16, 1)',
      })
    const resize = new ResizeObserver(align)
    resize.observe(track)
    for (const card of track.children) resize.observe(card)
    return () => resize.disconnect()
  }, [active, stepCount])
  return deck
}

export function SetupFrame<K extends string>({
  steps,
  active,
  visit,
  busy,
  tools,
  notice,
  children,
}: Navigation<K> & { tools?: ReactNode; notice?: ReactNode; children: (id: K) => ReactNode }) {
  const index = steps.findIndex((item) => item.id === active)
  const previous = steps[index - 1]
  const deck = useStepStack(active, steps.length)
  const frame = useRef<HTMLElement>(null)
  useVisibleViewport(frame)
  return (
    <main ref={frame} className="setup">
      <div className="setup-bar">
        <Brand />
        <span className="setup-label">Setup</span>
        <div className="setup-tools">{tools}</div>
      </div>
      <div className="setup-stage">
        <div className="setup-rail">
          <SetupSteps steps={steps} active={active} visit={visit} busy={busy} />
        </div>
        <Progress steps={steps} active={active} visit={visit} busy={busy} />
        <div className="step-window">
          {previous && !previous.locked && (
            <button
              className="step-revisit"
              type="button"
              aria-label={'Back to ' + previous.label}
              disabled={busy}
              tabIndex={-1}
              onClick={() => visit(previous.id)}
            />
          )}
          <div ref={deck} className="step-deck">
            {steps.map(({ id, reached }, i) => {
              const here = active === id
              if (!reached && i !== index + 1) return null
              return (
                <div key={id} data-step={id} className="step-slide" aria-hidden={!here} inert={!here}>
                  <CurrentCard.Provider value={{ active: here, busy, notice: here ? notice : null }}>
                    {children(id)}
                  </CurrentCard.Provider>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </main>
  )
}

type CardProps = {
  title: string
  description?: ReactNode
  children: ReactNode
  back?: () => void
  action?: string
  skip?: boolean
  next?: () => void
  disabled?: boolean
  pending?: boolean
  error?: Error | null
  discard?: () => void
  alternative?: ReactNode
  footer?: ReactNode
}

export function SetupCard({
  title,
  description,
  children,
  back,
  action = 'Continue',
  skip,
  next,
  disabled,
  pending,
  error,
  discard,
  alternative,
  footer,
}: CardProps) {
  const { active, busy, notice } = useContext(CurrentCard)
  const id = useId()
  const Heading = active === undefined ? 'h3' : 'h1'
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!active) return
    body.current!.scrollTop = 0
    if (!document.querySelector('dialog[open]')) heading.current?.focus({ preventScroll: true })
    document.title = title + ' · Setup · arrtery'
    return () => {
      document.title = 'arrtery'
    }
  }, [active, title])
  useLayoutEffect(() => {
    if (!active) return
    const el = body.current!
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        for (const node of change.addedNodes) {
          if (node instanceof HTMLElement && node.matches('[role=alert]')) {
            node.scrollIntoView({ block: 'nearest' })
            return
          }
        }
      }
    })
    observer.observe(el, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [active])
  const fields = (
    <Stack gap="lg">
      <div className="step-heading">
        <Heading id={id + '-title'} tabIndex={-1} ref={heading}>
          {title}
        </Heading>
        {description && <p>{description}</p>}
      </div>
      {notice}
      {children}
      {discard ? (
        <Notice>
          <Stack gap="sm">
            These settings changed elsewhere. Your edits are still here.
            <Row>
              <Button onClick={discard}>Discard edits and reload</Button>
            </Row>
          </Stack>
        </Notice>
      ) : (
        <ErrorNote error={error ?? null} />
      )}
    </Stack>
  )
  return (
    <section className="step-card" aria-labelledby={id + '-title'}>
      <div className="step-body" ref={body}>
        {next ? (
          <form
            id={id}
            onKeyDown={(e) => {
              // These searches filter as you type. Enter must not advance setup.
              if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type === 'search')
                e.preventDefault()
            }}
            onSubmit={(e) => {
              if (e.target !== e.currentTarget) return
              e.preventDefault()
              if (active !== false && !disabled && !pending && !busy && !discard) next()
            }}
          >
            <fieldset disabled={pending}>{fields}</fieldset>
          </form>
        ) : (
          fields
        )}
      </div>
      {(next || back || footer || alternative) && (
        <div className="step-footer">
          {back && (
            <Button variant="ghost" aria-label="Back" onClick={back} disabled={busy}>
              <ArrowLeft aria-hidden />
              <span>Back</span>
            </Button>
          )}
          <div className="step-actions">
            {alternative}
            {footer}
            {next && (
              <Button
                type="submit"
                form={id}
                variant={skip ? 'outline' : 'primary'}
                busy={pending}
                disabled={busy || disabled || !!discard}
              >
                {skip ? 'Skip for now' : action}
                <ArrowRight aria-hidden />
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export function SetupRow({
  label,
  detail,
  value,
  art,
  onClick,
  name,
  problem,
  disabled,
  selected,
  icon: Icon,
}: {
  label: string
  detail?: ReactNode
  value?: string
  art?: 'films' | 'tv'
  icon?: LucideIcon
  onClick: () => void
  name?: string
  problem?: boolean
  disabled?: boolean
  selected?: boolean
}) {
  const { busy } = useContext(CurrentCard)
  const id = useId()
  const descriptions = [detail && id + '-detail', value && id + '-value'].filter(Boolean)
  return (
    <button
      className="setup-row"
      type="button"
      onClick={onClick}
      aria-label={name ?? label}
      aria-describedby={descriptions.join(' ') || undefined}
      disabled={disabled || busy}
      data-problem={problem || undefined}
    >
      {Icon && <Icon aria-hidden />}
      {art && <img alt="" src={art === 'films' ? films : shows} />}
      <span className="setup-answer">
        <strong>{label}</strong>
        {detail && (
          <span
            key={problem ? 'problem' : 'detail'}
            id={id + '-detail'}
            className="muted"
            role={problem ? 'alert' : undefined}
          >
            {detail}
          </span>
        )}
      </span>
      {value && (
        <span id={id + '-value'} className="setup-value">
          {value}
        </span>
      )}
      {problem ? (
        <CircleAlert aria-hidden />
      ) : selected ? (
        <Check aria-hidden />
      ) : (
        <ChevronRight aria-hidden />
      )}
    </button>
  )
}

export function SetupList({ children }: { children: ReactNode }) {
  return <div className="setup-list">{children}</div>
}

export function SetupModes<K extends string>({
  label,
  choices,
  value,
  change,
}: {
  label: string
  choices: readonly (readonly [K, string])[]
  value: K
  change: (id: K) => void
}) {
  const { busy } = useContext(CurrentCard)
  const name = useId()
  return (
    <div className="setup-modes" role="radiogroup" aria-label={label}>
      {choices.map(([id, text]) => (
        <label key={id}>
          <input
            type="radio"
            name={name}
            checked={id === value}
            disabled={busy}
            onChange={() => change(id)}
          />
          {text}
        </label>
      ))}
    </div>
  )
}

export function SetupFacts({
  items,
}: {
  items: (readonly [string, ReactNode] | false | null | undefined)[]
}) {
  return (
    <dl className="setup-facts">
      {items.map(
        (item) =>
          item && (
            <div key={item[0]}>
              <dt>{item[0]}</dt>
              <dd>{item[1]}</dd>
            </div>
          ),
      )}
    </dl>
  )
}
