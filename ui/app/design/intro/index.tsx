import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, Maximize, Minimize, Volume2, VolumeX } from 'lucide-react'
import { mount, type Playback } from './player'
import './intro.css'

const cuts = {
  exposure: { title: 'Silver Pulse', load: () => import('./exposure') },
  pulse: { title: 'First Pulse', load: () => import('./pulse') },
  silver: { title: 'Silver Bath', load: () => import('./cinema').then((m) => m.silver) },
  paper: { title: 'Paper Cinema', load: () => import('./cinema').then((m) => m.paper) },
  window: { title: 'The Last Window', load: () => import('./cinema').then((m) => m.home) },
  reel: { title: 'Red Shift', load: () => import('./cinema').then((m) => m.reel) },
}
export type Edition = keyof typeof cuts
export const editions = Object.keys(cuts) as Edition[]
export const title = (edition: Edition) => cuts[edition].title
const memory = 'arrtery.intro'

export function FirstLaunch() {
  const [show, setShow] = useState(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    try {
      return !localStorage.getItem(memory)
    } catch {
      return true
    }
  })
  function finish() {
    setShow(false)
    try {
      localStorage.setItem(memory, 'seen')
    } catch {
      // Private browsing can block storage. Creating the owner ends first launch too.
    }
  }
  return show ? <Introduction edition="exposure" onFinish={finish} /> : null
}

export function Introduction({ edition, onFinish }: { edition: Edition; onFinish: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLCanvasElement>(null)
  const player = useRef<Playback | null>(null)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'running'>('loading')
  const [muted, setMuted] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement)
  const [canExpand, setCanExpand] = useState(!!document.fullscreenEnabled)
  const finish = useRef(onFinish)
  finish.current = onFinish

  useLayoutEffect(() => {
    const el = dialog.current!
    const abort = new AbortController()
    const surface = stage.current!
    el.showModal()
    document.addEventListener('fullscreenchange', () => setFullscreen(!!document.fullscreenElement), {
      signal: abort.signal,
    })
    mount(
      surface,
      screen.current!,
      cuts[edition].load,
      {
        finish: () => finish.current(),
        silent: () => setUnavailable(true),
        ready: (controls) => {
          player.current = controls
          setPhase('ready')
        },
      },
      abort.signal,
    )
    return () => {
      abort.abort()
      player.current = null
      if (document.fullscreenElement === surface) void document.exitFullscreen().catch(() => {})
      el.close()
    }
  }, [edition])

  function toggleMute() {
    setMuted(!muted)
    player.current?.mute(!muted)
  }
  function expand() {
    const action = document.fullscreenElement ? document.exitFullscreen() : stage.current!.requestFullscreen()
    void action.catch(() => setCanExpand(false))
  }
  const soundLabel = unavailable ? 'Sound unavailable' : muted ? 'Turn sound on' : 'Mute sound'
  const expandLabel = fullscreen ? 'Exit full screen' : 'Enter full screen'
  return (
    <dialog
      ref={dialog}
      className="introduction"
      data-edition={edition}
      data-phase={phase}
      aria-label="Welcome to arrtery"
      aria-describedby="intro-summary"
      onKeyDown={(event) => {
        if (event.key === 'Tab') event.currentTarget.toggleAttribute('data-navigated', true)
      }}
      onCancel={(event) => {
        event.preventDefault()
        onFinish()
      }}
    >
      <p className="sr-only" id="intro-summary">
        Ask for a film or show and arrtery finds it, downloads it and gets it ready for your media server.
      </p>
      <div ref={stage} className="intro-stage">
        <canvas aria-hidden ref={screen} />
        {phase !== 'running' && (
          <button
            type="button"
            className="intro-trigger"
            aria-disabled={phase === 'loading'}
            onClick={() => {
              if (player.current) {
                player.current.start(muted)
                setPhase('running')
              }
            }}
          >
            <span>{phase === 'ready' ? 'Press play' : 'Loading…'}</span>
          </button>
        )}
        {edition !== 'exposure' && (
          <span aria-hidden className="intro-name">
            arrtery
          </span>
        )}
        <div className="intro-options">
          <button
            type="button"
            title={soundLabel}
            aria-label={soundLabel}
            disabled={unavailable}
            onClick={toggleMute}
          >
            {muted || unavailable ? <VolumeX /> : <Volume2 />}
          </button>
          {canExpand && (
            <button type="button" title={expandLabel} aria-label={expandLabel} onClick={expand}>
              {fullscreen ? <Minimize /> : <Maximize />}
            </button>
          )}
        </div>
        <button type="button" className="intro-skip" onClick={onFinish}>
          Skip <ArrowRight />
        </button>
      </div>
    </dialog>
  )
}
