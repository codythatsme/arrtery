// Solid silhouettes and open counters keep the marks legible in the rail and drawer.
const symbols = {
  overview: (
    <path d="M2.3 10.6 10.5 3a2.2 2.2 0 0 1 3 0l8.2 7.6a1.2 1.2 0 0 1-.8 2.1H20V20a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20v-7.3h-.9a1.2 1.2 0 0 1-.8-2.1ZM10 10v8l6-4Z" />
  ),
  library: (
    <>
      <path d="M2 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1v17H2Zm1.5 3v1.6H6V7ZM9 5h4v16H9Zm1.2 11v1.5h1.6V16Z" />
      <path d="m14 5 4.5-1.2L23 20l-4.6 1.2Zm2.7 3.5.4 1.6 1.8-.5-.4-1.6Z" />
    </>
  ),
  music: (
    <path d="M8 5a1.5 1.5 0 0 1 1.2-1.47l11-2.1A1.5 1.5 0 0 1 22 2.9V16c0 2.2-2.06 4-4.6 4-2.13 0-3.9-1.35-3.9-3.2 0-2.44 3.22-4.28 6-3.45V7L10.5 8.7V18c0 2.2-2.06 4-4.6 4C3.77 22 2 20.65 2 18.8c0-2.44 3.22-4.28 6-3.45Z" />
  ),
  watching: (
    <>
      <path d="m5 4.7-2.8-2V10h7.1L6.9 6.8A7.3 7.3 0 1 1 5 14H2.2A10 10 0 1 0 5 4.7Z" />
      <path d="M10 8v8l6.5-4Z" />
    </>
  ),
  activity: <path d="M2 10h3v6H2zm4.3-5h3v14h-3zm4.3-3h3v20h-3zm4.3 5h3v11h-3zm4.3 2h3v5h-3z" />,
  requests: (
    <g transform="rotate(-13 12 12)">
      <path d="M3 5h18a1 1 0 0 1 1 1v3.8a2.2 2.2 0 0 0 0 4.4V18a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-3.8a2.2 2.2 0 0 0 0-4.4V6a1 1 0 0 1 1-1Zm7 2.5-1.4 3-3.1.4 2.3 2.2-.6 3.1 2.8-1.5 2.8 1.5-.6-3.1 2.3-2.2-3.2-.4ZM16.5 6v3H18V6Zm0 4.5v3H18v-3Zm0 4.5v3H18v-3Z" />
    </g>
  ),
  questions: (
    <path d="M2 10.8C2 5.7 6.3 2 12 2s10 3.7 10 8.8-4.2 9-10 9q-1.6 0-3.1-.4L3 22l1-5.7Q2 14 2 10.8Zm6-2h2.5q.1-1.6 1.7-1.6c1.9 0 2.3 1.9.4 2.9q-2 1.1-2 3.4H13q0-1 1.45-2c3.5-2.4 1.9-6.6-2.25-6.6C9.7 4.9 8 6.5 8 8.8Zm2.4 7a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0Z" />
  ),
  recognition: (
    <>
      <path d="M2 2h7v2.5H4.5V9H2Zm13 0h7v7h-2.5V4.5H15ZM2 15h2.5v4.5H9V22H2Zm20 0v7h-7v-2.5h4.5V15Z" />
      <path d="M12 4q.7 7 7.5 8Q12.7 13 12 20q-.7-7-7.5-8Q11.3 11 12 4Z" />
    </>
  ),
  health: (
    <path d="M12 5C6-1.5-1 5 2 11h5l2.6-5.5L13.3 15l1.8-4H22C25 5 18-1.5 12 5ZM3 13h5.2l1.2-2.7 3.8 9.5 3.2-6.8H21l-9 9Z" />
  ),
  settings: (
    <>
      {[5, 12, 19].map((y, i) => (
        <path
          key={y}
          transform={i === 1 ? 'translate(24 0) scale(-1 1)' : undefined}
          d={
            'M2 ' +
            (y - 1.2) +
            'h3.4a3 3 0 0 1 5.5 0H22v2.4H10.9a3 3 0 0 1-5.5 0H2Zm5.1 1.2a1.1 1.1 0 1 0 2.2 0 1.1 1.1 0 1 0-2.2 0Z'
          }
        />
      ))}
    </>
  ),
}

export type NavSymbol = keyof typeof symbols
export function NavIcon({ name }: { name: NavSymbol }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="nav-icon" fill="currentColor" fillRule="evenodd">
      {symbols[name]}
    </svg>
  )
}
