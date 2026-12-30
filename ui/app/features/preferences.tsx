import { ReviewButton } from './reviews'
import { count } from '../format'
import { useState } from 'react'
import { Folder, ArrowUp } from '../design/icons'
import { useRead, useWrite, useSettingsDraft, useDebounced, useAction, send } from '../api/client'
import type { Folders, Quality, Languages, Advanced, Address, Backups, DryRun } from '../api/schema'
import {
  Row,
  Stack,
  Text,
  Muted,
  Button,
  Field,
  Select,
  Toggle,
  Form,
  Section,
  Notice,
  Modal,
  Data,
  ErrorNote,
  List,
  ChoiceBox,
  Disclosure,
} from '../design'
import { date, bytes } from './media'
import { QualityPicker, splitWords, languageName } from './choices'

export function Browse({ path, onChoose }: { path: string; onChoose: (path: string) => void }) {
  const [open, set] = useState(false),
    [dir, go] = useState(path),
    [name, change] = useState('')
  const q = useRead('browse', { path: dir }, open)
  const make = useWrite('POST browse', {}, () => change(''))
  return (
    <Modal
      title="Choose folder"
      open={open}
      onOpenChange={(v) => {
        set(v)
        if (v) go(path)
      }}
      trigger={
        <Button>
          <Folder />
          Browse
        </Button>
      }
    >
      <Row>
        <Button onClick={() => go('')}>Start folder</Button>
        <Button onClick={() => go('/')}>Root</Button>
      </Row>
      <Data query={q}>
        {(d) => (
          <Stack>
            <Text strong>{d.path}</Text>
            <Row>
              {d.up && (
                <Button onClick={() => go(d.up!)}>
                  <ArrowUp />
                  Go up
                </Button>
              )}
              <Button
                variant="primary"
                onClick={() => {
                  onChoose(d.path)
                  set(false)
                }}
              >
                Use this folder
              </Button>
            </Row>
            <List>
              {d.folders.map((f) => (
                <Row key={f.path}>
                  <Button variant="link" onClick={() => go(f.path)}>
                    <Folder />
                    {f.name}
                  </Button>
                </Row>
              ))}
            </List>
            <Form
              action="Create folder"
              error={make.error}
              pending={make.isPending}
              submit={() => make.mutate({ path: d.path, names: [name] })}
            >
              <Field label="New folder name" required value={name} onValue={change} />
            </Form>
          </Stack>
        )}
      </Data>
    </Modal>
  )
}
export type Root = 'films' | 'tv'
export function useFolderDraft(d: Folders) {
  const draft = useSettingsDraft(d, 'PUT folders', {
    paths: { tv: d.tv?.path ?? '', films: d.films?.path ?? '' },
    anew: [] as Root[],
    sure: [] as Root[],
  })
  const unread = useAction((k: Root) =>
    send('POST questions/:id', { go_on: !d[k]?.unread?.go_on }, { id: 'b' + k }),
  )
  return { ...draft, unread }
}
export function FolderOptions({
  folder: f,
  kind: k,
  draft,
  odd,
}: {
  folder: Folders[Root]
  kind: Root
  draft: ReturnType<typeof useFolderDraft>
  odd?: boolean
}) {
  const {
    value: { anew, sure },
    change,
    unread,
  } = draft
  return (
    <>
      {f?.said && <Notice>{f.said}</Notice>}
      {f?.unread && (
        <Notice>
          {f.unread.said}
          <Button onClick={() => unread.mutate(k)}>
            {f.unread.go_on ? 'Pause affected downloads' : 'Download despite unreadable folders'}
          </Button>
        </Notice>
      )}
      {f && !f.there && (
        <ChoiceBox
          label="This disk was replaced. Accept its current contents."
          checked={anew.includes(k)}
          onChange={(v) => change({ anew: v ? [...anew, k] : anew.filter((x) => x !== k) })}
        />
      )}
      <Disclosure title="Folder detection" open={odd || undefined}>
        <ChoiceBox
          label="Trust this folder type even if detection disagrees"
          checked={sure.includes(k)}
          onChange={(v) => change({ sure: v ? [...sure, k] : sure.filter((x) => x !== k) })}
        />
      </Disclosure>
    </>
  )
}
function Paths({ d }: { d: Folders }) {
  const draft = useFolderDraft(d)
  const {
    value: { paths, anew, sure },
    change,
    save,
    unread,
  } = draft
  const changed = (['tv', 'films'] as const).some((k) => d[k] && paths[k] !== d[k].path)
  return (
    <Form
      action="Save folders"
      pending={save.isPending}
      saved={save.isSuccess}
      discard={save.discard}
      error={save.error}
      submit={() =>
        save.mutate({ tv: paths.tv.trim() || null, films: paths.films.trim() || null, anew, sure })
      }
    >
      {(['films', 'tv'] as const).map((k) => {
        const apply = (p: string) => {
          change({ paths: { ...paths, [k]: p } })
        }
        const f = d[k]
        return (
          <Stack key={k} gap="sm">
            <Field
              label={k === 'tv' ? 'TV shows folder' : 'Films folder'}
              value={paths[k]}
              onValue={apply}
              placeholder={k === 'tv' ? '/media/tv' : '/media/films'}
            />
            <Row>
              <Browse path={paths[k]} onChoose={apply} />
              {f && (
                <Muted>
                  {count(f.videos, 'video')}
                  {f.counting ? ' · Scanning' : ''}
                  {f.free_bytes != null && ' · ' + bytes(f.free_bytes) + ' free'}
                </Muted>
              )}
            </Row>
            <FolderOptions folder={f} kind={k} draft={draft} />
          </Stack>
        )
      })}
      <ErrorNote error={unread.error} />
      <Row>
        <Button
          onClick={() => {
            change({ paths: { tv: paths.films, films: paths.tv } })
          }}
        >
          Swap folders
        </Button>
      </Row>
      {changed && (
        <Notice>
          Saving will forget matches for files missing from the new folders. This cannot be undone.
        </Notice>
      )}
    </Form>
  )
}
export function FoldersForm() {
  const q = useRead('folders')
  return <Data query={q}>{(d) => <Paths d={d} />}</Data>
}
export function Exclusions({
  exclude,
  onChange,
}: {
  exclude: Quality['exclude']
  onChange: (exclude: Quality['exclude']) => void
}) {
  return (
    <>
      {(
        [
          ['full_disc', 'Full discs'],
          ['remux', 'Remuxes'],
          ['three_d', '3D releases'],
        ] as const
      ).map(([k, label]) => (
        <Toggle
          key={k}
          label={label}
          checked={exclude[k]}
          onChange={(v) => onChange({ ...exclude, [k]: v })}
        />
      ))}
    </>
  )
}

function QualityFields({ d }: { d: Quality }) {
  const {
    value: { tv, films, exclude, resume },
    change,
    save,
  } = useSettingsDraft(d, 'PUT quality', {
    tv: d.tv,
    films: d.films,
    exclude: d.exclude,
    resume: false,
  })
  const held = d.holds.shows + d.holds.films
  return (
    <Form
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      discard={save.discard}
      action="Save quality"
      submit={() => save.mutate({ tv, films, exclude, resume_scores: resume ? held : 0 })}
    >
      <QualityPicker label="Film" value={films} onChange={(films) => change({ films })} choices={d.choices} />
      <QualityPicker label="TV episode" value={tv} onChange={(tv) => change({ tv })} choices={d.choices} />
      <Section title="Exclude releases">
        <Exclusions exclude={exclude} onChange={(exclude) => change({ exclude })} />
      </Section>
      {held > 0 && (
        <ChoiceBox
          label={'Permanently resume ' + held + ' titles paused for custom format scores'}
          checked={resume}
          onChange={(resume) => change({ resume })}
        />
      )}
      {d.holds.other > 0 && <Muted>{d.holds.other} other paused titles need individual review.</Muted>}
    </Form>
  )
}
export function QualityForm() {
  const q = useRead('quality')
  return <Data query={q}>{(d) => <QualityFields d={d} />}</Data>
}
export function CaptionOptions({ value, onChange }: { value: Languages; onChange: (v: Languages) => void }) {
  return (
    <>
      <Select
        label="Captions for deaf and hard of hearing viewers"
        value={value.sdh}
        onValue={(sdh) => onChange({ ...value, sdh })}
        options={[
          ['either', 'No preference'],
          ['rather', 'Prefer SDH'],
          ['never', 'Exclude SDH'],
        ]}
      />
      <Toggle
        label="Include foreign dialogue subtitles"
        checked={value.foreign}
        onChange={(foreign) => onChange({ ...value, foreign })}
      />
      <Toggle
        label="Only fetch subtitles for new videos"
        checked={value.only_new}
        onChange={(only_new) => onChange({ ...value, only_new })}
      />
    </>
  )
}

function LanguageFields({ d }: { d: Languages }) {
  const {
    value: { input, value },
    change,
    save,
  } = useSettingsDraft(d, 'PUT languages', { input: d.subtitles.join(', '), value: d })
  const words = useDebounced(input),
    codes = splitWords(words)
  const outlook = useRead(
    'languages/outlook',
    { subtitles: codes.join(','), foreign: value.foreign },
    !!codes.length,
  )
  return (
    <Form
      action="Save languages"
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      discard={save.discard}
      submit={() => save.mutate({ ...value, subtitles: splitWords(input) })}
    >
      <Field
        label="Subtitle languages"
        hint="Use comma-separated codes (en, nl). Leave blank for none."
        value={input}
        onValue={(input) => change({ input })}
      />
      {!!codes.length && <Muted>{codes.map(languageName).join(' · ')}</Muted>}
      <Field
        label="Preferred audio language"
        placeholder="Any"
        value={value.sound ?? ''}
        onValue={(sound) => change({ value: { ...value, sound: sound || null } })}
      />
      <CaptionOptions value={value} onChange={(value) => change({ value })} />
      {!value.only_new && outlook.data?.said && <Muted>{outlook.data.said}</Muted>}
      <ErrorNote error={outlook.error} />
    </Form>
  )
}
export function LanguageForm() {
  const q = useRead('languages')
  return <Data query={q}>{(d) => <LanguageFields d={d} />}</Data>
}
export function AdvancedForm({ d }: { d: Advanced }) {
  const {
    value: { avoid, prefer, max, replace },
    change,
    save,
  } = useSettingsDraft(d, 'PUT advanced', {
    avoid: d.avoid.join(', '),
    prefer: d.prefer.join(', '),
    max: String(d.most_gb_per_hour ?? ''),
    replace: d.replace_by_itself,
  })
  return (
    <Form
      saved={save.isSuccess}
      discard={save.discard}
      pending={save.isPending}
      error={save.error}
      submit={() =>
        save.mutate({
          avoid: splitWords(avoid),
          prefer: splitWords(prefer),
          most_gb_per_hour: max ? Number(max) : null,
          replace_by_itself: replace,
        })
      }
    >
      <Field
        label="Excluded words"
        value={avoid}
        onValue={(avoid) => change({ avoid })}
        hint="Separate words with commas."
      />
      <Field label="Preferred words" value={prefer} onValue={(prefer) => change({ prefer })} />
      <Field
        type="number"
        min="0"
        step="any"
        label="Maximum GB per hour"
        value={max}
        onValue={(max) => change({ max })}
        placeholder="No limit"
      />
      <Toggle
        label="Automatically download better copies"
        checked={replace}
        onChange={(replace) => change({ replace })}
      />
      {replace && (
        <Notice>Current videos stay in the library unless you enable cleanup in Removed videos.</Notice>
      )}
    </Form>
  )
}
export function AddressForm({ d }: { d: Address }) {
  const {
    value: { value, links },
    change,
    save,
  } = useSettingsDraft(d, 'PUT address', { value: d.address ?? '', links: d.links })
  return (
    <Form
      saved={save.isSuccess}
      discard={save.discard}
      pending={save.isPending}
      error={save.error}
      submit={() => save.mutate({ address: value || null, links })}
    >
      <Toggle label="Include links in messages" checked={links} onChange={(links) => change({ links })} />
      <Field
        label="Public address"
        placeholder={d.seen ?? 'Automatic'}
        hint="Leave blank to use the address seen at sign-in."
        value={value}
        onValue={(value) => change({ value })}
      />
    </Form>
  )
}
export function BackupForm({ d }: { d: Backups }) {
  const {
    value: { folder, keep },
    change,
    save,
  } = useSettingsDraft(d, 'PUT backups', { folder: d.named ? d.folder : '', keep: String(d.keep) })
  const make = useWrite('POST backups')
  return (
    <Stack gap="lg">
      <Form
        saved={save.isSuccess}
        discard={save.discard}
        pending={save.isPending}
        error={save.error}
        submit={() => save.mutate({ folder: folder || null, keep: Number(keep) })}
      >
        <Field
          label="Backup folder"
          hint="Leave blank to use the default folder."
          value={folder}
          onValue={(folder) => change({ folder })}
        />
        <Row>
          <Browse path={folder} onChoose={(folder) => change({ folder })} />
        </Row>
        <Field
          label="Daily backups to keep"
          type="number"
          min="1"
          required
          value={keep}
          onValue={(keep) => change({ keep })}
        />
        <Muted>Older daily backups are deleted automatically. Manual backups stay.</Muted>
      </Form>
      <Section
        title="Saved backups"
        actions={
          <Button busy={make.isPending} onClick={() => make.mutate(undefined)}>
            Back up now
          </Button>
        }
      >
        <ErrorNote error={make.error} />
        {d.problem && <Notice>{d.problem.said}</Notice>}
        <Muted>Next backup · {date(d.next)}</Muted>
        <List>
          {d.backups.map((b) => (
            <Row key={b.name} spread>
              <Text>{b.name}</Text>
              <Muted>
                {date(b.at)} · {bytes(b.bytes)}
              </Muted>
            </Row>
          ))}
        </List>
      </Section>
    </Stack>
  )
}
export function DryRunForm({ d }: { d: DryRun }) {
  const action = useWrite('PUT dry-run')
  const [onlyNew, set] = useState(false)
  return (
    <Stack>
      <Text strong>Dry run is {d.only ? 'on' : 'off'}</Text>
      <Muted>Dry run saves requests without downloading or changing files.</Muted>
      {d.shut && <Notice>Read-only folders · {d.shut}</Notice>}
      {d.begins && <Notice>Turning off dry run starts {d.begins}</Notice>}
      {d.subtitles && <Toggle label="Only fetch subtitles for new videos" checked={onlyNew} onChange={set} />}
      {d.fixed ? (
        <Notice>Dry run is locked by the server. Restart without the dry run option to change this.</Notice>
      ) : (
        <Row>
          {d.only ? (
            <ReviewButton
              label="Turn off dry run"
              detail="Start downloads and file changes immediately. Any scheduled permanent deletions will resume."
              run={(prompt) => action.mutateAsync({ only: false, only_new: onlyNew }, prompt)}
            />
          ) : (
            <Button onClick={() => action.mutate({ only: true })}>Turn on dry run</Button>
          )}
        </Row>
      )}
      <ErrorNote error={action.error} />
    </Stack>
  )
}
