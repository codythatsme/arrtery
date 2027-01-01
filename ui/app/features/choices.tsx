import { useEffect, useRef, useState, type ReactNode, type ReactElement } from 'react'
import type { Decision } from '../api/review'
import { useReview, ReviewContent } from './reviews'
import type { Choice, Quality, Unsure } from '../api/schema'
import { Select, Muted, Grid, Stack, ChoiceBox, Button, Modal, ErrorNote, InlineWarning } from '../design'
import { useRead } from '../api/client'
import {
  EpisodeActions,
  EpisodeFinder,
  MatchSource,
  SuggestedMatch,
  type EpisodeOption,
} from '../design/episode-picker'
import { count } from '../format'
import { ArrowRight } from '../design/icons'

export const splitWords = (s: string) =>
  s
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
export const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}
export const sizeNames = { small: 'Small', standard: 'Standard', best: 'Best' }

export function QualityPicker({
  value,
  onChange,
  choices,
  label,
}: {
  value: Choice
  onChange: (v: Choice) => void
  choices?: Quality['choices']
  label?: string
}) {
  const size = choices?.find((c) => c.size === value.size && c.resolution === value.resolution)
  return (
    <Stack gap="sm">
      <Grid kind="fields">
        <Select
          label={label ? label + ' resolution' : 'Resolution'}
          value={value.resolution}
          onValue={(resolution) => onChange({ ...value, resolution })}
          options={[
            ['sd', 'SD'],
            ['720p', '720p'],
            ['1080p', '1080p'],
            ['4k', '4K'],
          ]}
        />
        <Select
          label={label ? label + ' file size' : 'File size'}
          value={value.size}
          onValue={(v) => onChange({ ...value, size: v })}
          options={(['small', 'standard', 'best'] as const).map((size) => [size, sizeNames[size]] as const)}
        />
      </Grid>
      {size && <Muted>About {size.gb_per_hour} GB per hour</Muted>}
    </Stack>
  )
}
export function OptionalQuality({
  value,
  onChange,
  kind,
}: {
  value: Choice | null
  onChange: (v: Choice | null) => void
  kind: 'film' | 'show'
}) {
  const quality = useRead('quality').data
  return (
    <Stack gap="sm">
      <ChoiceBox
        label="Custom quality"
        checked={!!value}
        disabled={!quality}
        onChange={(on) =>
          on && quality ? onChange(kind === 'show' ? quality.tv : quality.films) : onChange(null)
        }
      />
      {value && <QualityPicker value={value} onChange={onChange} choices={quality?.choices} />}
    </Stack>
  )
}
type PickerOptions = {
  items: EpisodeOption[]
  action: string
  onSave: (ids: number[], present: (decision: Decision) => void) => Promise<unknown>
  match?: { video: Unsure; series: string }
  fileOptions?: ReactNode
  disabled?: boolean
}

export function UnitsPicker({
  inline,
  trigger,
  children,
  ...options
}: PickerOptions & {
  inline?: boolean
  trigger?: ReactElement
  children?: ReactNode
}) {
  const [open, set] = useState(false)
  if (inline) return <EpisodeChoices {...options} />
  return (
    <Modal
      open={open}
      onOpenChange={set}
      title={
        options.match
          ? options.match.video.likely.length > 1
            ? 'Match episodes'
            : 'Match episode'
          : 'Select episodes'
      }
      trigger={
        trigger ?? (
          <Button variant="link">
            {options.action}
            <ArrowRight aria-hidden />
          </Button>
        )
      }
    >
      {children}
      <EpisodeChoices {...options} done={() => set(false)} />
    </Modal>
  )
}

function EpisodeChoices({
  items,
  match,
  fileOptions,
  action,
  onSave,
  disabled,
  done,
}: PickerOptions & { done?: () => void }) {
  const [selection, select] = useState<EpisodeOption[]>()
  const video = match?.video
  const reviewing = video && video.likely.length > 0 && selection === undefined
  const chosen = selection ?? video?.likely ?? []
  const [pending, wait] = useState(false)
  const [error, fail] = useState<Error | null>(null)
  const { decision, present, finish } = useReview()
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (error?.name === 'AbortError' && !pending) trigger.current?.focus()
  }, [error, pending])
  async function submit() {
    wait(true)
    fail(null)
    try {
      await onSave(
        chosen.map((item) => item.unit),
        present,
      )
      done?.()
    } catch (e) {
      if (e instanceof Error) fail(e)
    } finally {
      wait(false)
    }
  }
  const locked = pending || !!disabled
  function episode(candidate: EpisodeOption) {
    return items.find((item) => item.unit === candidate.unit) ?? candidate
  }
  const candidates = video?.could_be.slice(0, 3)
  const alternatives = candidates?.some((item) => !video?.likely.some((l) => l.unit === item.unit))
    ? candidates.map(episode)
    : undefined
  const label = reviewing
    ? 'Confirm match'
    : video && chosen.length
      ? 'Match ' + count(chosen.length, 'episode')
      : action
  return (
    <Stack>
      {video && <MatchSource name={video.name} reason={video.said} />}
      {reviewing && match ? (
        <SuggestedMatch
          series={match.series}
          episodes={video.likely.map(episode)}
          disabled={locked}
          change={() => select([])}
        />
      ) : (
        <EpisodeFinder
          items={items}
          possible={alternatives}
          disabled={locked}
          chosen={chosen}
          select={select}
          back={video?.likely.length ? () => select(undefined) : undefined}
        />
      )}
      <ErrorNote error={error} />
      {decision ? (
        <InlineWarning {...decision.prompt}>
          <ReviewContent decision={decision} inline finish={finish} />
        </InlineWarning>
      ) : (
        <EpisodeActions options={fileOptions}>
          <Button
            ref={trigger}
            variant="primary"
            disabled={locked || !chosen.length}
            busy={pending}
            onClick={submit}
          >
            {label}
          </Button>
        </EpisodeActions>
      )}
    </Stack>
  )
}
