import { useEffect, useRef, useState, type ReactNode, type ReactElement } from 'react'
import type { Decision } from '../api/review'
import { useReview, ReviewContent } from './reviews'
import type { Choice, Quality, UnitName } from '../api/schema'
import {
  Select,
  Muted,
  Grid,
  Stack,
  ChoiceBox,
  Button,
  Modal,
  Form,
  Disclosure,
  Text,
  InlineWarning,
} from '../design'
import { useRead } from '../api/client'
import { ChoiceList } from '../design/inspector'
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
  items: (UnitName & { season?: number })[]
  action: string
  onSave: (ids: number[], present: (decision: Decision) => void) => Promise<unknown>
  initial?: number[]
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
      title="Select episodes"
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
  initial = [],
  action,
  onSave,
  disabled,
  done,
}: PickerOptions & { done?: () => void }) {
  const [chosen, select] = useState(initial)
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
      await onSave(chosen, present)
      done?.()
    } catch (e) {
      if (e instanceof Error) fail(e)
    } finally {
      wait(false)
    }
  }
  const groups = new Map<number | undefined, typeof items>()
  for (const item of items) {
    const group = groups.get(item.season)
    if (group) group.push(item)
    else groups.set(item.season, [item])
  }
  return (
    <Form
      pending={pending}
      error={error}
      disabled={disabled || !chosen.length}
      submitRef={trigger}
      action={decision ? null : action}
      submit={submit}
    >
      <Stack gap="none">
        {[...groups].map(([season, units], index) => {
          const choices = (
            <ChoiceList key={season ?? 'ungrouped'}>
              {units.map((i) => (
                <ChoiceBox
                  key={i.unit}
                  label={
                    <>
                      <Stack as="span" gap="xs">
                        <Text strong>{i.title || i.label}</Text>
                        {i.title && <Muted>{i.label}</Muted>}
                      </Stack>
                      {i.here && <Muted>Available</Muted>}
                    </>
                  }
                  disabled={pending || disabled}
                  checked={chosen.includes(i.unit)}
                  onChange={(on) => select(on ? [...chosen, i.unit] : chosen.filter((id) => id !== i.unit))}
                />
              ))}
            </ChoiceList>
          )
          if (season == null) return choices
          const selected = units.filter((u) => chosen.includes(u.unit)).length
          return (
            <Disclosure
              key={season}
              title={season ? 'Season ' + season : 'Specials'}
              value={selected ? selected + ' selected' : undefined}
              open={initial.length ? units.some((u) => initial.includes(u.unit)) : index === 0}
            >
              {choices}
            </Disclosure>
          )
        })}
      </Stack>
      {decision && (
        <InlineWarning {...decision.prompt}>
          <ReviewContent decision={decision} inline finish={finish} />
        </InlineWarning>
      )}
    </Form>
  )
}
