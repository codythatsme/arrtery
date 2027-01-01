import { useId, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import './music.css'

// A small, locally drawn sleeve keeps artists recognizable without an artwork service.
export function Sleeve({ name = '' }: { name?: string }) {
  const words = name.trim().split(/\s+/)
  const initials = [words[0], ...(words.length > 1 ? [words[words.length - 1]] : [])]
    .map((w) => Array.from(w ?? '')[0])
    .join('')
    .toLocaleUpperCase()
  const tint = Array.from(name).reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 5, 0)
  return (
    <svg viewBox="0 0 128 96" className="record-sleeve" data-tint={tint} aria-hidden>
      <circle cx="81" cy="48" r="46" fill="var(--print-ink)" />
      {[24, 28, 32, 36, 40, 44].map((r) => (
        <circle key={r} cx="81" cy="48" r={r} fill="none" stroke="var(--print-paper)" opacity=".18" />
      ))}
      <circle cx="81" cy="48" r="17" fill="currentColor" />
      <path fill="var(--print-paper)" d="M1 1h92v94H1z" />
      <path fill="currentColor" d="M1 1h92v94H1z" />
      <g fill="var(--print-paper)">
        {initials ? (
          <text x="8" y="44">
            {initials}
          </text>
        ) : (
          <>
            <circle cx="38" cy="33" r="21" />
            <path d="M57 10h27v3H57zm8 7h19v3H65z" />
          </>
        )}
        {[0, 1, 2, 3, 4].map((i) => (
          <path
            key={i}
            d="M1 86 Q30 84 48 67 T93 45"
            transform={'translate(0 ' + (i * 6 - 15) + ')'}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
          />
        ))}
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            d="M1 71 Q30 69 48 52 T93 30"
            transform={'translate(0 ' + i * 6 + ')'}
            fill="none"
            stroke="var(--print-paper)"
            strokeWidth="3"
          />
        ))}
      </g>
      <path d="M4 1v94m86-94v94" stroke="var(--print-ink)" opacity=".18" />
    </svg>
  )
}

export function ArtistPanel({
  name,
  description,
  expanded,
  toggle,
  action,
  children,
}: {
  name: string
  description: ReactNode
  expanded: boolean
  toggle: () => void
  action: ReactNode
  children: ReactNode
}) {
  const id = useId()
  return (
    <section className="artist-panel">
      <div className="artist-top">
        <button
          className="artist-open"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={toggle}
          type="button"
        >
          <Sleeve name={name} />
          <span className="artist-name">
            <strong>{name}</strong>
            {description}
          </span>
          <ChevronRight aria-hidden />
        </button>
        {action}
      </div>
      <div id={id} hidden={!expanded} className="artist-releases">
        {expanded && children}
      </div>
    </section>
  )
}

export function MusicLine({
  title,
  info,
  status,
  actions,
  children,
}: {
  title: string
  info: ReactNode
  status: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="music-line">
      <div className="music-main">
        <div>
          <strong>{title}</strong>
          {info}
        </div>
        {status}
        <div className="music-actions">{actions}</div>
      </div>
      {children}
    </div>
  )
}

export function CollectionTools<T extends string>({
  filter,
  items,
  selected,
  choose,
}: {
  filter: ReactNode
  items: readonly (readonly [T, string])[]
  selected: T
  choose: (item: T) => void
}) {
  return (
    <div className="collection-tools">
      {filter}
      <div role="group" aria-label="Music to show">
        {items.map(([id, label]) => (
          <button key={id} type="button" onClick={() => choose(id)} aria-pressed={selected === id}>
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function MusicIntro({ children }: { children: ReactNode }) {
  return (
    <div className="music-intro">
      <Sleeve />
      <div>{children}</div>
    </div>
  )
}
