import { useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRead, useWrite } from '../api/client'
import { ThemeControl } from '../design/layout'
import { ErrorNote, Muted, Section, Select, Stack } from '../design'

// This public label only distinguishes browser profiles. Clearing site data
// starts a new one. A different login cookie must not change the label.
let current: string | undefined
function browserId() {
  if (current) return current
  const random = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  try {
    const saved = localStorage.getItem('browser')
    current = saved && /^[a-f0-9]{12}$/.test(saved) ? saved : random
    localStorage.setItem('browser', current)
  } catch {
    current = random
  }
  return current
}

function usePreference(enabled: boolean) {
  const client = useQueryClient()
  const query = useRead('theme', {}, enabled)
  const save = useWrite('PUT theme', {}, (data) => client.setQueryData(['theme', {}], data), false)
  const browser = enabled ? browserId() : ''
  const own = query.data?.browsers.find((b) => b.id === browser)?.theme
  return { query, save, browser, own }
}

export function Appearance({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const { query, save, browser, own } = usePreference(signedIn)
  const [system, setSystem] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const changed = () => setSystem(media.matches)
    media.addEventListener('change', changed)
    return () => media.removeEventListener('change', changed)
  }, [])
  const mode = own ?? query.data?.theme ?? 'system'
  const dark = mode === 'system' ? system : mode === 'dark'
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  return (
    <ThemeControl
      value={{
        dark,
        toggle: () => save.mutate({ theme: dark ? 'light' : 'dark', browser }),
        pending: save.isPending || !query.data,
      }}
    >
      <ErrorNote error={save.error ?? query.error} />
      {children}
    </ThemeControl>
  )
}

export function AppearanceSettings() {
  const { query, save, browser, own } = usePreference(true)
  const choices = [
    ['system', 'Match system'],
    ['light', 'Light'],
    ['dark', 'Dark'],
  ] as const
  return (
    <Section title="Appearance">
      <Stack>
        <Select
          label="Default theme"
          options={choices}
          value={query.data?.theme ?? 'system'}
          onValue={(value) => {
            const theme = choices.find(([mode]) => mode === value)?.[0]
            if (theme) save.mutate({ theme })
          }}
        />
        <Select
          label="This browser"
          options={[['inherit', 'Use default'], ...choices]}
          value={own ?? 'inherit'}
          onValue={(value) => {
            const theme = choices.find(([mode]) => mode === value)?.[0] ?? 'inherit'
            save.mutate({ theme, browser })
          }}
        />
        <Muted>Browser ID · {browser}</Muted>
        <ErrorNote error={save.error ?? query.error} />
      </Stack>
    </Section>
  )
}
