import { day } from '../format'
import { useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Clapperboard,
  LoaderCircle,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Brand,
  Button,
  Chart,
  ChoiceBox,
  Confirm,
  Data,
  Disclosure,
  Empty,
  ErrorNote,
  Field,
  Form,
  Grid,
  Grow,
  IconButton,
  Link,
  List,
  Loading,
  Meter,
  Metric,
  Modal,
  More,
  Muted,
  Notice,
  Page,
  Panel,
  Poster,
  Row,
  Section,
  Select,
  Stack,
  Startup,
  TabSet,
  Text,
  Toggle,
} from '.'
import * as icons from './icons'
import { CoverTitle, Credit, External, Shelf, ThemeButton } from './layout'
import { NavIcon, type NavSymbol } from './navigation'
import { Print, type Illustration } from './illustrations'
import { EpisodeInspector, SeasonList, SeasonPanel } from './seasons'
import { VideoInspector } from './video'
import { Introduction } from './intro'
import { SetupSteps, SetupCard, SetupList, SetupRow, SetupModes, SetupFacts } from './setup'
import './catalogue.css'

const colors = [
  'canvas',
  'rail',
  'surface',
  'soft',
  'inset',
  'line',
  'secondary',
  'ink',
  'accent',
  'action',
  'on-action',
  'destructive',
  'good',
  'info',
  'caution',
  'bad',
  'signal',
  'print-ink',
  'print-paper',
  'print-red',
  'print-edge',
]
const sizes = ['xxl', 'xl', 'lg', 'md', 'base', 'sm', 'xs']
const corners = ['radius-sm', 'radius', 'radius-lg', 'round']

function Foundations() {
  return (
    <>
      <div className="samples palette">
        {colors.map((name) => (
          <div key={name}>
            <div style={{ background: 'var(--' + name + ')' }} />
            <code>{name}</code>
          </div>
        ))}
      </div>
      <Grid>
        <Stack gap="sm">
          <h3>Type · Inter</h3>
          {sizes.map((size, i) => (
            <div key={size} className="type-sample">
              <code>{size}</code>
              <span
                style={{
                  fontSize: 'var(--' + size + ')',
                  fontWeight: i < 3 ? 'var(--weight-heading)' : 'var(--weight-normal)',
                }}
              >
                A night at the cinema
              </span>
            </div>
          ))}
        </Stack>
        <Stack gap="lg">
          <Stack gap="sm">
            <h3>Spacing</h3>
            <Row spread>
              {Array.from({ length: 9 }, (_, i) => 's' + (i + 1)).map((name) => (
                <div key={name} className="space-sample">
                  <div style={{ height: 'var(--' + name + ')' }} />
                  <code>{name}</code>
                </div>
              ))}
            </Row>
          </Stack>
          <Stack gap="sm">
            <h3>Corners and shadows</h3>
            <div className="samples shapes">
              {corners.map((name) => (
                <div key={name}>
                  <div style={{ borderRadius: 'var(--' + name + ')' }} />
                  <code>{name}</code>
                </div>
              ))}
              {['shadow', 'float'].map((name) => (
                <div key={name}>
                  <div style={{ boxShadow: 'var(--' + name + ')' }} />
                  <code>{name}</code>
                </div>
              ))}
            </div>
          </Stack>
        </Stack>
      </Grid>
    </>
  )
}

const symbols = [
  'overview',
  'library',
  'watching',
  'activity',
  'requests',
  'questions',
  'recognition',
  'health',
  'settings',
] as const satisfies readonly NavSymbol[]
const utility = {
  ...icons,
  ArrowLeft,
  Check,
  ChevronDown,
  CircleAlert,
  Clapperboard,
  LoaderCircle,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  X,
}

function Marks() {
  return (
    <>
      <div className="samples symbols">
        {symbols.map((name) => (
          <div key={name}>
            <NavIcon name={name} />
            <Muted>{name === 'watching' ? 'Watch history' : name[0]?.toUpperCase() + name.slice(1)}</Muted>
          </div>
        ))}
      </div>
      <div className="samples utility">
        {Object.entries(utility).map(([name, Icon]) => (
          <div key={name}>
            <Icon aria-hidden />
            <code>{name}</code>
          </div>
        ))}
      </div>
    </>
  )
}

const variants = ['primary', 'outline', 'soft', 'ghost', 'link', 'danger'] as const
function Actions() {
  const [picked, pick] = useState('Choose a button to try it.')
  const [playing, play] = useState(false)
  return (
    <>
      <div className="samples buttons">
        {variants.map((variant) => (
          <Stack key={variant} gap="sm">
            <code>{variant}</code>
            <Button variant={variant} onClick={() => pick('Selected the ' + variant + ' button.')}>
              Standard
            </Button>
            <Button
              size="sm"
              variant={variant}
              onClick={() => pick('Selected the small ' + variant + ' button.')}
            >
              <Plus />
              Small
            </Button>
            <Button variant={variant} busy>
              Saving
            </Button>
            <Button variant={variant} disabled>
              Disabled
            </Button>
          </Stack>
        ))}
      </div>
      <Row>
        <IconButton
          label={playing ? 'Pause preview' : 'Play preview'}
          icon={playing ? icons.Pause : icons.Play}
          onClick={() => {
            play(!playing)
            pick(playing ? 'Preview paused.' : 'Preview playing.')
          }}
        />
        <Button asChild variant="link">
          <Link to="/library">
            View library <icons.ChevronRight />
          </Link>
        </Button>
        <External href="/licences.txt">Open licences</External>
        <span role="status">
          <Muted>{picked}</Muted>
        </span>
      </Row>
    </>
  )
}

const genres = [
  ['all', 'All titles'],
  ['film', 'Films'],
  ['tv', 'TV shows'],
] as const
function Controls() {
  const [kind, choose] = useState<(typeof genres)[number][0]>('film')
  const [auto, setAuto] = useState(true)
  const [subs, setSubs] = useState(false)
  const [added, setAdded] = useState(true)
  const [played, setPlayed] = useState(false)
  const [saved, save] = useState(false)
  return (
    <>
      <Grid>
        <Panel>
          <Form action="Save example" saved={saved} submit={() => save(true)}>
            <Field
              label="Collection name"
              required
              defaultValue="Midnight screenings"
              hint="Use a name you’ll recognise."
              onValue={() => save(false)}
            />
            <Grid>
              <Field type="number" label="Limit" placeholder="No limit" min={1} onValue={() => save(false)} />
              <Select
                label="Media type"
                options={genres}
                value={kind}
                onValue={(v) => {
                  choose(v)
                  save(false)
                }}
              />
            </Grid>
          </Form>
        </Panel>
        <Panel>
          <Stack gap="lg">
            <Grid>
              <Stack>
                <Toggle label="Autoplay" checked={auto} onChange={setAuto} />
                <Toggle label="Subtitles" checked={subs} onChange={setSubs} />
                <Toggle label="Unavailable" checked={false} disabled onChange={() => {}} />
              </Stack>
              <Stack>
                <ChoiceBox label="Recently added" checked={added} onChange={setAdded} />
                <ChoiceBox label="Watched" checked={played} onChange={setPlayed} />
                <ChoiceBox label="Unavailable" checked={false} disabled onChange={() => {}} />
              </Stack>
            </Grid>
            <Field label="Read-only field" value="Main library" readOnly />
            <Field
              label="Server address"
              defaultValue="media.example"
              invalid="Include the protocol and port."
            />
            <Row>
              <Select
                compact
                label="Quick filter"
                value={kind}
                options={genres}
                onValue={(v) => {
                  choose(v)
                  save(false)
                }}
              />
              <Select
                compact
                label="Unavailable filter"
                value="all"
                options={genres}
                disabled
                onValue={() => {}}
              />
            </Row>
          </Stack>
        </Panel>
      </Grid>
    </>
  )
}

function Feedback() {
  const [retry, restore] = useState(false)
  return (
    <>
      <Row>
        <Badge>Paused</Badge>
        <Badge tone="brand">New</Badge>
        <Badge tone="blue">Scheduled</Badge>
        <Badge tone="success">
          <icons.Play />
          Playing
        </Badge>
        <Badge tone="warning">Needs review</Badge>
        <Badge tone="danger">Failed</Badge>
      </Row>
      <Grid>
        <Stack gap="sm">
          <Notice tone="muted">No changes since the last scan.</Notice>
          <Notice tone="brand">A new version is available.</Notice>
          <Notice tone="blue">Scanning the film library.</Notice>
          <Notice tone="success">Collection saved.</Notice>
          <Notice>Space is low. Free up space to resume downloads.</Notice>
          <ErrorNote error={new Error('Scan failed. Check the folder and try again.')} />
        </Stack>
        <Stack>
          <Empty title="No films yet">
            <Muted>Add a title to start this collection.</Muted>
          </Empty>
          <Data
            query={{
              data: retry ? 'Reconnected' : undefined,
              error: retry ? null : new Error('Couldn’t load the collection.'),
              refetch: () => restore(true),
            }}
          >
            {(message) => <Notice tone="success">{message}</Notice>}
          </Data>
          <Loading />
        </Stack>
      </Grid>
    </>
  )
}

function Layers() {
  const [name, setName] = useState('Night shift')
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(name)
  const [count, setCount] = useState(3)
  return (
    <>
      <Grid>
        <Panel>
          <TabSet
            items={[
              [
                'Collection',
                <Stack>
                  <Row>
                    <Avatar name="Rowan" />
                    <Grow>
                      <Text strong>{name}</Text>
                    </Grow>
                    <Badge>{count} titles</Badge>
                  </Row>
                  <Disclosure title="Collection details" open>
                    <Muted>Created by Rowan · Private</Muted>
                  </Disclosure>
                  <Disclosure title="Playback settings" icon={icons.Play} value="Release order">
                    <Text>Play titles in release order.</Text>
                  </Disclosure>
                </Stack>,
              ],
              [
                'Members',
                <Row>
                  <Avatar name="Rowan" />
                  <Text>Rowan</Text>
                  <Badge>Owner</Badge>
                </Row>,
              ],
              ['History', <Muted>No recent changes.</Muted>],
            ]}
          />
        </Panel>
        <Panel>
          <Stack>
            <h3>Dialog, drawer and confirmation</h3>
            <Muted>Open the editor and resize the window. On phones it slides up from the bottom.</Muted>
            <Row>
              <Modal
                title="Edit collection"
                trigger={<Button>Edit collection</Button>}
                open={open}
                onOpenChange={(next) => {
                  if (next) setDraft(name)
                  setOpen(next)
                }}
              >
                <Form
                  submit={() => {
                    setName(draft.trim())
                    setOpen(false)
                  }}
                  disabled={!draft.trim()}
                >
                  <Field label="Collection name" value={draft} onValue={setDraft} />
                </Form>
              </Modal>
              <Modal drawer title="Collection details" trigger={<Button>Open drawer</Button>}>
                <Stack>
                  <Row>
                    <Avatar name="Rowan" />
                    <Text strong>Rowan</Text>
                    <Badge>Owner</Badge>
                  </Row>
                  <Row spread>
                    <Text>{name}</Text>
                    <Badge>{count} titles</Badge>
                  </Row>
                  <Notice tone="blue">Only the owner can see this collection.</Notice>
                </Stack>
              </Modal>
              <Confirm
                label="Clear collection"
                detail="Remove all titles from this example? Your library will stay unchanged."
                disabled={!count}
                run={async () => setCount(0)}
              />
            </Row>
          </Stack>
        </Panel>
      </Grid>
    </>
  )
}

const subjects = ['reel', 'television', 'drives', 'stopwatch'] as const satisfies readonly Illustration[]
const days = [26, 85, 43, 8, 80, 98, 12, 64, 24, 47, 75, 45, 106, 60].map((minutes, i) => ({
  day: '2026-12-' + String(i + 1).padStart(2, '0'),
  minutes,
  plays: Math.ceil(minutes / 40),
}))
function Media() {
  const [more, expand] = useState(false)
  return (
    <>
      <Grid>
        <div className="sample-shelf">
          <Shelf title="Posters">
            {subjects.map((subject, i) => (
              <Stack key={subject} gap="sm">
                <Poster
                  item={{ title: subject, poster: null }}
                  fallback={
                    <span className={'plate plate-' + subject}>
                      <span>Fig. 0{i + 1}</span>
                      <Print subject={subject} />
                      <span>{subject}</span>
                    </span>
                  }
                />
                <CoverTitle>{['Film reel', 'Television', 'Disk array', 'Stopwatch'][i]}</CoverTitle>
              </Stack>
            ))}
          </Shelf>
        </div>
        <Stack>
          <Row spread>
            {(['sm', 'md', 'lg'] as const).map((size) => (
              <Row key={size}>
                <Poster size={size} item={{ title: 'Missing artwork', poster: null }} />
                <code>{size}</code>
              </Row>
            ))}
          </Row>
          <List>
            {['Rowan', 'Sam', 'Noor'].slice(0, more ? 3 : 2).map((name, i) => (
              <Row key={name} nowrap>
                <Avatar name={name} />
                <Grow>
                  <Stack gap="sm">
                    <Row spread>
                      <Text strong>{name}</Text>
                      <Muted>{(i + 1) * 24}% watched</Muted>
                    </Row>
                    <Meter label={name} value={(i + 1) * 24} max={100} />
                  </Stack>
                </Grow>
              </Row>
            ))}
          </List>
          <More
            query={{
              hasNextPage: !more,
              isFetching: false,
              isFetchingNextPage: false,
              fetchNextPage: () => expand(true),
            }}
          />
        </Stack>
      </Grid>
      <Panel>
        <Stack gap="sm">
          <Row spread>
            <Text strong>Daily watch time</Text>
            <Muted>Focus a bar to see its details.</Muted>
          </Row>
          <Chart days={days} />
          <Row spread>
            <Muted>{day(days[0]?.day)}</Muted>
            <Muted>{day(days.at(-1)?.day)}</Muted>
          </Row>
        </Stack>
      </Panel>
    </>
  )
}

function Inspector() {
  const [monitor, setMonitor] = useState(true)
  const episodes = ['First light', 'High tide', 'The crossing']
  return (
    <SeasonList>
      <SeasonPanel
        name="Season 1"
        initiallyOpen
        availability={episodes.map(() => true)}
        total={episodes.length}
        listed={episodes.length}
        monitored={monitor ? episodes.length : 0}
        onMonitor={async (enabled) => setMonitor(enabled)}
        review={null}
      >
        <EpisodeInspector
          episodes={episodes.map((title, i) => ({
            id: i + 1,
            number: i + 1,
            title,
            date: day(['2026-06-01', '2026-06-08', '2026-06-15'][i]),
            runtime: '48 min',
            icon: CircleCheck,
            status: 'Available',
            tone: 'success',
            content: (
              <VideoInspector
                inline
                file={{
                  path: '/media/shows/Brinewheel Signal/Season 01/' + title + '.mkv',
                  size: '2.4 GB',
                  quality: '1080p',
                  audio: ['English', 'French', 'German'],
                  subtitles: ['English', 'Dutch'],
                }}
                watchedBy={i ? [] : ['Lou', 'Sam']}
                releases={<Empty title="No other releases found" />}
                subtitles={<Text>English and Dutch subtitles are included in the video.</Text>}
              />
            ),
          }))}
        />
      </SeasonPanel>
    </SeasonList>
  )
}

function Identity() {
  const [playing, setPlaying] = useState(false)
  return (
    <Grid>
      <Panel>
        <Stack gap="lg">
          <Brand />
          <Section title="First launch">
            <Row>
              <Button size="sm" onClick={() => setPlaying(true)}>
                Play Silver Pulse
              </Button>
            </Row>
            {playing && <Introduction onFinish={() => setPlaying(false)} />}
          </Section>
          <Credit provider="tmdb" href="/licences.txt">
            <Text small>Provider credit · Open licences</Text>
          </Credit>
          <Row>
            <IconButton
              icon={icons.ArrowUp}
              label="Back to top"
              onClick={() => document.querySelector<HTMLSelectElement>('.section-picker select')?.focus()}
            />
            <Muted>Back to top</Muted>
          </Row>
        </Stack>
      </Panel>
      <Panel flush>
        <Startup />
      </Panel>
    </Grid>
  )
}

function SetupExamples() {
  const [step, go] = useState<'folders' | 'review'>('folders')
  const [mode, choose] = useState<'manual' | 'import'>('manual')
  const [kind, select] = useState<'films' | 'tv'>('films')
  const manual = mode === 'manual'
  const answer = kind === 'films' ? 'Films' : 'TV shows'
  const provider = kind === 'films' ? 'Radarr' : 'Sonarr'
  const folder = '/media/' + kind
  return (
    <div className="setup-example">
      {step === 'folders' ? (
        <SetupCard
          title="Library folders"
          description="Choose a library to try the setup controls."
          next={() => go('review')}
        >
          <SetupModes
            label="Library source"
            choices={[
              ['manual', 'Choose folders'],
              ['import', 'Import'],
            ]}
            value={mode}
            change={choose}
          />
          <SetupList>
            {(['films', 'tv'] as const).map((id) => {
              const title = id === 'films' ? 'Films' : 'TV shows'
              return (
                <SetupRow
                  key={id}
                  label={manual ? title : id === 'films' ? 'Radarr' : 'Sonarr'}
                  detail={manual ? '/media/' + id : title}
                  art={manual ? id : undefined}
                  selected={id === kind}
                  onClick={() => select(id)}
                />
              )
            })}
          </SetupList>
        </SetupCard>
      ) : (
        <SetupCard
          title="Review setup"
          description="This example leaves your library unchanged."
          back={() => go('folders')}
        >
          <SetupFacts
            items={[['Library', answer], ['Folder', folder], !manual && ['Import from', provider]]}
          />
        </SetupCard>
      )}
      <SetupSteps
        active={step}
        visit={go}
        steps={[
          { id: 'folders', label: 'Folders', reached: true, completed: step === 'review', summary: answer },
          { id: 'review', label: 'Review', reached: true },
        ]}
      />
    </div>
  )
}

const chapters = [
  { number: '01', title: 'Foundations', Examples: Foundations },
  { number: '02', title: 'Navigation and icons', Examples: Marks },
  { number: '03', title: 'Buttons and links', Examples: Actions },
  { number: '04', title: 'Fields and forms', Examples: Controls },
  { number: '05', title: 'Status and feedback', Examples: Feedback },
  { number: '06', title: 'Tabs, disclosure and overlays', Examples: Layers },
  { number: '07', title: 'Posters, lists and playback', Examples: Media },
  { number: '08', title: 'Brand and startup', Examples: Identity },
  { number: '09', title: 'Episode inspector', Examples: Inspector },
  { number: '10', title: 'Setup steps', Examples: SetupExamples },
]
const sections = chapters.map(({ number, title }) => [number, number + ' · ' + title] as const)

function jumpTo(number: string) {
  const heading = document.getElementById('chapter-' + number)
  heading?.focus({ preventScroll: true })
  heading?.scrollIntoView()
}

export function DesignSystem() {
  return (
    <main className="catalogue">
      <Page
        title="Design system"
        subtitle="Examples reset on reload. Your theme is saved."
        actions={
          <Row>
            <div className="section-picker">
              <Select
                compact
                label="Jump to section"
                value=""
                options={[['', 'Jump to…'], ...sections]}
                onValue={jumpTo}
              />
            </div>
            <ThemeButton />
            <Button variant="outline" asChild>
              <Link to="/">
                <ArrowLeft />
                Back to app
              </Link>
            </Button>
          </Row>
        }
      >
        <Grid kind="summary">
          <Metric label="Films" value="221" detail="2.31 TB" subject="reel" />
          <Metric label="TV shows" value="97" detail="1,284 episodes" subject="television" />
          <Metric label="Free space" value="2.14 TB" detail="5.43 TB used" subject="drives" />
          <Metric label="Watch time" value="26h 19m" detail="Last 14 days" subject="stopwatch" />
        </Grid>
        {chapters.map(({ number, title, Examples }) => (
          <Section
            key={number}
            title={
              <>
                <span className="chapter-number">{number}</span>
                <span id={'chapter-' + number} tabIndex={-1}>
                  {title}
                </span>
              </>
            }
          >
            <Examples />
          </Section>
        ))}
      </Page>
    </main>
  )
}
