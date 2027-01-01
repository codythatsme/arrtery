import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiFailure, useDebounced, useRead, useWrite } from '../api/client'
import type { Browse, DryRun, Folder, Folders, MusicSettings } from '../api/schema'
import { Button, Data, Disclosure, ErrorNote, Field, Muted, Notice, Row, Stack, Toggle } from '../design'
import { ArrowUp, Folder as FolderIcon } from '../design/icons'
import { SetupCard, SetupList, SetupModes, SetupRow } from '../design/setup'
import { count } from '../format'
import { bytes } from './media'
import { FolderOptions, useFolderDraft, type Root } from './preferences'
import { importProblem, requiredFolder, revise, sources, type SourceApp } from './import-review'
import { ImportSource, importLabel } from './imports'
import type { ImportSession } from './import-session'
import { SetupConnections } from './setup-connections'
import { useSetupStatus } from './setup-status'

type Collection = Root | 'music'
const titles = { films: 'Films', tv: 'TV shows', music: 'Music' }
const sourceDetail = {
  sonarr: 'TV shows and settings',
  radarr: 'Films and settings',
  prowlarr: 'Search sites',
  lidarr: 'Artists, albums and downloaders',
}
const roots = ['films', 'tv'] as const

export function folderProblem(f: Folder | null, dry: boolean) {
  if (!f) return
  if (!f.there) return 'Folder unavailable'
  if (f.said || f.unread) return f.said || 'Some files can’t be read'
  if (!dry && !f.writable) return 'Read-only folder'
}

function ChooseFolder({
  kind,
  current,
  back,
  choose,
  draft,
  folder,
  odd,
  importing,
  dry,
}: {
  kind: Collection
  current: string
  back: () => void
  choose: (path: string) => void
  draft: ReturnType<typeof useFolderDraft>
  folder: Folder | null
  odd: boolean
  importing: boolean
  dry: boolean
}) {
  const [path, open] = useState<string | undefined>(current || undefined)
  const [parent, createIn] = useState<string>()
  const [name, edit] = useState('')
  const dir = useDebounced(path ?? '')
  const listing = useRead('browse', { path: dir })
  const create = useWrite('POST browse', {}, (data: Browse) => {
    const made = data.folders.find((f) => f.name === name.trim())
    if (made) open(made.path)
    createIn(undefined)
    edit('')
  })
  const shown = path ?? listing.data?.path ?? ''
  useSetupStatus(!!create.error, (path !== undefined && path !== current) || !!name.trim())
  if (parent)
    return (
      <SetupCard
        title="Create a folder"
        description={'This will create a folder in ' + parent + ' on the arrtery server.'}
        back={() => {
          create.reset()
          edit('')
          createIn(undefined)
        }}
        action="Create folder"
        next={() => create.mutate({ path: parent, names: [name.trim()] })}
        disabled={!name.trim() || dry}
        pending={create.isPending}
        error={create.error}
      >
        <Field
          label="New folder name"
          required
          value={name}
          onValue={(value) => {
            create.reset()
            edit(value)
          }}
        />
        {dry && <Notice>Turn off dry run to create folders on this server.</Notice>}
      </SetupCard>
    )
  return (
    <SetupCard
      title={titles[kind] + ' folder'}
      back={back}
      action="Use folder"
      description="Browse the arrtery server or enter the full path."
      disabled={!shown.trim() || shown.trim() === '/'}
      next={() => choose(shown.trim())}
      alternative={
        current && (
          <Button variant="ghost" onClick={() => choose('')}>
            {importing ? 'Edit import' : 'Clear'}
          </Button>
        )
      }
    >
      <Field label="Folder path" value={shown} onValue={open} autoComplete="off" />
      <Stack gap="sm">
        {listing.error && (
          <Row>
            <Button variant="link" onClick={() => open(undefined)}>
              Reset path
            </Button>
          </Row>
        )}
        <Data query={listing}>
          {(d) => (
            <>
              <Row spread>
                {d.up && (
                  <Button variant="ghost" onClick={() => open(d.up!)}>
                    <ArrowUp /> Go up
                  </Button>
                )}
                <Button variant="link" disabled={shown !== d.path} onClick={() => createIn(d.path)}>
                  Create a folder
                </Button>
              </Row>
              {d.folders.length ? (
                <SetupList>
                  {d.folders.map((f) => (
                    <SetupRow key={f.path} icon={FolderIcon} label={f.name} onClick={() => open(f.path)} />
                  ))}
                </SetupList>
              ) : (
                <Muted>No subfolders</Muted>
              )}
            </>
          )}
        </Data>
        {folder && folder.path === shown && (
          <Muted>
            {count(folder.videos, 'video')}
            {folder.counting && ' · Scanning'}
            {folder.free_bytes != null && ' · ' + bytes(folder.free_bytes) + ' free'}
          </Muted>
        )}
        {kind !== 'music' && <FolderOptions kind={kind} folder={folder} draft={draft} odd={odd} />}
        <ErrorNote error={draft.unread.error} />
      </Stack>
    </SetupCard>
  )
}

export function FolderSetup({
  d,
  music,
  active,
  dry,
  needsFilmKey,
  session,
  app,
  selectApp,
  next,
  action,
  back,
}: {
  d: Folders
  music?: MusicSettings
  active: boolean
  dry: boolean
  needsFilmKey?: boolean
  session: ImportSession
  app?: SourceApp
  selectApp: (app?: SourceApp) => void
  next: () => void
  action?: string
  back?: () => void
}) {
  const [mode, setMode] = useState<'manual' | 'import'>(() => (session.plans.length ? 'import' : 'manual'))
  const [editing, setEditing] = useState<Collection>()
  const [musicPath, setMusicPath] = useState<string>()
  const [catalogues, showCatalogues] = useState(false)
  const client = useQueryClient()
  const saveMusic = useWrite('PUT music/settings', {}, (data: MusicSettings) => {
    client.setQueryData(['music/settings', {}], data)
    setMusicPath(undefined)
  })
  const dryRun = useWrite('PUT dry-run', {}, (data: DryRun) => client.setQueryData(['dry-run', {}], data))
  const draft = useFolderDraft(d)
  const {
    value: { paths, anew, sure },
    change,
    save,
  } = draft
  const { plans } = session
  const importing = plans.map((plan) => sources[plan.app]).join(', ')
  const odd = useRead('recognition', {}, active).data?.odd ?? []
  const planFor = (kind: Collection) => plans.find((p) => requiredFolder(p) === kind)
  const path = (kind: Collection) =>
    planFor(kind)?.choice.local.trim() ??
    (kind === 'music' ? (musicPath ?? music?.folder ?? '') : paths[kind])
  const lidarr = plans.find((p) => p.app === 'lidarr')
  const musicDirty = !!music?.enabled && path('music') !== music.folder
  const any = roots.some((k) => path(k))
  const replacing = roots.some((k) => d[k] && path(k) !== d[k].path)
  const dirty = roots.some((k) => path(k) !== (d[k]?.path ?? '')) || !!anew.length || !!sure.length
  const showKey = !!path('films') && needsFilmKey
  const canSwap = any && !roots.some(planFor)
  const catalogue = (
    <SetupRow
      label="Film and TV catalogues"
      problem={showKey}
      detail={showKey ? 'Add a TMDB key to identify films' : 'Names, descriptions and posters'}
      onClick={() => showCatalogues(true)}
    />
  )
  const issue = plans.find(importProblem)
  const error = saveMusic.error ?? save.error ?? dryRun.error
  const failed = error instanceof ApiFailure ? error.field : undefined
  const rowError = (failed === 'films' || failed === 'tv') && (mode === 'manual' || planFor(failed))
  const needsDryRun = !!plans.length && !dry
  useSetupStatus(Boolean(error && error.name !== 'AbortError'), dirty || musicDirty)
  function select(source?: SourceApp) {
    setMode('import')
    session.discard.reset()
    selectApp(source)
  }
  const close = () => {
    save.reset()
    saveMusic.reset()
    select()
  }
  if (app && active) {
    return (
      <ImportSource
        app={app}
        session={session}
        done={close}
        local={
          app === 'prowlarr'
            ? undefined
            : app === 'lidarr'
              ? path('music')
              : paths[app === 'radarr' ? 'films' : 'tv']
        }
        onRead={() => change({})}
      />
    )
  }
  if (catalogues) {
    const close = () => showCatalogues(false)
    return <SetupConnections role="catalogue" active={active} back={close} next={close} />
  }
  if (editing)
    return (
      <ChooseFolder
        kind={editing}
        draft={draft}
        odd={editing !== 'music' && odd.includes(editing)}
        current={path(editing)}
        importing={!!planFor(editing)}
        dry={dry}
        folder={editing === 'music' ? null : d[editing]}
        back={() => setEditing(undefined)}
        choose={(value) => {
          saveMusic.reset()
          const plan = planFor(editing)
          if (plan && !value) {
            select(plan.app)
          } else if (plan) {
            session.change(revise(plan, { local: value }))
            change({})
          } else if (editing === 'music') setMusicPath(value)
          else change({ paths: { ...paths, [editing]: value } })
          setEditing(undefined)
        }}
      />
    )

  async function continueSetup() {
    try {
      if (needsDryRun) await dryRun.mutateAsync({ only: true })
      if (dirty) {
        const saved = await save.mutateAsync({
          tv: path('tv') || null,
          films: path('films') || null,
          anew,
          sure,
        })
        for (const plan of plans) {
          const kind = requiredFolder(plan)
          const local = kind && kind !== 'music' && saved[kind]?.path
          if (local && local !== plan.choice.local)
            session.change({ ...plan, choice: { ...plan.choice, local } })
        }
      }
      if (musicDirty) {
        const saved = await saveMusic.mutateAsync({ enabled: true, folder: path('music') })
        if (lidarr && saved.folder !== lidarr.choice.local)
          session.change(revise(lidarr, { local: saved.folder }))
      }
      next()
    } catch {
      // The failing mutation owns the error. Stay on this step with the paths intact.
    }
  }

  return (
    <SetupCard
      title="Library folders"
      back={back}
      description={
        mode === 'import'
          ? 'Copy settings from one or more apps. The originals stay unchanged.'
          : importing
            ? 'Choose local folders. Your selections from ' + importing + ' are still included.'
            : 'Choose where your films and TV shows live. You can add either or both.'
      }
      next={continueSetup}
      disabled={!!issue}
      error={rowError ? undefined : error}
      pending={save.isPending || saveMusic.isPending || dryRun.isPending}
      discard={save.discard}
      skip={!any && !music?.enabled && !plans.length && !dirty && !action}
      action={needsDryRun ? 'Continue in dry run' : action}
    >
      <Stack gap="sm">
        <SetupModes
          label="Library source"
          choices={[
            ['manual', 'Choose folders'],
            ['import', 'Import'],
          ]}
          value={mode}
          change={setMode}
        />
        {mode === 'manual' ? (
          <>
            <SetupList>
              {roots.map((kind) => {
                const problem =
                  failed === kind
                    ? error?.message
                    : path(kind) === d[kind]?.path
                      ? folderProblem(d[kind], dry) ||
                        (odd.includes(kind) && !sure.includes(kind) ? 'Check the folder type' : undefined)
                      : undefined
                return (
                  <SetupRow
                    key={kind}
                    label={titles[kind]}
                    name={'Choose ' + titles[kind] + ' folder'}
                    detail={problem || path(kind) || 'Choose a folder'}
                    art={kind}
                    problem={!!problem}
                    onClick={() => setEditing(kind)}
                  />
                )
              })}
            </SetupList>
            {(canSwap || !showKey) && (
              <Disclosure title="More options">
                {canSwap && (
                  <Row>
                    <Button
                      onClick={() =>
                        change({ paths: { tv: paths.films, films: paths.tv }, sure: [], anew: [] })
                      }
                    >
                      Swap folders
                    </Button>
                  </Row>
                )}
                {!showKey && catalogue}
              </Disclosure>
            )}
          </>
        ) : (
          <SetupList>
            {(Object.keys(sources) as SourceApp[])
              .filter((id) => id !== 'lidarr')
              .map((id) => {
                const plan = plans.find((p) => p.app === id)
                const kind = plan && requiredFolder(plan)
                const problem = plan && (importProblem(plan) || (kind && failed === kind && error?.message))
                return (
                  <SetupRow
                    key={id}
                    label={sources[id]}
                    problem={!!problem}
                    selected={!!plan}
                    detail={problem || (plan ? importLabel(plan) : sourceDetail[id])}
                    name={(plan ? 'Review ' : 'Import from ') + sources[id]}
                    onClick={() => select(id)}
                  />
                )
              })}
          </SetupList>
        )}
        {music && (
          <Toggle
            label="Enable music tracking"
            hint={
              lidarr
                ? 'Discard the Lidarr preview to turn this off.'
                : 'Add Music to the sidebar to request songs and albums, follow artists or import from Lidarr.'
            }
            checked={music.enabled}
            disabled={saveMusic.isPending || !!lidarr}
            onChange={(enabled) => saveMusic.mutate({ enabled, folder: music.folder })}
          />
        )}
        {music?.enabled && (
          <SetupList>
            <SetupRow
              label="Music folder"
              name="Choose Music folder"
              detail={path('music') || 'Optional · track without downloading'}
              icon={FolderIcon}
              onClick={() => setEditing('music')}
            />
            <SetupRow
              label={lidarr ? 'Lidarr' : 'Import from Lidarr'}
              name={lidarr ? 'Review Lidarr' : 'Import from Lidarr'}
              detail={lidarr ? importProblem(lidarr) || importLabel(lidarr) : sourceDetail.lidarr}
              selected={!!lidarr}
              problem={!!lidarr && !!importProblem(lidarr)}
              onClick={() => select('lidarr')}
            />
          </SetupList>
        )}
      </Stack>
      {showKey && catalogue}
      {issue && mode === 'manual' && (
        <Button variant="link" onClick={() => select(issue.app)}>
          Check the {sources[issue.app]} preview
        </Button>
      )}
      {replacing && (
        <Notice>
          Saving will forget matches for files missing from the new folders. This cannot be undone.
        </Notice>
      )}
      {needsDryRun && (
        <Muted>Continuing turns on dry run. Files and downloads stay unchanged until you turn it off.</Muted>
      )}
    </SetupCard>
  )
}
