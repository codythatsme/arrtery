import type { ReactNode } from 'react'
import { Link, Badge, Muted, Poster, Stack, Text } from '../design'
import { CoverTitle } from '../design/layout'
import { Facts } from '../design/inspector'
import { languageName } from './choices'
import type { Status, TitleRef, Play, Playback } from '../api/schema'

export const bytes = (n: number | null) => {
  if (n == null) return 'Unknown size'
  const i = Math.min(4, Math.max(0, Math.floor(Math.log10(Math.max(n, 1)) / 3)))
  return +(n / 1000 ** i).toFixed(i === 4 ? 2 : 1) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i]
}
export const date = (t: number | null) =>
  t ? new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never'
export const kindName = (k: 'film' | 'show') => (k === 'film' ? 'Film' : 'TV show')
export const statuses: Record<Status, string> = {
  here: 'Available',
  not_out: 'Upcoming',
  wanted: 'Wanted',
  fetching: 'Downloading',
  filing: 'Importing',
  ordered: 'Queued',
  suspect: 'File unavailable',
  unwanted: 'Unmonitored',
}
export function StatusTag({ status }: { status: Status }) {
  return (
    <Badge
      tone={
        status === 'here'
          ? 'success'
          : status === 'suspect'
            ? 'warning'
            : status === 'fetching' || status === 'filing' || status === 'ordered'
              ? 'blue'
              : 'muted'
      }
    >
      {statuses[status]}
    </Badge>
  )
}
export function PlaybackFacts({ play: p }: { play: Play | Playback }) {
  const methods = { direct: 'Direct', remuxed: 'Remuxed', converted: 'Converted' }
  return (
    <Facts
      items={[
        'began' in p && !!p.title.id && ['Title', <TitleLink item={p.title} />],
        !('began' in p) && !!p.unit_title && ['Episode', p.unit_title],
        !!p.player && ['Player', p.player],
        ['Network', [p.away ? 'Remote' : 'Local', p.address].filter(Boolean).join(' · ')],
        !!p.video && ['Video', methods[p.video]],
        !!p.sound && ['Audio', methods[p.sound]],
        !!p.why && ['Reason', p.why],
        p.kbps > 0 && ['Bitrate', p.kbps.toLocaleString() + ' kbps'],
        !!p.captions && ['Subtitles', languageName(p.captions)],
      ]}
    />
  )
}
export function TitleLink({ item, children }: { item: TitleRef; children?: ReactNode }) {
  return (
    <TitleRow item={item}>
      <Text strong>{children ?? item.title}</Text>
    </TitleRow>
  )
}
export function TitleRow({ item, children }: { item: TitleRef; children: ReactNode }) {
  return item.id ? (
    <Link to="/title/$id" params={{ id: String(item.id) }}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  )
}
export function Cover({ item, extra }: { item: TitleRef; extra?: ReactNode }) {
  return (
    <Link to="/title/$id" params={{ id: String(item.id) }} title={item.title}>
      <Stack gap="sm">
        <Poster item={item} />
        <Stack gap="xs">
          <CoverTitle>{item.title}</CoverTitle>
          <Muted>
            {kindName(item.kind)}
            {item.year && ' · ' + item.year}
          </Muted>
        </Stack>
        {extra}
      </Stack>
    </Link>
  )
}
