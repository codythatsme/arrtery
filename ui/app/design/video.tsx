import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  AudioLines,
  Captions,
  Check,
  ChevronRight,
  Copy,
  FileVideo,
  Folder,
  MonitorPlay,
} from 'lucide-react'
import { Avatar, Disclosure, IconButton, Modal, Row, Stack } from './index'
import { Actions, FileName, InspectorItem } from './inspector'
import './video.css'

export function VideoChoice({
  children,
  name,
  actions,
  showName,
}: {
  children: ReactNode
  name: string
  actions: ReactNode
  showName?: boolean
}) {
  const summary = (
    <Stack as="span" gap="xs">
      {children}
      {showName && <FileName name={name} />}
    </Stack>
  )
  if (showName && !actions) return summary
  return (
    <InspectorItem summary={summary}>
      {!showName && <FileName name={name} />}
      {actions && <Actions>{actions}</Actions>}
    </InspectorItem>
  )
}

type FileInfo = {
  path: string
  size: string
  quality: string
  audio: string[]
  subtitles: string[]
  assignment?: ReactNode
}

function languages(names: string[]) {
  if (names.length > 2) return names[0] + ' + ' + (names.length - 1) + ' more'
  return names.join(', ') || 'None'
}

function FileLocation({ path }: { path: string }) {
  const [full, expand] = useState(false)
  const [copied, setCopied] = useState(false)
  const [manual, showPath] = useState(false)
  const start = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1
  const folder = path.slice(0, start)
  const parts = folder.split(/[/\\]/).filter(Boolean)
  const label = full ? 'Shorten folder path' : 'Show full folder path'
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  async function copy() {
    try {
      await navigator.clipboard.writeText(path)
      setCopied(true)
    } catch {
      // A library on a local network may not have clipboard access.
      showPath(true)
    }
  }
  return (
    <div className="file-location">
      <div>
        <span>{path.slice(start)}</span>
        {parts.length > 2 ? (
          <button
            className="file-folder"
            type="button"
            aria-expanded={full}
            aria-label={label}
            aria-description={full ? folder : undefined}
            title={label}
            onClick={() => expand(!full)}
          >
            <Folder aria-hidden />
            {full ? (
              <span>{folder}</span>
            ) : (
              <span className="file-folders">
                …
                {parts.slice(-2).map((part, i) => (
                  <span key={i}>
                    <ChevronRight aria-hidden />
                    {part}
                  </span>
                ))}
              </span>
            )}
          </button>
        ) : (
          folder && (
            <span className="file-folder">
              <Folder aria-hidden />
              {folder}
            </span>
          )
        )}
      </div>
      <IconButton
        label={copied ? 'Path copied' : 'Copy full path'}
        icon={copied ? Check : Copy}
        onClick={copy}
      />
      {manual && (
        <label className="field">
          Copy full path
          <input readOnly autoFocus value={path} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </div>
  )
}

type Panel = 'releases' | 'subtitles'

export function VideoInspector({
  inline = false,
  file,
  releases,
  subtitles,
  watchedBy,
  monitoring,
  children,
}: {
  inline?: boolean
  file: FileInfo | null
  releases: ReactNode
  subtitles: ReactNode
  watchedBy: string[]
  monitoring?: ReactNode
  children?: ReactNode
}) {
  const [panel, show] = useState<Panel | null>(null)
  const actions = { releases, subtitles }
  const labels = { releases: 'Choose release', subtitles: 'Subtitles' }
  const root = useRef<HTMLDivElement>(null)
  const id = useId()

  function back(from: Panel) {
    show(null)
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLButtonElement>(`[data-panel="${from}"]`)?.focus(),
    )
  }
  function field(key: Panel, label: string, value?: string) {
    const Icon = key === 'releases' ? MonitorPlay : Captions
    const body = (
      <>
        <Icon aria-hidden />
        <span>{label}</span>
        {value && (
          <span className="video-value" id={id + key}>
            {value}
          </span>
        )}
      </>
    )
    if (!actions[key]) return <div className="video-field">{body}</div>
    const trigger = (
      <button
        type="button"
        className="video-field"
        aria-label={label}
        aria-describedby={value ? id + key : undefined}
        title={labels[key]}
        data-panel={key}
        onClick={inline ? () => show(key) : undefined}
      >
        {body}
        <ChevronRight aria-hidden />
      </button>
    )
    if (inline) return trigger
    return (
      <Modal title={key === 'releases' ? 'Available releases' : labels[key]} trigger={trigger}>
        {actions[key]}
      </Modal>
    )
  }

  if (panel && actions[panel]) {
    return (
      <div
        className="video-panel"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.defaultPrevented) back(panel)
        }}
      >
        <Row>
          <IconButton autoFocus icon={ArrowLeft} label="Back to episode" onClick={() => back(panel)} />
          <h3>{labels[panel]}</h3>
        </Row>
        {actions[panel]}
      </div>
    )
  }

  return (
    <div className="video-inspector" ref={root}>
      {children}
      {file ? (
        <div className="video-properties">
          {field('releases', 'Video quality', file.quality)}
          {file.audio.length > 2 ? (
            <Disclosure title="Audio" value={languages(file.audio)} icon={AudioLines}>
              {file.audio.map((name) => (
                <span key={name}>{name}</span>
              ))}
            </Disclosure>
          ) : (
            <div className="video-field">
              <AudioLines aria-hidden />
              <span>Audio</span>
              <span className="video-value">{languages(file.audio)}</span>
            </div>
          )}
          {field('subtitles', 'Subtitles', languages(file.subtitles))}
          <Disclosure title="Video file" value={file.size} icon={FileVideo} open>
            <FileLocation key={file.path} path={file.path} />
            {file.assignment}
          </Disclosure>
        </div>
      ) : (
        <Stack>
          {releases && field('releases', 'Choose release')}
          {monitoring}
        </Stack>
      )}
      {(file || watchedBy.length > 0) && (
        <div className="video-viewers">
          <span>Watched by</span>
          {watchedBy.length === 0 && <span>No one yet</span>}
          {watchedBy.map((name, i) => (
            <span key={i}>
              <Avatar name={name} />
              {name}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
