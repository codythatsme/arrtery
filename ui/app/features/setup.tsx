import { useCallback, useState, type ReactNode } from 'react'
import { useIsMutating } from '@tanstack/react-query'
import { useSetupNavigation } from './setup-navigation'
import { ApiFailure, useRead, useWrite } from '../api/client'
import type { Folders, ServerState } from '../api/schema'
import {
  Button,
  Data,
  Disclosure,
  ErrorNote,
  Field,
  IconButton,
  Loading,
  Modal,
  Muted,
  Notice,
  Stack,
} from '../design'
import { FirstLaunch } from '../design/intro'
import { LogOut } from '../design/icons'
import { ThemeButton } from '../design/layout'
import { SetupCard, SetupFrame, SetupList, SetupRow, type SetupItem } from '../design/setup'
import { count, resolution } from '../format'
import { languageName } from './choices'
import { SetupConnections, stagedConnections } from './setup-connections'
import { FolderSetup, folderProblem } from './setup-folders'
import { SetupQuality, SetupSubtitles } from './setup-preferences'
import { SetupStatus, type FormStatus, type Stop } from './setup-status'
import { DryRun } from './settings'
import { ImportSource, ImportSummary, TrackingChoices, importLabel } from './imports'
import { useImportSession, type ImportSession } from './import-session'
import {
  hasTracking,
  trackingCounts,
  importProblem,
  needsQualityReview,
  requiredFolder,
  sources,
  type SourceApp,
} from './import-review'

const labels: Record<Stop, string> = {
  owner: 'Account',
  folders: 'Folders',
  media_server: 'Media server',
  source: 'Search sites',
  downloader: 'Downloaders',
  quality: 'Quality',
  subtitles: 'Subtitles',
  tracking: 'Tracking',
  review: 'Review',
}

function Owner({ active }: { active: boolean }) {
  const create = useWrite('POST setup/owner')
  const [name, setName] = useState(''),
    [password, setPassword] = useState('')
  const failed = create.error instanceof ApiFailure ? create.error.field : undefined
  const invalidName = failed === 'name' ? create.error?.message : undefined
  const invalidPassword = failed === 'password' ? create.error?.message : undefined
  return (
    <>
      {active && <FirstLaunch />}
      <SetupCard
        title="Create owner account"
        description="You’ll use this account to sign in and manage arrtery."
        action="Create account"
        next={() => create.mutate({ name: name.trim(), password })}
        pending={create.isPending}
        disabled={active && (!name.trim() || Array.from(password).length < 8)}
        error={invalidName || invalidPassword ? undefined : create.error}
      >
        <Field
          label="Username"
          disabled={!active}
          autoComplete="username"
          required
          value={name}
          invalid={invalidName}
          onValue={(value) => {
            create.reset()
            setName(value)
          }}
        />
        <Field
          label="Password"
          disabled={!active}
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          hint="Use at least 8 characters."
          value={password}
          invalid={invalidPassword}
          onValue={(value) => {
            create.reset()
            setPassword(value)
          }}
        />
      </SetupCard>
    </>
  )
}

function StatusReport({
  id,
  report,
  children,
}: {
  id: Stop
  report: (id: Stop, key: string, status?: FormStatus) => void
  children: ReactNode
}) {
  const update = useCallback((key: string, status?: FormStatus) => report(id, key, status), [id, report])
  return <SetupStatus value={update}>{children}</SetupStatus>
}

function Review({
  steps,
  back,
  visit,
  session,
  dry,
  pending,
}: {
  steps: SetupItem<Stop>[]
  back: () => void
  visit: (id: Stop, app?: SourceApp) => void
  session: ImportSession
  dry: boolean
  pending?: ReactNode
}) {
  const finish = useWrite('POST setup/step')
  const enable = useWrite('PUT dry-run')
  const { plans, apply } = session
  const importing = plans.length > 0
  const issue = steps.some((s) => s.blocked)
  let description = 'Select any row to change your choices.'
  if (issue) description = 'Check the highlighted steps before you finish.'
  else if (steps.some((s) => s.problem))
    description = 'You can fix the highlighted items now or later in Settings.'
  else if (apply.data)
    description = 'Your selections are saved. You can still make changes before you finish.'
  const action = importing ? (dry ? 'Apply import' : 'Turn on dry run') : 'Finish setup'
  function submit() {
    if (!importing)
      finish.mutate(
        { at: 'done' },
        { label: action, danger: false, detail: 'You can change these settings later.' },
      )
    else if (!dry) enable.mutate({ only: true })
    else
      apply.mutate(undefined, {
        label: action,
        danger: false,
        detail: 'This saves the selection and clears your previews. You can’t undo the import.',
      })
  }
  return (
    <SetupCard
      title={apply.data ? 'Import complete' : 'Review setup'}
      back={back}
      description={description}
      action={action}
      disabled={issue || !!pending}
      next={submit}
      pending={enable.isPending || finish.isPending || apply.isPending}
      error={apply.error ?? enable.error ?? finish.error}
    >
      {pending}
      {!!apply.data?.conflicts && (
        <Notice>
          Skipped {count(apply.data.conflicts, 'conflicting item')}. Check your library and connections.
        </Notice>
      )}
      <SetupList>
        {steps
          .filter((s) => !s.locked && s.id !== 'review')
          .map((s) => (
            <SetupRow
              key={s.id}
              label={s.label}
              name={'Edit ' + s.label}
              value={s.summary || 'Not set up'}
              problem={s.problem}
              onClick={() => visit(s.id)}
            />
          ))}
      </SetupList>
      {importing && (
        <Disclosure title="Import details" value={plans.map((p) => sources[p.app]).join(', ')}>
          {plans.map((p) => (
            <Stack gap="sm" key={p.app}>
              <SetupRow
                label={sources[p.app]}
                detail={importLabel(p)}
                onClick={() => visit('folders', p.app)}
              />
              <ImportSummary plan={p} />
            </Stack>
          ))}
        </Disclosure>
      )}
      {plans.some((p) => p.choice.blocks.length) && (
        <Muted>Selected releases will be blocked across all sites.</Muted>
      )}
      {dry ? (
        <Muted>Dry run is on. Files and downloads stay unchanged until you turn it off in Settings.</Muted>
      ) : (
        importing && <Muted>Turn on dry run to import without changing files or starting downloads.</Muted>
      )}
    </SetupCard>
  )
}

export function Setup({
  state,
  logout,
  logoutError,
}: {
  state: ServerState
  logout: () => void
  logoutError: Error | null
}) {
  const signed = state.signed_in
  const session = useImportSession(signed)
  const { plans, restoring } = session
  const folders = useRead('folders', {}, signed)
  const music = useRead('music/settings', {}, signed)
  const connections = useRead('connections', {}, signed)
  const quality = useRead('quality', {}, signed)
  const languages = useRead('languages', {}, signed)
  const parts = useRead('parts', {}, signed)
  const recognition = useRead('recognition', {}, signed)
  const dryRun = useRead('dry-run', {}, signed)
  const dry = dryRun.data?.only ?? !!state.dry_run
  const waiting = [folders, music, connections, languages, quality, parts, dryRun].find((q) => !q.data)
  const filmKey = connections.data?.connections.find((c) => c.part === 'tmdb')?.settings.key
  const needsFilmKey =
    parts.data?.parts.some((p) => p.id === 'tmdb' && p.settings.some((f) => f.key === 'key' && f.needed)) &&
    !(typeof filmKey === 'object' && filmKey.set)
  const tracking = plans.filter(hasTracking)
  const [forms, setForms] = useState<Partial<Record<Stop, Record<string, FormStatus>>>>({})
  const report = useCallback((id: Stop, key: string, status?: FormStatus) => {
    setForms((old) => {
      const next = { ...old[id] }
      if (status) next[key] = status
      else delete next[key]
      return { ...old, [id]: next }
    })
  }, [])
  const busy = useIsMutating() > 0 || restoring || (signed && state.setup === 'folders' && folders.isPending)
  const { steps, active, furthest, app, selectApp, visit, back, next, action, editing, error } =
    useSetupNavigation(state, tracking.length > 0, busy)
  const conflicts = plans.some((p) => {
    if (p.app === app) return false
    const kind = requiredFolder(p)
    return (
      !!importProblem(p) ||
      (kind === 'music'
        ? !music.data?.enabled || music.data.folder !== p.choice.local
        : kind && folders.data?.[kind]?.path !== p.choice.local)
    )
  })
  const items: SetupItem<Stop>[] = steps.map((id, index) => {
    const item: SetupItem<Stop> = {
      id,
      label: labels[id],
      reached: index <= furthest,
      completed: index < furthest,
      locked: id === 'owner',
    }
    if (id === 'owner') item.summary = 'Created'
    if (id === 'folders') {
      const roots = [folders.data?.films, folders.data?.tv].filter((v) => !!v)
      item.summary =
        roots.length === 2
          ? 'Films and TV shows'
          : folders.data?.films
            ? 'Films'
            : folders.data?.tv
              ? 'TV shows'
              : 'Not set up'
      if (music.data?.enabled) item.summary = roots.length ? item.summary + ' · Music' : 'Music'
      item.skipped = !roots.length && !plans.length && !music.data?.enabled
      const warning =
        roots.map((f) => folderProblem(f, dry)).find(Boolean) ||
        (recognition.data?.odd.length ? 'Check the folder type' : undefined) ||
        (folders.data?.films && needsFilmKey ? 'Add a TMDB key' : undefined)
      if (warning) {
        item.problem = true
        item.summary = warning
      }
      if (conflicts && active !== id) {
        item.blocked = true
        item.problem = true
        item.summary = 'Check import'
      }
    }
    if (id === 'media_server' || id === 'downloader' || id === 'source') {
      const saved = connections.data?.connections.filter((c) => c.role === id) ?? []
      const names = [...saved, ...stagedConnections(plans, id)].map((c) => c.name)
      item.skipped = names.length === 0
      item.summary =
        names.length > 2
          ? count(names.length, id === 'source' ? 'site' : 'connection')
          : names.join(', ') || 'Not connected'
      const failed = saved.find((c) => c.problem)
      if (failed) {
        item.problem = true
        item.summary = 'Check ' + failed.name
      }
    }
    if (id === 'quality' && quality.data) {
      const { films, tv } = quality.data
      item.summary =
        films.resolution === tv.resolution
          ? resolution(tv.resolution)
          : resolution(films.resolution) + ' films · ' + resolution(tv.resolution) + ' TV'
      if (active !== id && item.reached && plans.some(needsQualityReview)) {
        item.blocked = true
        item.problem = true
        item.summary = 'Review imported rules'
      }
    }
    if (id === 'subtitles' && languages.data) {
      const selected = languages.data.subtitles
      const provider = connections.data?.connections.find((c) => c.role === 'subtitles')
      item.summary = selected.length
        ? (selected.length > 2 ? count(selected.length, 'language') : selected.map(languageName).join(', ')) +
          ' · ' +
          (provider?.name ?? 'No provider')
        : 'Off'
      item.skipped = !selected.length
      if (provider?.problem) {
        item.problem = true
        item.summary = 'Check ' + provider.name
      }
    }
    if (id === 'tracking') {
      const counts = tracking.map(trackingCounts)
      const following = counts.reduce((sum, t) => sum + t.following, 0)
      const missing = counts.reduce((sum, t) => sum + t.missing, 0)
      item.summary =
        (following ? 'Following ' + following.toLocaleString() : 'Upcoming off') +
        (missing ? ' · ' + count(missing, 'gap') + ' requested' : ' · No older gaps')
    }
    const status = Object.values(forms[id] ?? {})
    if (status.includes('error') || (status.length && active !== id)) {
      item.problem = true
      item.blocked = true
      item.summary = status.includes('error') ? 'Check settings' : 'Unsaved changes'
    }
    return item
  })

  function render(id: Stop) {
    const here = active === id
    const navigation = { back, next, action: here ? action : undefined }
    // Remount the account card without the entered credentials once setup moves on.
    if (id === 'owner') return <Owner key={here ? 'create' : 'created'} active={here} />
    if (id === 'folders') {
      const library = (d: Folders) => (
        <FolderSetup
          d={d}
          music={music.data}
          dry={dry}
          needsFilmKey={needsFilmKey}
          active={here}
          session={session}
          app={app}
          selectApp={selectApp}
          next={next}
          action={navigation.action}
          back={here && editing ? back : undefined}
        />
      )
      if (restoring) return <Loading />
      // Keep the same card in the stack while the first signed-in read completes.
      if (folders.isPending) return library({ films: null, tv: null })
      return <Data query={folders}>{library}</Data>
    }
    if (id === 'quality')
      return (
        <Data query={quality}>
          {(data) => <SetupQuality data={data} session={session} {...navigation} />}
        </Data>
      )
    if (id === 'subtitles')
      return (
        <Data query={languages}>
          {(data) => <SetupSubtitles data={data} {...navigation} active={here} />}
        </Data>
      )
    if (id === 'tracking')
      return (
        <SetupCard
          title="Tracking"
          description="Follow new releases without filling old gaps. Choose any older releases you want to request."
          {...navigation}
        >
          {tracking.map((plan) => (
            <TrackingChoices key={plan.app} plan={plan} change={session.change} />
          ))}
        </SetupCard>
      )
    if (id === 'review')
      return (
        <Review
          steps={items}
          back={back}
          visit={(id, app) => visit(id, app, true)}
          session={session}
          dry={dry}
          pending={
            waiting &&
            (waiting.error ? (
              <Notice>
                {waiting.error.message} <Button onClick={() => void waiting.refetch()}>Try again</Button>
              </Notice>
            ) : (
              <Loading />
            ))
          }
        />
      )
    if (id === 'source' && here && app === 'prowlarr')
      return <ImportSource app={app} session={session} done={() => selectApp(undefined)} />
    return (
      <SetupConnections
        role={id}
        active={here}
        plans={plans}
        openImport={(app) => {
          if (app === 'prowlarr') {
            session.discard.reset()
            selectApp(app)
          } else visit('folders', app)
        }}
        {...navigation}
      />
    )
  }

  return (
    <SetupFrame
      steps={items}
      active={active}
      busy={busy}
      visit={(id) => visit(id, undefined, active === 'review')}
      notice={
        <>
          <ErrorNote error={logoutError ?? error} />
          {session.message && (
            <Notice>
              {session.message}{' '}
              <Button variant="link" onClick={() => session.say('')}>
                Dismiss
              </Button>
            </Notice>
          )}
        </>
      }
      tools={
        signed && (
          <>
            <Modal
              title="Dry run"
              trigger={
                <Button variant="ghost" aria-pressed={dry}>
                  Dry run {dry ? 'on' : 'off'}
                </Button>
              }
            >
              <DryRun />
            </Modal>
            <ThemeButton />
            <IconButton icon={LogOut} label="Sign out" disabled={busy} onClick={logout} />
          </>
        )
      }
    >
      {(id) => (
        <StatusReport id={id} report={report}>
          {render(id)}
        </StatusReport>
      )}
    </SetupFrame>
  )
}
