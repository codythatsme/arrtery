import { useEffect, useState } from 'react'
import {
  type UseQueryResult,
  type UseMutationResult,
  QueryClient,
  useQuery,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { z } from 'zod'
import {
  reads,
  writes,
  url,
  type Body,
  type Read,
  type Params,
  type ArgumentsFor,
  type Write,
  type Result,
  type ResponseOf,
} from './contract'
import { Changed, Now, Wrong, Impact } from './schema'
import { forms, reviewable } from './operations'
import { consent, promptFor, publicInput, type Prompt } from './review'

// Revisions belong to the values that were shown. Query refreshes must never
// silently rebase a draft on a different answer.
const revisions = new WeakMap<object, string>()
function revision(value: unknown) {
  return typeof value === 'object' && value !== null ? revisions.get(value) : undefined
}

export function makeClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 15000, retry: false, structuralSharing: false },
      mutations: { retry: false, gcTime: 0 },
    },
  })
  // Only small form values live for the signed-in session. Results still expire normally.
  client.setQueryDefaults(['visit'], { gcTime: Infinity })
  return client
}
type Values = NonNullable<Parameters<typeof url>[1]>
export class ApiFailure extends Error {
  code: string
  field?: string
  constructor(message: string, code = 'network', field?: string | null) {
    super(message)
    this.code = code
    this.field = field ?? undefined
  }
}
async function request(
  schema: z.ZodType,
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
  headers: Record<string, string> = {},
): Promise<unknown> {
  const timeout = AbortSignal.timeout(30000)
  let response
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      headers:
        method === 'GET'
          ? {}
          : {
              'X-Arrtery': '1',
              ...headers,
              ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            },
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiFailure('Cannot reach arrtery. Check your connection and try again.')
  }
  const value: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const problem = Wrong.safeParse(value)
    if (problem.success) {
      const { code, said, details } = problem.data.error
      if (code === 'partial' && details) {
        const removed = [...details.videos.map((id) => 'video ' + id), ...details.subtitles]
        const names = removed.slice(0, 5).join(', ')
        const rest = removed.length > 5 ? ' and ' + (removed.length - 5) + ' more' : ''
        const bin = new URLSearchParams(path.split('?')[1]).get('files') === 'bin'
        const action = bin ? 'Moved to the bin' : 'Permanently deleted'
        throw new ApiFailure(names ? said + ' ' + action + ' · ' + names + rest + '.' : said, code)
      }
      if (code === 'signed_out') window.dispatchEvent(new Event('signed-out'))
      throw new ApiFailure(said, code, problem.data.error.field)
    }
    throw new ApiFailure('The server could not complete the request. Try again.', 'http')
  }
  const result = z.safeParse(schema, value)
  if (!result.success)
    throw new ApiFailure('Unexpected response. Reload the app and check the server version.', 'shape')
  const stamp = response.headers.get('X-Arrtery-Revision')
  if (stamp && result.data && typeof result.data === 'object') {
    revisions.set(result.data, stamp)
    for (const key of ['connections', 'tags'] as const) {
      const rows = (result.data as Record<string, unknown>)[key]
      if (Array.isArray(rows)) for (const row of rows) revisions.set(row, stamp)
    }
  }
  return result.data
}
function get<K extends Read>(key: K, params?: Values, signal?: AbortSignal) {
  return request(reads[key], url(key, params), 'GET', undefined, signal) as Promise<ResponseOf<K>>
}
export function send<K extends Write>(key: K, body: Body<K>, ...[params]: ArgumentsFor<K>) {
  return write(key, body, params)
}
// A presenter places a server-required review inside an open dialog. A named
// prompt also requests confirmation when the server has no additional effects.
type ReviewTarget = Prompt | NonNullable<Prompt['present']>

export function sendWith<K extends Write>(
  prompt: ReviewTarget | undefined,
  key: K,
  body: Body<K>,
  ...[params]: ArgumentsFor<K>
) {
  return write(key, body, params, prompt)
}

function formFor(key: Write): Read | undefined {
  return key in forms ? forms[key as keyof typeof forms] : undefined
}
function formParams(form: Read, params?: Values): Values {
  return form.includes(':id') ? { id: params?.id } : {}
}
async function write<K extends Write>(
  key: K,
  body: Body<K>,
  params?: Values,
  prompt?: ReviewTarget,
  stamp?: string,
) {
  const [method, path] = key.split(' ')
  const spec = writes[key]
  const value = spec.body.parse(body)
  const headers: Record<string, string> = {}
  const form = formFor(key)
  if (form) {
    const expected = stamp ?? revision(await get(form, formParams(form, params)))
    if (!expected) throw new ApiFailure('Reload the app before saving this change.', 'changed')
    headers['X-Arrtery-Revision'] = expected
  }
  if (
    reviewable.some((op) => op === key) &&
    (key !== 'POST setup/import' || (value && 'action' in value && value.action === 'apply'))
  ) {
    const proposal = {
      operation: key,
      target: path!.includes(':id') ? String(params?.id) : '',
      choice: params?.files ?? params?.then ?? '',
      input: publicInput(key, value),
    }
    const report = (await request(Impact, '/api/reviews', 'POST', proposal, undefined, headers)) as Impact
    if (typeof prompt === 'function') {
      if (report.review) await consent(report, { ...promptFor(key), present: prompt })
    } else if (report.review || prompt) await consent(report, prompt ?? promptFor(key))
    if (report.review) headers['X-Arrtery-Review'] = report.review.id
  }
  return request(spec.result, url(path!, params), method, value, undefined, headers) as Promise<Result<K>>
}
export function useRead<K extends Read>(
  key: K,
  ...args: [...ArgumentsFor<K>, enabled?: boolean]
): UseQueryResult<ResponseOf<K>>
export function useRead<K extends Read>(key: K, params?: Values, enabled = true) {
  return useQuery({
    queryKey: [key, params ?? {}],
    queryFn: ({ signal }) => get(key, params, signal),
    enabled,
    // Keep one edition while picking tracks. Read the current choices next time the picker opens.
    ...(key === 'music/tracks' ? { staleTime: 'static' as const, gcTime: 0 } : {}),
    // A search can finish while its first reply is in flight. TanStack shares
    // that request with the change event, so check again until we have an answer.
    refetchInterval: ({ state: { data, status } }) =>
      status === 'success' && data && 'looking' in data && data.looking ? 2000 : false,
  })
}
// Keep live traffic to one page. Older cursors remain fixed while an owner inspects a trace.
export function useLatestActivity(params: Params<'history'>) {
  return useQuery({
    queryKey: ['history', params, 'latest'],
    queryFn: ({ signal }) => get('history', params, signal),
    refetchInterval: params.id ? false : 15000,
    gcTime: 60000,
  })
}
export function usePages<K extends 'titles' | 'news' | 'plays' | 'blocklist'>(
  key: K,
  params?: Params<K>,
  enabled = true,
) {
  return useInfiniteQuery({
    enabled,
    queryKey: [key, params, 'pages'],
    queryFn: ({ signal, pageParam }) =>
      get(key, { ...params, [key === 'titles' ? 'page' : 'after']: pageParam }, signal),
    initialPageParam: null as number | string | null,
    getNextPageParam: (page) => page.next,
  })
}
type Action<T, V> = Omit<UseMutationResult<T, Error, V>, 'mutate' | 'mutateAsync' | 'variables'> & {
  directError: Error | null
  mutate: (value: V, prompt?: ReviewTarget) => void
  mutateAsync: (value: V, prompt?: ReviewTarget) => Promise<T>
}
export function useAction<T, V = void>(
  work: (value: V, prompt?: ReviewTarget) => Promise<T>,
  success?: (result: T) => void,
  refresh = true,
) {
  const client = useQueryClient()
  const action = useMutation({
    mutationFn: ({ value, prompt }: { value: V; prompt?: ReviewTarget }) => work(value, prompt),
    onSuccess: (result) => {
      success?.(result)
      if (refresh) void client.invalidateQueries()
    },
  })
  return {
    ...action,
    // Review controls display their own failures. A sibling form only needs
    // errors from its direct submissions.
    directError: action.variables?.prompt ? null : action.error,
    mutate: (value: V, prompt?: ReviewTarget) => action.mutate({ value, prompt }),
    mutateAsync: (value: V, prompt?: ReviewTarget) => action.mutateAsync({ value, prompt }),
  }
}
export function useWrite<K extends Write>(
  key: K,
  ...args: [...ArgumentsFor<K>, success?: (result: Result<K>) => void, refresh?: boolean]
): Action<Result<K>, Body<K>>
export function useWrite<K extends Write>(
  key: K,
  params?: Values,
  success?: (result: Result<K>) => void,
  refresh = true,
) {
  const client = useQueryClient()
  const form = formFor(key)
  const shown = form ? client.getQueryData([form, formParams(form, params)]) : undefined
  return useAction(
    (body: Body<K>, prompt) => write(key, body, params, prompt, revision(shown)),
    success,
    refresh,
  )
}

// An untouched form displays the latest query. The first edit pins the fields
// and their shared revision together until the user saves or discards them.
type SettingsEdit =
  | 'PUT music/settings'
  | 'PUT naming'
  | 'PUT folders'
  | 'PUT quality'
  | 'PUT languages'
  | 'PUT advanced'
  | 'PUT address'
  | 'PUT backups'
export function useSettingsDraft<K extends SettingsEdit, V extends object>(
  shown: Result<K>,
  key: K,
  fields: V,
  next?: () => void,
) {
  const client = useQueryClient()
  const [draft, set] = useState<{ fields: V; stamp: string | undefined }>()
  const stamp = draft?.stamp ?? revision(shown)
  const value = draft?.fields ?? fields
  const save = useAction(
    (body: Body<K>) => write(key, body, {}, undefined, stamp),
    (result) => {
      client.setQueryData<Result<K>>([forms[key], {}], () => result)
      set((active) => (active === draft ? undefined : active))
      next?.()
    },
  )
  function change(update: Partial<V>) {
    save.reset()
    set((active) => ({ fields: { ...(active?.fields ?? value), ...update }, stamp: active?.stamp ?? stamp }))
  }
  const conflict = save.error instanceof ApiFailure && save.error.code === 'changed'
  const stale = draft && stamp !== revision(shown) && !save.isPending
  function discard() {
    set(undefined)
    save.reset()
    void client.invalidateQueries({ queryKey: [forms[key], {}] })
  }
  return {
    value,
    change,
    dirty: !!draft && JSON.stringify(draft.fields) !== JSON.stringify(fields),
    save: {
      ...save,
      isSuccess: !draft && save.isSuccess && revision(save.data) === revision(shown),
      discard: conflict || stale ? discard : undefined,
    },
  }
}

// A modal editor is mounted for one draft. It must keep the opening revision
// even if the page behind it receives a newer version.
export function useDraft<K extends keyof typeof forms>(
  shown: object,
  key: K,
  params: Params<K>,
  success?: (result: Result<K>) => void,
  refresh = true,
) {
  const [stamp, setStamp] = useState(() => revision(shown))
  return useAction(
    (body: Body<K>, prompt) => write(key, body, params, prompt, stamp),
    (result) => {
      setStamp(revision(result))
      success?.(result)
    },
    refresh,
  )
}
export function useDebounced(value: string) {
  const [current, set] = useState(value)
  useEffect(() => {
    if (!value.trim()) {
      set('')
      return
    }
    const timer = setTimeout(() => set(value), 230)
    return () => clearTimeout(timer)
  }, [value])
  return value.trim() ? current.trim() : ''
}
export function useEvents(signedIn: boolean) {
  const client = useQueryClient()
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const clearSession = () => client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'state' })
    const end = () => {
      clearSession()
      void client.invalidateQueries({ queryKey: ['state'] })
    }
    window.addEventListener('signed-out', end)
    if (!signedIn) {
      // Another tab can end the session through a state change alone.
      clearSession()
      return () => window.removeEventListener('signed-out', end)
    }
    const source = new EventSource('/api/events')
    let dropped = false
    source.onopen = () => {
      setOffline(false)
      if (dropped) void client.invalidateQueries()
      dropped = false
    }
    source.onerror = () => {
      dropped = true
      setOffline(true)
      void client.invalidateQueries({ queryKey: ['state'] })
    }
    function listen<T>(name: string, schema: z.ZodType<T>, run: (data: T) => void) {
      source.addEventListener(name, (event: MessageEvent<string>) => {
        try {
          run(schema.parse(JSON.parse(event.data)))
        } catch {
          void client.invalidateQueries()
        }
      })
    }
    listen('playing', Now, (data) => client.setQueryData(['now', {}], data))
    listen('changed', Changed, ({ what }) => {
      for (const topic of what) {
        const [resource, id] = topic.split(':')
        const keys: Record<string, Read[]> = {
          title: ['titles/:id'],
          titles: ['titles', 'find', 'find/:kind/:key'],
          tags: ['tags', 'titles', 'titles/:id'],
          subtitles: ['units/:id/subtitles'],
          offers: ['units/:id/offers'],
          blocklist: ['blocklist', 'units/:id/offers'],
          plays: ['plays', 'plays/totals', 'people'],
          find: ['find', 'find/:kind/:key'],
          untracked_downloads: ['untracked-downloads'],
        }
        for (const key of keys[resource!] ?? [resource])
          void client.invalidateQueries({ queryKey: id ? [key, { id: Number(id) }] : [key] })
      }
    })
    return () => {
      source.close()
      window.removeEventListener('signed-out', end)
    }
  }, [client, signedIn])
  return signedIn && offline
}
