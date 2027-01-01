import { Fragment, useId, useState, type ComponentProps, type ReactNode } from 'react'
import { ArrowRight, ChevronRight, Pencil, type LucideIcon } from 'lucide-react'
import { Button } from './index'
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from './accordion'
import './inspector.css'

type Content = { children: ReactNode }

export function Facts({ items }: { items: (readonly [string, ReactNode] | false | null | undefined)[] }) {
  return (
    <dl className="facts">
      {items.map(
        (item) =>
          item && (
            <div key={item[0]}>
              <dt>{item[0]}</dt>
              <dd>{item[1]}</dd>
            </div>
          ),
      )}
    </dl>
  )
}

export function ItemHeading({
  art,
  name,
  detail,
  status,
}: {
  art?: ReactNode
  name: ReactNode
  detail?: ReactNode
  status?: ReactNode
}) {
  return (
    <span className="item-heading">
      {art}
      <span className="item-info">
        <span className="item-description">
          <span className="item-name">{name}</span>
          {detail && <span className="muted">{detail}</span>}
        </span>
        {status && <span className="item-status">{status}</span>}
      </span>
    </span>
  )
}

type InspectorProps = Content & { summary: ReactNode }

export function Inspector({ open = false, ...row }: InspectorProps & { open?: boolean }) {
  return (
    <Accordion
      type="single"
      collapsible
      key={String(open)}
      defaultValue={open ? 'row' : undefined}
      className="inspector"
    >
      <InspectorItem value="row" {...row} />
    </Accordion>
  )
}

export function InspectorList({ children }: Content) {
  return (
    <Accordion type="multiple" className="inspector-list">
      {children}
    </Accordion>
  )
}

export function InspectorItem({ summary, children, value }: InspectorProps & { value?: string }) {
  const id = useId()
  return (
    <AccordionItem value={value ?? id}>
      <AccordionTrigger>
        <span className="grow">{summary}</span>
      </AccordionTrigger>
      <AccordionContent className="stack">{children}</AccordionContent>
    </AccordionItem>
  )
}

export function Actions({ children }: Content) {
  return <div className="actions">{children}</div>
}

export function ActionRow({
  icon: Icon,
  direct,
  children,
  value,
  ...props
}: Omit<ComponentProps<typeof Button>, 'value' | 'variant' | 'asChild'> & {
  icon?: LucideIcon
  direct?: boolean
  value?: ReactNode
}) {
  const id = useId()
  return (
    <Button variant="row" aria-describedby={props['aria-label'] && value ? id : undefined} {...props}>
      {Icon && <Icon aria-hidden />}
      <span className="action-label">{children}</span>
      {value && (
        <span className="action-value" id={id}>
          {value}
        </span>
      )}
      {!direct && <ChevronRight aria-hidden />}
    </Button>
  )
}

export function Comparison({ before, after }: { before: [string, string]; after: [string, string] }) {
  return (
    <span className="comparison">
      <span>
        <span className="muted">Current</span>
        <strong>{before[0]}</strong>
        {before[1]}
      </span>
      <ArrowRight aria-hidden />
      <span>
        <span className="muted">Upgrade</span>
        <strong>{after[0]}</strong>
        {after[1]}
      </span>
    </span>
  )
}

export function TitleOverview({ children }: Content) {
  return <div className="title-overview">{children}</div>
}

export function TitleSettings({ children }: Content) {
  return <div className="title-settings">{children}</div>
}

export function TitleValue({
  label,
  value,
  ...props
}: ComponentProps<'button'> & { label: string; value: string }) {
  const id = useId()
  return (
    <div className="title-value">
      <span>{label}</span>
      <button type="button" aria-describedby={id} {...props}>
        <span id={id}>{value}</span>
        <Pencil aria-hidden />
      </button>
    </div>
  )
}

export function Synopsis({ text }: { text: string }) {
  const [full, show] = useState(false)
  const id = useId()
  if (!text) return null
  if (text.length <= 220) return <span>{text}</span>
  const start = Array.from(text)
    .slice(0, 170)
    .join('')
    .replace(/\s+\S*$/, '')
  return (
    <span className="synopsis">
      <span id={id}>{full ? text : start + '…'}</span>{' '}
      <button
        type="button"
        className="link"
        aria-expanded={full}
        aria-controls={id}
        onClick={() => show(!full)}
      >
        {full ? 'Show less' : 'Read more'}
      </button>
    </span>
  )
}

export function FileName({ name }: { name: string }) {
  return (
    <span className="file-name">
      {name.split(/(?<=[./\\_-])/).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </span>
  )
}

export function ChoiceList({ children }: Content) {
  return <div className="choice-list">{children}</div>
}
