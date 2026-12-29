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
import { Changed, Now, Wrong } from './schema'

export function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 15000, retry: false }, mutations: { retry: false, gcTime: 0 } },
  })
}
type Values = NonNullable<Parameters<typeof url>[1]>
export class ApiFailure extends Error {
  code: string
  constructor(message: string, code = 'network') {
    super(message)
    this.code = code
  }
}
async function request(
  schema: z.ZodType,
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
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
          : { 'X-Arrtery': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiFailure('Cannot reach arrtery. Check your connection and try again.')
  }
  const value: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const problem = Wrong.safeParse(value)
    if (problem.success) {
      const { code, said } = problem.data.error
      if (code === 'signed_out') window.dispatchEvent(new Event('signed-out'))
      throw new ApiFailure(said, code)
    }
    throw new ApiFailure('The server could not complete the request. Try again.', 'http')
  }
  const result = z.safeParse(schema, value)
  if (!result.success)
    throw new ApiFailure('Unexpected response. Reload the app and check the server version.', 'shape')
  return result.data
}
function get<K extends Read>(key: K, params?: Values, signal?: AbortSignal) {
  return request(reads[key], url(key, params), 'GET', undefined, signal) as Promise<ResponseOf<K>>
}
export function send<K extends Write>(key: K, body: Body<K>, ...[params]: ArgumentsFor<K>) {
  return write(key, body, params)
}
function write<K extends Write>(key: K, body: Body<K>, params?: Values) {
  const [method, path] = key.split(' ')
  const spec = writes[key]
  return request(spec.result, url(path!, params), method, spec.body.parse(body)) as Promise<Result<K>>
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
export function usePages<K extends 'titles' | 'news' | 'plays' | 'blocklist'>(key: K, params?: Params<K>) {
  return useInfiniteQuery({
    queryKey: [key, params, 'pages'],
    queryFn: ({ signal, pageParam }) => get(key, { ...params, after: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next,
  })
}
export function useAction<T, V = void>(
  work: (value: V) => Promise<T>,
  success?: (result: T) => void,
  refresh = true,
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: work,
    onSuccess: (result) => {
      success?.(result)
      if (refresh) void client.invalidateQueries()
    },
  })
}
export function useWrite<K extends Write>(
  key: K,
  ...args: [...ArgumentsFor<K>, success?: (result: Result<K>) => void, refresh?: boolean]
): UseMutationResult<Result<K>, Error, Body<K>>
export function useWrite<K extends Write>(
  key: K,
  params?: Values,
  success?: (result: Result<K>) => void,
  refresh = true,
) {
  return useAction((body: Body<K>) => write(key, body, params), success, refresh)
}
export function useDebounced(value: string) {
  const [current, set] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => set(value), 230)
    return () => clearTimeout(timer)
  }, [value])
  return value.trim() ? current.trim() : ''
}
export function useEvents(signedIn: boolean) {
  const client = useQueryClient()
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const end = () => {
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'state' })
      void client.invalidateQueries({ queryKey: ['state'] })
    }
    window.addEventListener('signed-out', end)
    if (!signedIn) return () => window.removeEventListener('signed-out', end)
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
