import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { Connection, Part } from '../api/schema'
import { Button, Data, Disclosure, ErrorNote, Muted, Notice, Row, Stack } from '../design'
import { Credit } from '../design/layout'
import { SetupCard, SetupList, SetupRow } from '../design/setup'
import { ConnectionForm, roles } from './connections'
import type { SourceApp, ImportPlan } from './import-review'
import { sources } from './import-review'

const questions = {
  media_server: 'Which app do you use to watch films and TV shows?',
  source: 'Which sites should arrtery search for releases?',
  downloader: 'Which app should handle your downloads?',
  subtitles: 'Where should arrtery look for subtitles?',
  catalogue: 'These services supply titles, descriptions and posters.',
}
const more = {
  media_server: 'Add another media server',
  source: 'Add another site',
  downloader: 'Add another downloader',
  subtitles: 'Add another provider',
  catalogue: 'More catalogues',
}
const hints: Record<string, string> = {
  plex: 'Sign in or use a server token',
  jellyfin: 'Use a Jellyfin API key',
  newznab: 'Search Usenet',
  torznab: 'Search torrents',
  usenet: 'Built in · Requires a news server account',
  sabnzbd: 'Usenet',
  qbittorrent: 'Torrents',
  transmission: 'Torrents',
  opensubtitles: 'Use a free OpenSubtitles account',
}

export function stagedConnections(plans: ImportPlan[], role: string) {
  return plans.flatMap(({ app, preview, choice }) =>
    role === (app === 'prowlarr' ? 'source' : 'downloader')
      ? choice.links.flatMap(({ index }) => {
          const link = preview.links[index]
          return link ? [{ name: link.name, app }] : []
        })
      : [],
  )
}

export function SetupConnections({
  role,
  back,
  next,
  active,
  plans = [],
  openImport,
  action,
}: {
  role: keyof typeof questions
  active: boolean
  back: () => void
  next: () => void
  action?: string
  plans?: ImportPlan[]
  openImport?: (app: SourceApp) => void
}) {
  const parts = useRead('parts')
  const connections = useRead('connections')
  const order = useWrite('POST connections/order')
  const [editing, edit] = useState<{ part: Part; connection?: Connection }>()
  const close = () => edit(undefined)
  if (editing)
    return <ConnectionForm key={editing.part.id} {...editing} setup={{ back: close, active }} done={close} />
  const staged = stagedConnections(plans, role)
  const saved = connections.data?.connections.filter((c) => c.role === role) ?? []
  const configured = saved.length + staged.length > 0
  const loading = !parts.data || !connections.data
  const usingSites = role === 'source'
  return (
    <SetupCard
      title={roles[role]}
      description={questions[role]}
      back={back}
      next={next}
      disabled={loading}
      skip={!configured && role !== 'catalogue' && !action}
      action={role === 'catalogue' ? 'Done' : action}
    >
      <Data query={parts}>
        {({ parts }) => (
          <Data query={connections}>
            {() => {
              const available = parts.filter((p) => p.role === role)
              const choices = available.filter(
                (p) =>
                  !p.not_yet &&
                  (p.sign_in || p.settings.length) &&
                  (role !== 'catalogue' || !saved.some((c) => c.part === p.id)),
              )
              const add = (
                <SetupList>
                  {usingSites && openImport && !staged.length && (
                    <SetupRow
                      label="Import from Prowlarr"
                      detail="Choose existing search sites"
                      onClick={() => openImport('prowlarr')}
                    />
                  )}
                  {choices.map((part) => (
                    <SetupRow
                      key={part.id}
                      label={part.name}
                      name={'Add ' + part.name}
                      detail={hints[part.id] || part.about}
                      onClick={() => edit({ part })}
                    />
                  ))}
                  {available
                    .filter((p) => p.not_yet)
                    .map((p) => (
                      <SetupRow key={p.id} label={p.name} detail={p.not_yet} disabled onClick={() => {}} />
                    ))}
                </SetupList>
              )
              return (
                <Stack>
                  <ErrorNote error={order.error} />
                  {configured && (
                    <SetupList>
                      {saved.map((c, index) => {
                        const part = available.find((p) => p.id === c.part)
                        const editable = part && (part.settings.length || part.sign_in)
                        const detail =
                          c.problem?.said ||
                          (typeof c.settings.address === 'string'
                            ? c.settings.address
                            : part?.about || 'Connected')
                        return (
                          <Stack key={c.id} gap="xs">
                            {editable ? (
                              <SetupRow
                                label={c.name}
                                name={'Edit ' + c.name}
                                detail={detail}
                                problem={!!c.problem}
                                value={c.problem ? 'Check' : 'Edit'}
                                onClick={() => edit({ part, connection: c })}
                              />
                            ) : (
                              <Muted>
                                {c.name} · {detail}
                              </Muted>
                            )}
                            {c.hints.map((h) => (
                              <Muted key={h}>{h}</Muted>
                            ))}
                            {index > 0 && (
                              <Row>
                                <Button
                                  size="sm"
                                  variant="link"
                                  onClick={() => {
                                    const ids = saved.map((item) => item.id)
                                    ids.splice(index, 1)
                                    ids.splice(index - 1, 0, c.id)
                                    order.mutate({ ids })
                                  }}
                                >
                                  Move up
                                </Button>
                              </Row>
                            )}
                          </Stack>
                        )
                      })}
                      {staged.map(({ app, name }, index) => (
                        <SetupRow
                          key={index}
                          label={name}
                          detail={'Selected for import from ' + sources[app]}
                          onClick={() => openImport?.(app)}
                        />
                      ))}
                    </SetupList>
                  )}
                  {configured && choices.length ? <Disclosure title={more[role]}>{add}</Disclosure> : add}
                  {!available.length && (
                    <Notice>No services are available. You can add one later in Settings.</Notice>
                  )}
                  {available.map(
                    (part) =>
                      part.credit && (
                        <Credit key={part.id} provider={part.id} href={part.credit.link}>
                          {part.credit.said}
                        </Credit>
                      ),
                  )}
                </Stack>
              )
            }}
          </Data>
        )}
      </Data>
    </SetupCard>
  )
}
