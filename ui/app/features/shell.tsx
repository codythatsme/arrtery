import { ReviewDialog } from './reviews'
import { useLocation } from '@tanstack/react-router'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { LogOut } from '../design/icons'
import { useQueryClient } from '@tanstack/react-query'
import {
  Data,
  DesignProvider,
  Loading,
  ErrorNote,
  Field,
  Form,
  Notice,
  Panel,
  Section,
  Stack,
  Button,
} from '../design'
import { Frame, Welcome } from '../design/layout'
import { FirstLaunch } from '../design/intro'
import { useRead, useWrite, useEvents } from '../api/client'
import type { ServerState } from '../api/schema'
import { SearchTitles } from './media'
import { Appearance } from './appearance'
import { clearImports } from './import-storage'

const Setup = lazy(() => import('./setup').then(({ Setup }) => ({ default: Setup })))

function Login({ create }: { create: boolean }) {
  const login = useWrite(create ? 'POST setup/owner' : 'POST session')
  const [name, setName] = useState(''),
    [password, setPassword] = useState('')
  return (
    <Welcome>
      {create && <FirstLaunch />}
      <Panel>
        <Section title={create ? 'Create owner account' : 'Sign in'}>
          <Form
            submit={() => login.mutate({ name, password })}
            action={create ? 'Create account' : 'Sign in'}
            error={login.error}
            pending={login.isPending}
          >
            <Field label="Username" autoComplete="username" required onValue={setName} />
            <Field
              label="Password"
              type="password"
              required
              minLength={create ? 8 : undefined}
              autoComplete={create ? 'new-password' : 'current-password'}
              hint={create ? 'Use at least 8 characters.' : undefined}
              onValue={setPassword}
            />
          </Form>
        </Section>
      </Panel>
    </Welcome>
  )
}
function Shell({ state, children, logout }: { state: ServerState; children: ReactNode; logout: () => void }) {
  const owner = useRead('owner'),
    requests = useRead('requests', { state: 'asked' }),
    questions = useRead('questions'),
    downloads = useRead('downloads'),
    scan = useRead('recognition')
  return (
    <Frame
      owner={owner.data?.name ?? 'Account'}
      version={state.version}
      logout={logout}
      search={<SearchTitles />}
      groups={{
        Browse: [
          { to: '/', label: 'Overview', icon: 'overview' },
          { to: '/library', label: 'Library', icon: 'library' },
          { to: '/watching', label: 'Watch history', icon: 'watching' },
        ],
        Manage: [
          { to: '/activity', label: 'Activity', icon: 'activity', count: downloads.data?.now.length },
          { to: '/requests', label: 'Requests', icon: 'requests', count: requests.data?.requests.length },
          {
            to: '/questions',
            label: 'Questions',
            icon: 'questions',
            count: questions.data?.questions.length,
          },
          { to: '/recognition', label: 'Recognition', icon: 'recognition', count: scan.data?.titles },
        ],
        System: [
          { to: '/health', label: 'Health', icon: 'health' },
          { to: '/settings', label: 'Settings', icon: 'settings' },
        ],
      }}
    >
      {children}
    </Frame>
  )
}
export function Gate({ children }: { children: ReactNode }) {
  const catalogue = useLocation({ select: (s) => s.pathname === '/design-system' })
  const query = useRead('state')
  const offline = useEvents(!!query.data?.signed_in)
  const client = useQueryClient()
  const finished = query.data?.setup === 'done' || query.data?.signed_in === false
  useEffect(() => {
    if (finished) clearImports()
  }, [finished])
  const logout = useWrite('DELETE session', {}, () => {
    client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'state' })
  })
  return (
    <DesignProvider>
      <Appearance signedIn={!!query.data?.signed_in}>
        {query.data?.signed_in && <ReviewDialog />}
        <Data query={query}>
          {(state) => {
            if (!state.signed_in) return <Login create={state.setup === 'owner'} />
            if (catalogue && state.setup === 'done') return children
            const content = (
              <>
                <ErrorNote error={logout.error} />
                {offline && <Notice>Live updates paused. Reconnecting…</Notice>}
                {state.dry_run && <Notice>Dry run is on. Files and downloads will stay unchanged.</Notice>}
                {children}
              </>
            )
            return state.setup === 'done' ? (
              <Shell state={state} logout={() => logout.mutate(undefined)}>
                {content}
              </Shell>
            ) : (
              <Welcome wide>
                <Stack>
                  <Suspense fallback={<Loading />}>
                    <Setup state={state} />
                  </Suspense>
                  <Button variant="ghost" onClick={() => logout.mutate(undefined)}>
                    <LogOut />
                    Sign out
                  </Button>
                </Stack>
              </Welcome>
            )
          }}
        </Data>
      </Appearance>
    </DesignProvider>
  )
}
