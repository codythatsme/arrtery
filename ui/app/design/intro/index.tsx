import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import type { Playback } from './player'
import './intro.css'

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
  return show ? <Introduction onFinish={finish} /> : null
}

type Actions = { onFinish: () => void; onUnavailable?: () => void }
export function Introduction({ onFinish }: Actions) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="introduction"
      aria-label="Welcome to arrtery"
      aria-describedby="intro-summary"
      onCancel={(event) => {
        event.preventDefault()
        onFinish()
      }}
    >
      <p className="sr-only" id="intro-summary">
        Ask for a film or show and arrtery finds it, downloads it and gets it ready for your media server.
      </p>
      <IntroStage onFinish={onFinish} />
    </dialog>
  )
}

export function IntroStage({ onFinish, onUnavailable = onFinish }: Actions) {
  const stage = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLCanvasElement>(null)
  const wordmark = useRef<HTMLSpanElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  const player = useRef<Playback | null>(null)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'running' | 'complete' | 'returning' | 'melting'>(
    'loading',
  )
  const fail = useRef(onUnavailable)
  fail.current = onUnavailable

  useLayoutEffect(() => {
    const abort = new AbortController()
    const surface = stage.current!
    void import('./player')
      .then(({ mount }) => {
        if (abort.signal.aborted) return
        mount(
          surface,
          screen.current!,
          wordmark.current!,
          {
            unavailable: () => fail.current(),
            playing: () => setPhase('running'),
            ready(controls) {
              player.current = controls
              setPhase('ready')
            },
            reveal: () => setPhase('complete'),
          },
          abort.signal,
        )
      })
      .catch(() => {
        if (!abort.signal.aborted) fail.current()
      })
    return () => {
      abort.abort()
      player.current = null
    }
  }, [])

  useLayoutEffect(() => {
    if (
      phase === 'complete' &&
      stage.current?.hasAttribute('data-navigated') &&
      !stage.current.contains(document.activeElement)
    )
      start.current?.focus({ preventScroll: true })
  }, [phase])

  function getStarted() {
    if (!player.current || !start.current) return onFinish()
    player.current.melt(start.current, onFinish)
    setPhase('melting')
  }
  return (
    <div
      ref={stage}
      className="intro-stage"
      data-phase={phase}
      onKeyDown={(event) => event.currentTarget.toggleAttribute('data-navigated', true)}
    >
      {phase === 'loading' && (
        <svg
          className="intro-outline"
          viewBox="0 0 64 64"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
        >
          <path
            pathLength="1"
            vectorEffect="non-scaling-stroke"
            d="M30 3C30.95 1.25 33.05 1.25 34 3C41.8 17.25 55.25 25.35 55.25 38.75A23.25 23.25 0 0 1 8.75 38.75C8.75 25.35 22.2 17.25 30 3Z"
          />
        </svg>
      )}
      <canvas aria-hidden ref={screen} />
      <div className="intro-caption" inert={phase === 'returning'}>
        <span aria-hidden ref={wordmark} className="intro-wordmark">
          arrtery
        </span>
        {(phase === 'complete' || phase === 'returning') && (
          <button type="button" className="intro-start" ref={start} onClick={getStarted}>
            Get started <ArrowRight aria-hidden />
          </button>
        )}
      </div>
      {(phase === 'loading' || phase === 'ready') && (
        <button
          type="button"
          className="intro-trigger"
          aria-disabled={phase === 'loading'}
          onClick={() => player.current?.start()}
        >
          <span>{phase === 'ready' ? 'Press play' : 'Loading…'}</span>
        </button>
      )}
      {phase === 'complete' && (
        <button
          type="button"
          className="intro-replay"
          aria-label="Replay"
          onClick={() => {
            setPhase('returning')
            player.current?.start()
          }}
        />
      )}
      {(phase === 'loading' || phase === 'ready' || phase === 'running') && (
        <button type="button" className="intro-skip" onClick={onFinish}>
          Skip <ArrowRight aria-hidden />
        </button>
      )}
    </div>
  )
}
