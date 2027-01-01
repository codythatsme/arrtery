import { useState } from 'react'
import { LidarrLibrary } from './music-import'
import { useRead, useSettingsDraft } from '../api/client'
import type { MusicSettings } from '../api/schema'
import { FolderField } from './preferences'
import { Button, Data, Disclosure, Form, Link, Muted, Row, Stack, Toggle } from '../design'

export function MusicPreferences() {
  const q = useRead('music/settings')
  return <Data query={q}>{(settings) => <MusicForm settings={settings} />}</Data>
}

function MusicForm({ settings }: { settings: MusicSettings }) {
  const [importing, show] = useState(false)
  const { value, save, change, dirty } = useSettingsDraft(settings, 'PUT music/settings', settings)
  if (settings.enabled && importing)
    return <LidarrLibrary folder={settings.folder} back={() => show(false)} />
  return (
    <Form
      action="Save changes"
      disabled={!dirty}
      submit={() => save.mutate({ ...value, folder: value.folder.trim() })}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      discard={save.discard}
    >
      <Toggle
        label="Enable music tracking"
        checked={value.enabled}
        hint="Show Music in the sidebar. Turning this off pauses tracking and keeps your collection and files."
        onChange={(enabled) => change({ enabled })}
      />
      {value.enabled && (
        <Stack>
          <FolderField
            label="Music folder"
            value={value.folder}
            placeholder="/media/music"
            onValue={(folder) => change({ folder })}
            hint="Use a separate folder for music. Leave blank to track without downloading."
          />
          {settings.folder && value.folder.trim() !== settings.folder && (
            <Muted>Changing folders leaves existing audio in place.</Muted>
          )}
          {settings.enabled && (
            <Row>
              <Link to="/music">Open Music</Link>
              {!dirty && (
                <Button variant="link" onClick={() => show(true)}>
                  Import from Lidarr
                </Button>
              )}
            </Row>
          )}
          <Disclosure title="How music tracking works">
            <Muted>
              Choose songs and albums on MusicBrainz, or follow an artist for new studio albums and EPs.
            </Muted>
            <Muted>
              Songs go in Artist / Album (Year), or Artist / Singles when the album is unknown. Requests use
              your{' '}
              <Link to="/settings/$section" params={{ section: 'connections' }}>
                search sites and downloaders
              </Link>
              .
            </Muted>
          </Disclosure>
        </Stack>
      )}
    </Form>
  )
}
