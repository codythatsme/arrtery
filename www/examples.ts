import { readFileSync } from 'node:fs'
const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL('../contract/' + name + '.json', import.meta.url), 'utf8'))
const quality = fixture('quality')
const hourly = (resolution: string) =>
  quality.choices.find(
    (x: { resolution: string; size: string }) => x.resolution === resolution && x.size === quality.films.size,
  ).gb_per_hour
const estimate = {
  kind: 'estimate',
  library: 'films',
  before_gb_per_hour: hourly(quality.films.resolution),
  after_gb_per_hour: hourly('4k'),
}
export const examples = [
  {
    label: 'Requests',
    ask: 'What fits in 10 GB?',
    command: 'arrtery requests list --json',
    data: fixture('requests'),
    rows: [
      ['Moth Season · Sam', '~6.2 GB', true],
      ['The Night Gardeners S1 · Noor', '~19 GB'],
    ],
  },
  {
    label: 'Upgrades',
    ask: 'Can I upgrade Nine Quiet Miles?',
    command: 'arrtery suggestions list --json',
    data: fixture('suggestions'),
    rows: [
      ['Current', '720p · 2.1 GB'],
      ['Awaiting approval', '1080p · 4.7 GB', true],
    ],
  },
  {
    label: 'Playback',
    ask: 'Why is Noor’s film transcoding?',
    command: 'arrtery watching now --json',
    data: fixture('now'),
    rows: [
      ['Safari on tablet', 'Unsupported video format'],
      ['Audio', 'Direct'],
    ],
  },
  {
    label: 'Subtitles',
    ask: 'How long for English and Dutch subtitles?',
    command: 'arrtery settings languages outlook --subtitle en --subtitle nl --json',
    data: fixture('outlook'),
    rows: [
      ['1,240 videos', '2,310 missing tracks'],
      ['20 downloads/day', '~5 months', true],
    ],
  },
  {
    label: 'Settings',
    ask: 'Preview 4K for films',
    command: 'arrtery settings quality set --films-resolution 4k --preview --json',
    data: {
      changes: [{ path: 'films.resolution', before: quality.films.resolution, after: '4k' }],
      effects: [estimate],
      deferred: [],
      review: null,
    },
    rows: [
      ['Resolution', '1080p → 4K'],
      ['Estimated size', estimate.before_gb_per_hour + ' → ' + estimate.after_gb_per_hour + ' GB/hour', true],
    ],
  },
]
