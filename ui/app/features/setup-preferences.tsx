import { useState } from 'react'
import { useRead, useSettingsDraft } from '../api/client'
import type { Languages, Quality } from '../api/schema'
import { ChoiceBox, Disclosure, ErrorNote, Field, Muted, Notice, Row, Select, Stack, Grid } from '../design'
import { SetupCard, SetupList, SetupRow } from '../design/setup'
import { languageName, QualityPicker } from './choices'
import { CaptionOptions, Exclusions } from './preferences'
import { SetupConnections } from './setup-connections'
import { ConnectionForm } from './connections'
import { QualityRules } from './imports'
import { needsQualityReview } from './import-review'
import type { ImportSession } from './import-session'
import { useSetupStatus } from './setup-status'

type Navigation = { back: () => void; next: () => void; action?: string }

export function SetupQuality({
  data,
  session,
  next,
  back,
  action,
}: Navigation & { data: Quality; session: ImportSession }) {
  const {
    value: { films, tv, exclude, resume },
    change,
    dirty,
    save,
  } = useSettingsDraft(
    data,
    'PUT quality',
    {
      tv: data.tv,
      films: data.films,
      exclude: data.exclude,
      resume: false,
    },
    next,
  )
  const held = data.holds.films + data.holds.shows
  const pending = session.plans.some(needsQualityReview)
  const preferences = session.plans.filter((p) => p.choice.root && p.choice.quality)
  useSetupStatus(Boolean(save.error && save.error.name !== 'AbortError'), dirty)
  return (
    <SetupCard
      title="Video quality"
      description={
        preferences.length
          ? 'Choose defaults for new downloads. Imported titles keep their assigned resolutions.'
          : 'Choose the resolution and file size you prefer for new downloads.'
      }
      next={() => save.mutate({ tv, films, exclude, resume_scores: resume ? held : 0 })}
      action={action}
      pending={save.isPending}
      error={save.error}
      discard={save.discard}
      disabled={pending}
      back={back}
    >
      {preferences.map((p) => (
        <QualityRules key={p.app} plan={p} change={session.change} />
      ))}
      <QualityPicker
        label="Film"
        value={films}
        onChange={(films) => change({ films })}
        choices={data.choices}
      />
      <QualityPicker label="TV episode" value={tv} onChange={(tv) => change({ tv })} choices={data.choices} />
      <Disclosure title="Exclude releases" value={Object.values(exclude).filter(Boolean).length || undefined}>
        <Exclusions exclude={exclude} onChange={(exclude) => change({ exclude })} />
      </Disclosure>
      {held > 0 && (
        <ChoiceBox
          label={'Permanently resume ' + held + ' titles paused for custom format scores'}
          checked={resume}
          onChange={(resume) => change({ resume })}
        />
      )}
      {data.holds.other > 0 && <Muted>{data.holds.other} other paused titles need individual review.</Muted>}
    </SetupCard>
  )
}

const common = ['en', 'es', 'fr']
const languages =
  'ar bg bn ca cs da de el en es et fa fi fr he hi hr hu id is it ja ko lt lv ms nl no pl pt pt-br ro ru sk sl sr sv ta te th tr uk vi zh zh-hant'.split(
    ' ',
  )
const named = languages
  .map((code) => [code, languageName(code)] as const)
  .sort((a, b) => a[1].localeCompare(b[1]))

function Language({
  code,
  selected,
  choose,
}: {
  code: string
  selected: string[]
  choose: (codes: string[]) => void
}) {
  const checked = selected.includes(code)
  return (
    <ChoiceBox
      label={languageName(code)}
      checked={checked}
      disabled={!checked && selected.length >= 30}
      onChange={(v) => choose(v ? [...selected, code] : selected.filter((s) => s !== code))}
    />
  )
}

function MoreLanguages({
  selected,
  done,
  back,
}: {
  selected: string[]
  done: (codes: string[]) => void
  back: () => void
}) {
  const [search, type] = useState('')
  const [draft, choose] = useState(selected)
  const term = search.trim().toLowerCase()
  const extra = new Set(draft.filter((code) => !languages.includes(code)))
  if (
    /^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(term) &&
    !named.some(([code, label]) => code === term || label.toLowerCase().startsWith(term))
  )
    extra.add(term)
  const matches = [...named, ...[...extra].map((code) => [code, languageName(code)] as const)].filter(
    ([code, label]) => label.toLowerCase().includes(term) || code.startsWith(term),
  )
  useSetupStatus(false, draft.join() !== selected.join())
  return (
    <SetupCard
      title="Subtitle languages"
      description={draft.length ? draft.map(languageName).join(', ') : 'No languages selected'}
      back={back}
      action="Done"
      next={() => done(draft)}
    >
      <Field
        label="Find a language"
        type="search"
        value={search}
        placeholder="Name or language code"
        onValue={type}
      />
      {draft.length >= 30 && <Notice>You can choose up to 30 languages.</Notice>}
      {!matches.length && <Muted>No matching languages. Try a language code such as pt-br.</Muted>}
      <Grid>
        {matches.map(([code]) => (
          <Language key={code} code={code} selected={draft} choose={choose} />
        ))}
      </Grid>
    </SetupCard>
  )
}

export function SetupSubtitles({
  data,
  next,
  back,
  action,
  active,
}: Navigation & { data: Languages; active: boolean }) {
  const [more, showMore] = useState(false)
  const [provider, show] = useState(false)
  const [customAudio, custom] = useState(false)
  const { value, change, dirty, save } = useSettingsDraft(data, 'PUT languages', data)
  const { subtitles, sound } = value
  const parts = useRead('parts')
  const services = parts.data?.parts.filter((p) => p.role === 'subtitles' && !p.not_yet)
  const saved = useRead('connections').data?.connections.filter((c) => c.role === 'subtitles')
  const single = services?.length === 1 && saved?.length === 0 ? services[0] : undefined
  const outlook = useRead(
    'languages/outlook',
    { subtitles: subtitles.join(','), foreign: value.foreign },
    active && !!subtitles.length && !value.only_new,
  )
  useSetupStatus(Boolean(save.error && save.error.name !== 'AbortError'), dirty)
  function finish() {
    show(false)
    next()
  }
  if (more)
    return (
      <MoreLanguages
        selected={subtitles}
        back={() => showMore(false)}
        done={(codes) => {
          if (codes.join() !== subtitles.join()) change({ subtitles: codes })
          showMore(false)
        }}
      />
    )
  if (provider && single)
    return (
      <ConnectionForm part={single} setup={{ back: () => show(false), skip: finish, active }} done={finish} />
    )
  if (provider)
    return (
      <SetupConnections
        role="subtitles"
        active={active}
        next={finish}
        back={() => show(false)}
        action={action}
      />
    )
  const other = customAudio || (!!sound && !languages.includes(sound))
  const chooseProvider = subtitles.length > 0 && !!services?.length
  async function proceed() {
    try {
      await save.mutateAsync(value)
      if (chooseProvider) show(true)
      else next()
    } catch {
      // The draft displays the server error, including changes from another browser.
    }
  }
  return (
    <SetupCard
      title="Subtitles"
      description="Which languages should arrtery look for? Leave them all off to skip subtitles."
      next={proceed}
      action={chooseProvider ? (single ? 'Set up ' + single.name : 'Choose provider') : action}
      error={save.error}
      discard={save.discard}
      pending={save.isPending}
      back={back}
    >
      <Stack gap="sm">
        <Row>
          {[...new Set([...common, ...subtitles])].map((code) => (
            <Language
              key={code}
              code={code}
              selected={subtitles}
              choose={(subtitles) => change({ subtitles })}
            />
          ))}
        </Row>
        <SetupList>
          <SetupRow label="More languages" onClick={() => showMore(true)} />
          <Disclosure title="Audio and caption preferences">
            <Select
              label="Preferred audio language"
              value={other ? 'other' : (sound ?? '')}
              options={[['', 'Any language'], ...named, ['other', 'Other language…']]}
              onValue={(code) => {
                custom(code === 'other')
                change({ sound: code === 'other' || !code ? null : code })
              }}
            />
            {other && (
              <Field
                label="Audio language code"
                placeholder="e.g. pt-br"
                value={sound ?? ''}
                onValue={(v) => change({ sound: v || null })}
              />
            )}
            <CaptionOptions value={value} onChange={change} />
          </Disclosure>
        </SetupList>
      </Stack>
      {!!subtitles.length && !value.only_new && outlook.data?.said && <Muted>{outlook.data.said}</Muted>}
      <ErrorNote error={outlook.error} />
      {subtitles.length > 0 && services?.length === 0 && (
        <Muted>No subtitle provider is available. You can connect one later in Settings.</Muted>
      )}
      <ErrorNote error={parts.error} />
    </SetupCard>
  )
}
