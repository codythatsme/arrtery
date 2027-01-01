import { useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, FileVideo, Search, X } from 'lucide-react'
import { Button, ChoiceBox, Disclosure, Muted, Select } from './index'
import { FileName } from './inspector'
import { count, day } from '../format'
import './episode-picker.css'

export type EpisodeOption = {
  unit: number
  label: string
  title: string | null
  here: boolean
  season?: number
  episode?: number | null
  airs?: string | null
}

export function MatchSource({ name, reason }: { name: string; reason?: string }) {
  return (
    <div className="match-source">
      <FileVideo aria-hidden />
      <div>
        <FileName name={name.split(/[/\\]/).at(-1)!} />
        {reason && <Muted>{reason}</Muted>}
      </div>
    </div>
  )
}

function EpisodeName({ item }: { item: EpisodeOption }) {
  return (
    <span className="match-episode" data-numbered={item.season != null}>
      <span className="match-code">{item.label}</span>
      {item.title && <strong>{item.title}</strong>}
      {item.here && <span className="muted">In library</span>}
    </span>
  )
}

export function SuggestedMatch({
  series,
  episodes,
  change,
  disabled,
}: {
  series: string
  episodes: EpisodeOption[]
  change: () => void
  disabled: boolean
}) {
  return (
    <section className="match-suggestion" aria-label="Suggested match">
      <div>
        <h3>Suggested match</h3>
        <Button variant="link" onClick={change} disabled={disabled}>
          Change
        </Button>
      </div>
      {episodes.map((item) => (
        <div key={item.unit}>
          <EpisodeName item={item} />
          <Muted>{[series, day(item.airs)].filter(Boolean).join(' · ')}</Muted>
        </div>
      ))}
    </section>
  )
}

function matches(item: EpisodeOption, term: string) {
  const title = item.title?.toLowerCase()
  if (item.episode != null) {
    const code = /^(?:s(\d+)\s*e|e)?(\d+)$/.exec(term)
    if (code)
      return (
        title === term || ((!code[1] || item.season === Number(code[1])) && item.episode === Number(code[2]))
      )
  }
  return title?.includes(term) || item.label.toLowerCase().includes(term) || item.airs?.includes(term)
}

const pageSize = 20

export function EpisodeFinder({
  items,
  possible,
  chosen,
  select,
  disabled,
  back,
}: {
  items: EpisodeOption[]
  possible?: EpisodeOption[]
  chosen: EpisodeOption[]
  select: (items: EpisodeOption[]) => void
  disabled: boolean
  back?: () => void
}) {
  const [query, search] = useState('')
  const [season, filter] = useState('')
  const [all, browse] = useState(false)
  const [limit, show] = useState(pageSize)
  const term = query.trim().toLowerCase()
  const seasons = [...new Set(items.map((item) => item.season).filter((n) => n != null))]
  const shortlist = !all && possible?.length ? possible : null
  const results =
    shortlist ??
    items.filter((item) => (!season || String(item.season) === season) && (!term || matches(item, term)))
  const filters = !shortlist && (items.length > 5 || seasons.length > 1)
  const showSelection = filters || chosen.some((item) => !results.some((row) => row.unit === item.unit))
  function remove(id: number) {
    select(chosen.filter((item) => item.unit !== id))
  }
  return (
    <div className="episode-finder">
      {back && (
        <Button variant="link" autoFocus onClick={back} disabled={disabled}>
          <ArrowLeft aria-hidden /> Back to suggestion
        </Button>
      )}
      {filters && (
        <div className="match-filters">
          <label className="field">
            <Search aria-hidden />
            <input
              type="search"
              aria-label="Search episodes"
              placeholder="Title or episode number"
              value={query}
              autoFocus={all}
              disabled={disabled}
              onChange={(event) => {
                search(event.target.value)
                show(pageSize)
              }}
            />
          </label>
          {seasons.length > 1 && (
            <Select
              compact
              label="Season"
              value={season}
              disabled={disabled}
              onValue={(value) => {
                filter(value)
                show(pageSize)
              }}
              options={[
                ['', 'All seasons'],
                ...seasons.map((n) => [String(n), n ? 'Season ' + n : 'Specials'] as const),
              ]}
            />
          )}
        </div>
      )}
      {showSelection && chosen.length > 0 && (
        <div className="match-selection" role="group" aria-label="Selected episodes">
          {chosen.map((item) => (
            <Button
              key={item.unit}
              variant="soft"
              size="sm"
              aria-label={'Remove ' + [item.label, item.title].filter(Boolean).join(' ')}
              title={item.title ?? undefined}
              disabled={disabled}
              onClick={() => remove(item.unit)}
            >
              {item.label} <X aria-hidden />
            </Button>
          ))}
        </div>
      )}
      <div className="match-heading">
        <span role="status">{shortlist ? 'Possible matches' : count(results.length, 'episode')}</span>
        {possible && items.length > possible.length && (
          <Button variant="link" disabled={disabled} onClick={() => browse(!all)}>
            {all ? (
              'Show possible matches'
            ) : (
              <>
                <Search aria-hidden /> Browse all episodes
              </>
            )}
          </Button>
        )}
      </div>
      <div className="match-results" key={season + '/' + term + '/' + all}>
        {results.slice(0, limit).map((item) => (
          <ChoiceBox
            key={item.unit}
            label={<EpisodeName item={item} />}
            disabled={disabled}
            checked={chosen.some((entry) => entry.unit === item.unit)}
            onChange={(on) => (on ? select([...chosen, item]) : remove(item.unit))}
          />
        ))}
        {!results.length && <Muted>{items.length ? 'No matching episodes' : 'No episodes listed'}</Muted>}
        {results.length > limit && (
          <Button variant="link" disabled={disabled} onClick={() => show(limit + pageSize)}>
            Show more episodes
          </Button>
        )}
      </div>
    </div>
  )
}

export function EpisodeActions({ options, children }: { options?: ReactNode; children: ReactNode }) {
  const actions = useRef<HTMLDivElement>(null)
  return (
    <div className="episode-actions" ref={actions}>
      {options && (
        <Disclosure
          title="File options"
          onOpenChange={(open) => {
            if (open) actions.current?.scrollIntoView({ block: 'nearest' })
          }}
        >
          {options}
        </Disclosure>
      )}
      {children}
    </div>
  )
}
