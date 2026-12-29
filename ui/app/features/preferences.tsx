import { count } from '../format'
import { useState } from 'react'
import { Folder, ArrowUp } from '../design/icons'
import { useRead, useWrite, useDebounced, useAction, send } from '../api/client'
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
  Confirm,
  ChoiceBox,
  Disclosure,
} from '../design'
import { date, bytes } from './media'
import { QualityPicker, splitWords, languageName } from './choices'

type Next = { next?: () => void }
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
type Root = 'films' | 'tv'
function Paths({ d, next }: { d: Folders } & Next) {
  const [paths, set] = useState({ tv: d.tv?.path ?? '', films: d.films?.path ?? '' })
  const [anew, replace] = useState<Root[]>([]),
    [sure, confirm] = useState<Root[]>([])
  const save = useWrite('PUT folders', {}, next)
  const unread = useAction((k: Root) =>
    send('POST questions/:id', { go_on: !d[k]?.unread?.go_on }, { id: 'b' + k }),
  )
  const changed = (['tv', 'films'] as const).some((k) => d[k] && paths[k] !== d[k].path)
  const [approved, agree] = useState(false)
  return (
    <Form
      action={next ? 'Save and continue' : 'Save folders'}
      pending={save.isPending}
      saved={save.isSuccess}
      error={save.error}
      disabled={changed && !approved}
      submit={() =>
        save.mutate({ tv: paths.tv.trim() || null, films: paths.films.trim() || null, anew, sure })
      }
    >
      {(['films', 'tv'] as const).map((k) => {
        const apply = (p: string) => {
          agree(false)
          set({ ...paths, [k]: p })
          save.reset()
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
                onChange={(v) => replace(v ? [...anew, k] : anew.filter((x) => x !== k))}
              />
            )}
            <Disclosure title="Folder detection">
              <ChoiceBox
                label="Trust this folder type even if detection disagrees"
                checked={sure.includes(k)}
                onChange={(v) => confirm(v ? [...sure, k] : sure.filter((x) => x !== k))}
              />
            </Disclosure>
          </Stack>
        )
      })}
      <ErrorNote error={unread.error} />
      <Row>
        <Button
          onClick={() => {
            set({ tv: paths.films, films: paths.tv })
            agree(false)
          }}
        >
          Swap folders
        </Button>
      </Row>
      {changed && (
        <ChoiceBox
          label="Forget matches for files missing from the new folders. This cannot be undone."
          checked={approved}
          onChange={agree}
        />
      )}
    </Form>
  )
}
export function FoldersForm({ next }: Next) {
  const q = useRead('folders')
  return <Data query={q}>{(d) => <Paths key={d.tv?.path + '|' + d.films?.path} d={d} next={next} />}</Data>
}
function QualityFields({ d, next }: { d: Quality } & Next) {
  const [tv, show] = useState(d.tv),
    [films, film] = useState(d.films),
    [exclude, set] = useState(d.exclude),
    [resume, change] = useState(false)
  const save = useWrite('PUT quality', {}, next)
  const held = d.holds.shows + d.holds.films
  return (
    <Form
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      action={next ? 'Save and continue' : 'Save quality'}
      submit={() => save.mutate({ tv, films, exclude, resume_scores: resume ? held : 0 })}
    >
      <QualityPicker label="Film" value={films} onChange={film} choices={d.choices} />
      <QualityPicker label="TV episode" value={tv} onChange={show} choices={d.choices} />
      <Section title="Exclude releases">
        {(
          [
            ['full_disc', 'Full discs'],
            ['remux', 'Remuxes'],
            ['three_d', '3D releases'],
          ] as const
        ).map(([k, label]) => (
          <Toggle key={k} label={label} checked={exclude[k]} onChange={(v) => set({ ...exclude, [k]: v })} />
        ))}
      </Section>
      {held > 0 && (
        <ChoiceBox
          label={'Permanently resume ' + held + ' titles paused for custom format scores'}
          checked={resume}
          onChange={change}
        />
      )}
      {d.holds.other > 0 && <Muted>{d.holds.other} other paused titles need individual review.</Muted>}
    </Form>
  )
}
export function QualityForm({ next }: Next) {
  const q = useRead('quality')
  return <Data query={q}>{(d) => <QualityFields d={d} next={next} />}</Data>
}
function LanguageFields({ d, next }: { d: Languages } & Next) {
  const [input, type] = useState(d.subtitles.join(', ')),
    [value, set] = useState(d)
  const words = useDebounced(input),
    codes = splitWords(words)
  const outlook = useRead(
    'languages/outlook',
    { subtitles: codes.join(','), foreign: value.foreign },
    !!codes.length,
  )
  const save = useWrite('PUT languages', {}, next)
  return (
    <Form
      action={next ? 'Finish setup' : 'Save languages'}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      submit={() => save.mutate({ ...value, subtitles: splitWords(input) })}
    >
      <Field
        label="Subtitle languages"
        hint="Use comma-separated codes (en, nl). Leave blank for none."
        value={input}
        onValue={type}
      />
      {!!codes.length && <Muted>{codes.map(languageName).join(' · ')}</Muted>}
      <Field
        label="Preferred audio language"
        placeholder="Any"
        value={value.sound ?? ''}
        onValue={(sound) => set({ ...value, sound: sound || null })}
      />
      <Select
        label="Captions for deaf and hard of hearing viewers"
        value={value.sdh}
        onValue={(sdh) => set({ ...value, sdh })}
        options={[
          ['either', 'No preference'],
          ['rather', 'Prefer SDH'],
          ['never', 'Exclude SDH'],
        ]}
      />
      <Toggle
        label="Include foreign dialogue subtitles"
        checked={value.foreign}
        onChange={(foreign) => set({ ...value, foreign })}
      />
      <Toggle
        label="Only fetch subtitles for new videos"
        checked={value.only_new}
        onChange={(only_new) => set({ ...value, only_new })}
      />
      {!value.only_new && outlook.data?.said && <Muted>{outlook.data.said}</Muted>}
      <ErrorNote error={outlook.error} />
    </Form>
  )
}
export function LanguageForm({ next }: Next) {
  const q = useRead('languages')
  return <Data query={q}>{(d) => <LanguageFields d={d} next={next} />}</Data>
}
export function AdvancedForm({ d }: { d: Advanced }) {
  const [avoid, a] = useState(d.avoid.join(', ')),
    [prefer, p] = useState(d.prefer.join(', ')),
    [max, m] = useState(String(d.most_gb_per_hour ?? '')),
    [replace, r] = useState(d.replace_by_itself)
  const save = useWrite('PUT advanced')
  return (
    <Form
      saved={save.isSuccess}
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
      <Field label="Excluded words" value={avoid} onValue={a} hint="Separate words with commas." />
      <Field label="Preferred words" value={prefer} onValue={p} />
      <Field
        type="number"
        min="0"
        step="any"
        label="Maximum GB per hour"
        value={max}
        onValue={m}
        placeholder="No limit"
      />
      <Toggle label="Automatically download better copies" checked={replace} onChange={r} />
      {replace && (
        <Notice>Current videos stay in the library unless you enable cleanup in Removed videos.</Notice>
      )}
    </Form>
  )
}
export function AddressForm({ d }: { d: Address }) {
  const [value, set] = useState(d.address ?? ''),
    [links, show] = useState(d.links)
  const save = useWrite('PUT address')
  return (
    <Form
      saved={save.isSuccess}
      pending={save.isPending}
      error={save.error}
      submit={() => save.mutate({ address: value || null, links })}
    >
      <Toggle label="Include links in messages" checked={links} onChange={show} />
      <Field
        label="Public address"
        placeholder={d.seen ?? 'Automatic'}
        hint="Leave blank to use the address seen at sign-in."
        value={value}
        onValue={set}
      />
    </Form>
  )
}
export function BackupForm({ d }: { d: Backups }) {
  const [folder, set] = useState(d.named ? d.folder : ''),
    [keep, count] = useState(String(d.keep))
  const save = useWrite('PUT backups'),
    make = useWrite('POST backups')
  return (
    <Stack gap="lg">
      <Form
        saved={save.isSuccess}
        pending={save.isPending}
        error={save.error}
        submit={() => save.mutate({ folder: folder || null, keep: Number(keep) })}
      >
        <Field
          label="Backup folder"
          hint="Leave blank to use the default folder."
          value={folder}
          onValue={set}
        />
        <Row>
          <Browse path={folder} onChoose={set} />
        </Row>
        <Field label="Daily backups to keep" type="number" min="1" required value={keep} onValue={count} />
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
            <Confirm
              label="Turn off dry run"
              detail="Start downloads and file changes immediately. Any scheduled permanent deletions will resume."
              run={() => action.mutateAsync({ only: false, only_new: onlyNew })}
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
