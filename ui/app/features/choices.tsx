import { useState } from 'react'
import type { Choice, Quality, UnitName } from '../api/schema'
import { Select, Muted, Grid, Stack, ChoiceBox, Button, Modal, Form } from '../design'
import { useRead } from '../api/client'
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
      <Grid kind="split">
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
export function UnitsPicker({
  items,
  action,
  onSave,
  initial = [],
  inline = false,
  link = false,
}: {
  inline?: boolean
  link?: boolean
  items: UnitName[]
  action: string
  onSave: (ids: number[]) => Promise<unknown>
  initial?: number[]
}) {
  const [open, set] = useState(false),
    [chosen, select] = useState(initial),
    [pending, wait] = useState(false),
    [error, fail] = useState<Error | null>(null)
  async function submit() {
    wait(true)
    try {
      await onSave(chosen)
      set(false)
    } catch (e) {
      if (e instanceof Error) fail(e)
    } finally {
      wait(false)
    }
  }
  const form = (
    <Form pending={pending} error={error} disabled={!chosen.length} action={action} submit={submit}>
      {items.map((i) => (
        <ChoiceBox
          key={i.unit}
          label={[i.label, i.title, i.here ? 'Available' : ''].filter(Boolean).join(' · ')}
          checked={chosen.includes(i.unit)}
          onChange={(on) => select(on ? [...chosen, i.unit] : chosen.filter((id) => id !== i.unit))}
        />
      ))}
    </Form>
  )
  if (inline) return form
  return (
    <Modal
      open={open}
      onOpenChange={set}
      title="Select episodes"
      trigger={
        <Button variant={link ? 'link' : 'outline'}>
          {action}
          {link && <ArrowRight aria-hidden />}
        </Button>
      }
    >
      {form}
    </Modal>
  )
}
