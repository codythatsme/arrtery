// The illustrations share a 112 × 88 drawing area. Local pattern ids allow the
// same print to appear on the page more than once.
import { useId } from 'react'

const ink = 'var(--print-ink)'
const paper = 'var(--print-paper)'
const edge = 'var(--print-edge)'
const red = 'var(--print-red)'
type Plate = { dots: string; hatch: string }

function Reel({ dots, hatch }: Plate) {
  return (
    <>
      <path d="M15 75q39-9 84 0l-17 5H27Z" fill={dots} stroke="none" />
      <g transform="rotate(-15 46 43)">
        <circle cx="50" cy="44" r="34" fill={ink} />
        <circle cx="50" cy="44" r="31" fill={hatch} />
        <circle cx="43" cy="42" r="34" fill={paper} />
        <circle cx="43" cy="42" r="30.5" fill={dots} strokeWidth="1" />
        <circle cx="43" cy="42" r="27" fill={paper} stroke="none" />
        {Array.from({ length: 5 }, (_, i) => (
          <g key={i} transform={'rotate(' + i * 72 + ' 43 42)'}>
            <circle cx="43" cy="23" r="9.1" fill={ink} />
            <path d="M36 24a7.4 7.4 0 0 1 10-8" stroke={paper} fill="none" strokeWidth="1.4" />
            <circle cx="53.5" cy="28" r="1.25" fill={ink} stroke="none" />
          </g>
        ))}
        <circle cx="43" cy="42" r="8" fill={red} />
        <circle cx="43" cy="42" r="3.2" fill={paper} />
      </g>
      <path
        d="M23 65C39 79 65 42 88 56Q106 67 97 73L93 76C84 79 87 65 77 66Q38 91 23 65Z"
        fill={ink}
        stroke={edge}
      />
      <path d="M23 65C46 79 66 38 88 55Q80 50 74 65C56 78 37 85 23 65Z" fill={red} />
      <path
        d="M31 69C51 73 66 47 82 54M38 76C52 78 65 64 74 61"
        fill="none"
        strokeWidth="1.9"
        strokeDasharray="2.8 3"
        strokeLinecap="butt"
        stroke={paper}
      />
      <path d="M98 71Q97 78 88 76L81 69Q96 73 99 61L106 68Q103 75 95 76Z" fill={red} />
      <path d="m90 70 3 3m2-5 3 3m1-7 3 3" stroke={paper} strokeWidth="1.7" />
    </>
  )
}

function Television({ dots, hatch }: Plate) {
  return (
    <>
      <path fill={dots} stroke="none" d="m7 76 69-7 29 5-24 9H31Z" />
      <path d="m46 25-20-18m23 16L70 4" stroke={edge} fill="none" strokeWidth="2.6" />
      <path d="M36 24q8-14 23-2L56 28H36Z" fill={ink} />
      <path d="m20 69 2 8h7l4-7m35 2 2 7 8-1 2-8" fill={ink} />
      <path d="m14 24 21-5 60 2q7 0 7 7v35q0 5-5 7L80 76Z" fill={paper} />
      <path d="m76 26 23-4 3 4v38q0 4-6 6l-17 6Z" fill={hatch} />
      <path d="M17 24 76 26q7 0 7 7v36q0 8-8 7l-58-4q-7 0-7-7V31q0-7 7-7Z" fill={paper} />
      <path d="M21 30q21-2 37 2 5 2 5 19 0 17-6 18-21 1-37-3-5-2-5-18 0-16 6-18Z" fill={ink} />
      <path d="M24 33q17-2 30 2 5 1 5 15 0 15-5 15-17 1-30-2-5-1-5-16 0-13 5-14Z" fill={red} stroke="none" />
      <path d="M21 54 42 34l7 1-25 25Zm7 8 26-26 2 3-24 24Zm9 2 21-21v6L43 64Z" fill={paper} stroke="none" />
      <path d="M22 47q0-10 4-11l8-.5" fill="none" stroke={paper} strokeWidth="1.6" />
      <path d="M65 29v42" strokeWidth="1" />
      {[37, 50].map((y) => (
        <g key={y}>
          <circle cx="73" cy={y} r="4.7" fill={ink} />
          <path d={'M70 ' + (y + 2) + 'l6 -4'} stroke={paper} strokeWidth="1.5" />
        </g>
      ))}
      {[60, 63, 66, 69].map((y) => (
        <path key={y} d={'M69 ' + y + 'h8'} strokeWidth="1.4" />
      ))}
      <path d="M88 36v15m4-16v15m4-16v15" strokeWidth="2.4" />
    </>
  )
}

function Drives({ dots, hatch }: Plate) {
  return (
    <>
      <path d="m6 68 60-5 43 3-36 17-61-8Z" stroke="none" fill={dots} />
      {[36, 18, 0].map((y) => (
        <g key={y} transform={'translate(0 ' + y + ')'}>
          <path d="m10 23 28-14q2-1 5-1l56 4q4 0 4 4v9q0 3-3 4L72 43 11 38Z" fill={paper} />
          <path d="m70 27 32-14 1 12q0 3-3 4L71 43Z" fill={hatch} />
          <path d="m13 22 55 4q5 0 5 5v8q0 5-5 4l-55-4q-5 0-5-5v-8q0-4 5-4Z" fill={y === 0 ? red : paper} />
          <path d="m15 30 27 2" strokeWidth="4" />
          <path d="m15 30 25 2" stroke={paper} strokeWidth="1" strokeDasharray="1 2" />
          <circle cx="64" cy="34.5" r="3" fill={y === 0 ? paper : red} />
          <path d="m54 34 2 .15M80 29v5m5-7v5m5-8v5m5-8v5" />
        </g>
      ))}
      <path d="m26 19 15-8 40 3-15 8Z" fill={dots} strokeWidth="1.25" />
      <path d="m45 14 18 1m-22 2 18 1" strokeWidth="1.4" />
    </>
  )
}

function Stopwatch({ dots, hatch }: Plate) {
  return (
    <>
      <path d="M17 78q41-7 80 0L68 83H29Z" fill={dots} stroke="none" />
      <g transform="rotate(14 56 47)">
        <path d="M52 8h8v9h-8zm-23 17-6-5 6-7 7 6m42 6 6-7-6-5-6 7" fill={edge} />
        <rect x="46.5" y="3" width="19" height="8" rx="2" fill={paper} />
        {[50, 53, 56, 59, 62].map((x) => (
          <path key={x} d={'M' + x + ' 5v4'} strokeWidth="1.3" />
        ))}
        <circle cx="59" cy="47" r="33" fill={ink} />
        <circle cx="59" cy="47" r="31" fill={hatch} />
        <circle cx="55" cy="47" r="33" fill={paper} />
        <circle cx="55" cy="47" r="28" fill={paper} />
        <path d="M55 47V20a27 27 0 0 1 22.1 42.5Z" fill={red} stroke="none" />
        {Array.from({ length: 36 }, (_, i) => (
          <path
            key={i}
            d={i % 3 === 0 ? 'M55 22v4' : 'M55 22v1'}
            strokeWidth={i % 3 === 0 ? 2 : 1}
            transform={'rotate(' + i * 10 + ' 55 47)'}
          />
        ))}
        <circle cx="55" cy="59" r="5.4" fill={dots} strokeWidth="1.4" />
        <path d="m55 59 2-3" strokeWidth="1.1" />
        <path d="m49 43 24 17" strokeWidth="3" />
        <circle cx="55" cy="47" r="3.5" fill={paper} />
      </g>
    </>
  )
}

const plates = { reel: Reel, television: Television, drives: Drives, stopwatch: Stopwatch }
export type Illustration = keyof typeof plates
export function Print({ subject }: { subject: Illustration }) {
  const id = useId()
  const Drawing = plates[subject]
  return (
    <svg
      viewBox="0 0 112 88"
      aria-hidden
      className="print"
      stroke={ink}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <pattern
          id={id + '-dots'}
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(30)"
        >
          <circle cx="1.5" cy="1.5" r=".85" fill={ink} stroke="none" />
        </pattern>
        <pattern
          id={id + '-hatch'}
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(32)"
        >
          <rect width="3" height="3" fill={paper} stroke="none" />
          <path d="M0 0v3" />
        </pattern>
      </defs>
      <Drawing dots={'url(#' + id + '-dots)'} hatch={'url(#' + id + '-hatch)'} />
    </svg>
  )
}
