import type { ReactNode } from 'react'
import { List } from './index'
import { FileName, Inspector } from './inspector'
import './releases.css'

export function ReleaseList({ controls, children }: { controls?: ReactNode; children: ReactNode }) {
  return (
    <div className="release-list">
      {controls && <div className="release-controls">{controls}</div>}
      <div className="release-head" aria-hidden>
        <span>Release</span>
        <span>Quality</span>
        <span>Indexer</span>
        <span>Size</span>
        <span>Age</span>
      </div>
      <List>{children}</List>
    </div>
  )
}

export function ReleaseChoice({
  name,
  decision,
  quality,
  technical,
  indexer,
  protocol,
  size,
  age,
  posted,
  children,
}: {
  name: string
  decision: ReactNode
  quality: string
  technical: string
  indexer: string
  protocol: string
  size: string
  age: string
  posted: string
  children: ReactNode
}) {
  return (
    <Inspector
      summary={
        <span className="release-summary">
          <span className="release-title">
            <FileName name={name} />
            {decision}
          </span>
          <span className="release-quality">
            <strong>{quality}</strong>
            {technical && <span className="muted">{technical}</span>}
          </span>
          <span className="release-indexer">
            {indexer}
            {protocol && <span className="muted">{protocol}</span>}
          </span>
          <span className="release-size">{size}</span>
          <span className="release-age" title={posted}>
            {age}
          </span>
        </span>
      }
    >
      {children}
    </Inspector>
  )
}
