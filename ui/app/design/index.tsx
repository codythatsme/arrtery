import { count, day, duration } from '../format'
import { SheetGrip } from './sheet-grip'
import { Print, type Illustration } from './illustrations'
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useId,
  type ReactNode,
  type ComponentProps,
  type ReactElement,
} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import * as Progress from '@radix-ui/react-progress'
import * as Tooltip from '@radix-ui/react-tooltip'
import * as Tabs from '@radix-ui/react-tabs'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { clsx } from 'clsx'
import { Check, ChevronDown, CircleAlert, Clapperboard, LoaderCircle, X, type LucideIcon } from 'lucide-react'
import mark from '../../../assets/icon.svg?url'
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from './accordion'
import { createLink } from '@tanstack/react-router'

function Anchor(props: ComponentProps<'a'>) {
  return <a {...props} />
}
export const Link = createLink(Anchor)

type Content = { children?: ReactNode }
type Tone = 'brand' | 'success' | 'warning' | 'muted' | 'danger' | 'blue'
export function Brand() {
  return (
    <span className="wordmark">
      <img src={mark} alt="" />
      arrtery
    </span>
  )
}
const button = cva('btn', {
  variants: {
    variant: {
      primary: 'primary',
      outline: 'outline',
      soft: 'soft',
      ghost: 'ghost',
      danger: 'danger',
      link: 'link',
      row: 'action-row',
    },
    size: { sm: 'small', md: 'medium', icon: 'icon' },
  },
  defaultVariants: { variant: 'outline', size: 'md' },
})
type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof button> & { asChild?: boolean; busy?: boolean }
export function Button({ variant, size, asChild, busy, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button'
  return (
    <Comp
      type={asChild ? undefined : 'button'}
      className={button({ variant, size })}
      aria-busy={busy || undefined}
      disabled={busy || disabled}
      {...props}
    >
      {busy && !asChild ? (
        <>
          <LoaderCircle className="spin" />
          {children}
        </>
      ) : (
        children
      )}
    </Comp>
  )
}
export function IconButton({
  label,
  icon: Icon,
  ...props
}: Omit<ButtonProps, 'children'> & { label: string; icon: LucideIcon }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <Button size="icon" variant="ghost" aria-label={label} {...props}>
          <Icon />
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" sideOffset={5}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
export const DesignProvider = Tooltip.Provider
export function Stack({
  as: Element = 'div',
  gap = 'md',
  children,
}: Content & { as?: 'span' | 'div'; gap?: 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' }) {
  return <Element className={clsx('stack', 'gap-' + gap)}>{children}</Element>
}
export function Alternative() {
  return (
    <div className="method-divider">
      <Muted>or</Muted>
    </div>
  )
}
export function Row({
  as: Element = 'div',
  children,
  spread,
  nowrap,
  top,
}: Content & { as?: 'span' | 'div'; spread?: boolean; nowrap?: boolean; top?: boolean }) {
  return <Element className={clsx('row', { spread, nowrap, top })}>{children}</Element>
}
export function Grow({ children }: Content) {
  return <div className="grow">{children}</div>
}
export function Grid({
  children,
  kind = 'pair',
}: Content & {
  kind?:
    | 'pair'
    | 'posters'
    | 'tiles'
    | 'summary'
    | 'detail'
    | 'settings'
    | 'split'
    | 'fields'
    | 'field-action'
    | 'playing'
}) {
  return <div className={'grid ' + kind}>{children}</div>
}
export function Panel({ children, flush = false }: Content & { flush?: boolean }) {
  return <section className={clsx('panel', { flush })}>{children}</section>
}
export function List({ children }: Content) {
  return <div className="list">{children}</div>
}
export function Page({
  title,
  subtitle,
  actions,
  children,
  narrow,
}: Content & { title: string; subtitle?: ReactNode; actions?: ReactNode; narrow?: boolean }) {
  useEffect(() => {
    document.title = title === 'Overview' ? 'arrtery' : title + ' · arrtery'
    return () => {
      document.title = 'arrtery'
    }
  }, [title])
  return (
    <div className={clsx('page', { narrow })}>
      <Row spread>
        <Stack gap="xs">
          <h1>{title}</h1>
          {subtitle && <Muted>{subtitle}</Muted>}
        </Stack>
        {actions}
      </Row>
      {children}
    </div>
  )
}
export function Section({ title, actions, children }: Content & { title: ReactNode; actions?: ReactNode }) {
  return (
    <section className="section">
      <Row spread>
        <h2>{title}</h2>
        {actions}
      </Row>
      {children}
    </section>
  )
}
export function PathExample({ label, path }: { label: string; path: string }) {
  return (
    <output className="path-example" aria-label={label}>
      <span className="muted">{label}</span>
      <code>{path}</code>
    </output>
  )
}
export function Text({ children, strong, small }: Content & { strong?: boolean; small?: boolean }) {
  return <span className={clsx('text', { strong, caption: small })}>{children}</span>
}
export function Muted({ children }: Content) {
  return <span className="muted">{children}</span>
}
export function Badge({ children, tone = 'muted' }: Content & { tone?: Tone }) {
  return <span className={'badge ' + tone}>{children}</span>
}
export function Notice({ children, tone = 'warning' }: Content & { tone?: Tone }) {
  return (
    <div className={'notice ' + tone} role={tone === 'danger' ? 'alert' : 'status'}>
      {tone === 'success' ? <Check /> : <CircleAlert />}
      <Grow>{children}</Grow>
    </div>
  )
}
export function ErrorNote({ error }: { error: Error | null }) {
  if (!error || error.name === 'AbortError') return null
  return (
    <Notice tone="danger">
      {error.message}
      {'code' in error && error.code === 'changed' && (
        <Button variant="link" onClick={() => location.reload()}>
          Reload and discard edits
        </Button>
      )}
    </Notice>
  )
}
export function Empty({ title, children }: Content & { title: string }) {
  return (
    <div className="empty">
      <Text strong>{title}</Text>
      {children}
    </div>
  )
}
export function Startup() {
  return (
    <div className="startup">
      <Brand />
      <Loading />
      <Muted>
        If this takes too long,{' '}
        <a className="link" href="/">
          reload arrtery
        </a>{' '}
        or{' '}
        <a className="link" href="/plain">
          use basic mode
        </a>
        .
      </Muted>
    </div>
  )
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" />
      Loading…
    </div>
  )
}
export function Data<T>({
  query,
  children,
}: {
  query: { data: T | undefined; error: Error | null; refetch: () => unknown; isFetchNextPageError?: boolean }
  children: (data: T) => ReactNode
}) {
  if (query.data === undefined)
    return query.error ? (
      <Empty title={query.error.message}>
        <Button onClick={() => query.refetch()}>Try again</Button>
      </Empty>
    ) : (
      <Loading />
    )
  return (
    <>
      {!query.isFetchNextPageError && <ErrorNote error={query.error} />}
      {children(query.data)}
    </>
  )
}
export function Field({
  label,
  hint,
  invalid,
  onValue,
  ...props
}: Omit<ComponentProps<'input'>, 'onChange'> & {
  label: string
  hint?: string
  invalid?: string
  onValue?: (value: string) => void
}) {
  const id = useId()
  return (
    <label className="field">
      <span id={id + '-label'}>{label}</span>
      <input
        aria-labelledby={id + '-label'}
        aria-describedby={invalid || hint ? id : undefined}
        aria-invalid={!!invalid || undefined}
        {...props}
        onChange={(e) => onValue?.(e.target.value)}
      />
      {invalid ? (
        <span id={id} className="field-error" role="alert">
          {invalid}
        </span>
      ) : (
        hint && (
          <span id={id} className="muted">
            {hint}
          </span>
        )
      )}
    </label>
  )
}
export function Select<T extends string>({
  label,
  value,
  options,
  onValue,
  compact,
  disabled,
}: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onValue: (v: T) => void
  compact?: boolean
  disabled?: boolean
}) {
  return (
    <label className="field">
      <span className={compact ? 'sr-only' : undefined}>{label}</span>
      <span className="select">
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const entry = options.find(([v]) => v === e.target.value)
            if (entry) onValue(entry[0])
          }}
        >
          {options.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown />
      </span>
    </label>
  )
}
export function Toggle({
  ref,
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  ref?: ComponentProps<'button'>['ref']
  label: ReactNode
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  hint?: string
}) {
  const id = useId()
  return (
    <label className="toggle">
      <Switch.Root
        ref={ref}
        className="switch"
        aria-labelledby={id}
        aria-describedby={hint ? id + '-hint' : undefined}
        disabled={disabled}
        checked={checked}
        onCheckedChange={onChange}
      >
        <Switch.Thumb />
      </Switch.Root>
      <Stack as="span" gap="xs">
        <span id={id}>{label}</span>
        {hint && (
          <span className="muted" id={id + '-hint'}>
            {hint}
          </span>
        )}
      </Stack>
    </label>
  )
}
export function ChoiceBox({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  )
}
export function Form({
  children,
  submit,
  submitRef,
  pending,
  error,
  action = 'Save changes',
  variant = 'primary',
  disabled,
  saved,
  discard,
}: Content & {
  submit: () => void
  submitRef?: ComponentProps<'button'>['ref']
  pending?: boolean
  error?: Error | null
  action?: string | null
  variant?: 'primary' | 'outline'
  disabled?: boolean
  saved?: boolean
  discard?: () => void
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        // A form inside a dialog can share a React ancestor with the page form.
        e.stopPropagation()
        if (action && !pending && !disabled && !discard) submit()
      }}
    >
      <Stack>
        {children}
        {discard ? (
          <Notice>
            <Stack gap="xs">
              <span>These settings changed elsewhere. Your edits are still here.</span>
              <Row>
                <Button variant="outline" size="sm" onClick={discard}>
                  Discard edits and reload
                </Button>
              </Row>
            </Stack>
          </Notice>
        ) : (
          <ErrorNote error={error ?? null} />
        )}
        {action && (
          <Row>
            <Button
              ref={submitRef}
              type="submit"
              variant={variant}
              busy={pending}
              disabled={disabled || !!discard}
            >
              {action}
            </Button>
            {saved && (
              <Badge tone="success">
                <Check />
                Saved
              </Badge>
            )}
          </Row>
        )}
      </Stack>
    </form>
  )
}
export const InlineConfirmations = createContext(false)
export function Modal({
  title,
  description,
  children,
  trigger,
  open,
  onOpenChange,
  onCloseAutoFocus,
  drawer,
}: Content & {
  title: string
  description?: string
  trigger?: ReactElement
  open?: boolean
  onOpenChange?: (v: boolean) => void
  onCloseAutoFocus?: (event: Event) => void
  drawer?: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  function change(next: boolean) {
    if (open === undefined) setVisible(next)
    onOpenChange?.(next)
  }
  return (
    <Dialog.Root open={open ?? visible} onOpenChange={change}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className={clsx('overlay', { drawer })} />
        <Dialog.Content
          ref={panel}
          onCloseAutoFocus={onCloseAutoFocus}
          className={clsx('dialog', { drawer })}
          {...(!description ? { 'aria-describedby': undefined } : {})}
        >
          <div className="dialog-head">
            {!drawer && <SheetGrip panel={panel} dismiss={() => change(false)} />}
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {description && <Dialog.Description>{description}</Dialog.Description>}
          <InlineConfirmations.Provider value>{children}</InlineConfirmations.Provider>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function InlineWarning({ label, detail, children }: Content & { label: string; detail: string }) {
  const warning = useId()
  return (
    <div className="stack gap-sm" role="group" aria-label={label} aria-describedby={warning}>
      <p id={warning}>{detail}</p>
      {children}
    </div>
  )
}
export function Confirm({
  label,
  detail,
  run,
  danger = true,
  disabled,
}: {
  label: string
  detail: string
  run: () => Promise<unknown>
  danger?: boolean
  disabled?: boolean
}) {
  const [open, set] = useState(false),
    [pending, wait] = useState(false),
    [error, fail] = useState<Error | null>(null)
  async function accept() {
    wait(true)
    fail(null)
    try {
      await run()
      set(false)
    } catch (e) {
      fail(e instanceof Error ? e : new Error('Try again.'))
    } finally {
      wait(false)
    }
  }
  const inline = useContext(InlineConfirmations)
  const trigger = useRef<HTMLButtonElement>(null)
  function change(show: boolean) {
    if (pending) return
    fail(null)
    set(show)
  }
  const actions = (
    <>
      <ErrorNote error={error} />
      <Row>
        <Button autoFocus={inline} disabled={pending} onClick={() => change(false)}>
          Cancel
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} busy={pending} disabled={disabled} onClick={accept}>
          {label}
        </Button>
      </Row>
    </>
  )
  useEffect(() => {
    if (inline && open)
      return () => {
        trigger.current?.focus()
      }
  }, [inline, open])
  if (inline)
    return (
      <>
        <Button ref={trigger} hidden={open} disabled={disabled} onClick={() => change(true)}>
          {label}
        </Button>
        {open && (
          <InlineWarning label={label} detail={detail}>
            {actions}
          </InlineWarning>
        )}
      </>
    )
  return (
    <Modal
      title={label + '?'}
      description={detail}
      open={open}
      onOpenChange={change}
      trigger={<Button disabled={disabled}>{label}</Button>}
    >
      {actions}
    </Modal>
  )
}
export function Meter({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <Progress.Root className="meter" value={pct} aria-label={label}>
      <Progress.Indicator style={{ transform: 'translateX(' + (pct - 100) + '%)' }} />
    </Progress.Root>
  )
}
export function TabSet({
  items,
  value,
  onChange,
}: {
  items: readonly [string, ReactNode][]
  value?: string
  onChange?: (value: string) => void
}) {
  return (
    <Tabs.Root className="tab-set" value={value} onValueChange={onChange} defaultValue={items[0]?.[0]}>
      <Tabs.List className="tabs">
        {items.map(([label]) => (
          <Tabs.Trigger key={label} value={label}>
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {items.map(([label, content]) => (
        <Tabs.Content key={label} value={label}>
          {content}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  )
}
export function Poster({
  item,
  size = 'full',
  fallback = <Clapperboard />,
}: {
  fallback?: ReactNode
  item: { title: string; poster: string | null }
  size?: 'full' | 'sm' | 'md' | 'lg'
}) {
  const [bad, setBad] = useState<string | null>(null)
  return (
    <span className={'poster ' + size}>
      {item.poster && item.poster !== bad && item.poster.startsWith('/api/posters/') ? (
        <img src={item.poster} alt="" loading="lazy" onError={() => setBad(item.poster)} />
      ) : (
        fallback
      )}
    </span>
  )
}
export function Metric({
  subject,
  label,
  value,
  detail,
}: {
  subject: Illustration
  label: string
  value: string
  detail: string
}) {
  return (
    <div className="metric">
      <div>
        <Muted>{label}</Muted>
        <strong>{value}</strong>
        <Muted>{detail}</Muted>
      </div>
      <Print subject={subject} />
    </div>
  )
}
export function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="avatar">
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
export function Chart({ days }: { days: { day: string; minutes: number; plays: number }[] }) {
  const top = Math.max(1, ...days.map((d) => d.minutes))
  return (
    <div className="chart">
      {days.map((d) => (
        <Tooltip.Root key={d.day} delayDuration={0}>
          <Tooltip.Trigger asChild>
            <button aria-label={[day(d.day), count(d.plays, 'play'), count(d.minutes, 'minute')].join(', ')}>
              <span style={{ height: Math.max(2, (d.minutes / top) * 100) + '%' }} />
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content className="tooltip">
              {day(d.day)} · {count(d.plays, 'play')} · {duration(d.minutes)}
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      ))}
    </div>
  )
}
export function Disclosure({
  title,
  icon: Icon,
  value,
  children,
  open = false,
}: Content & {
  title: ReactNode
  icon?: LucideIcon
  value?: ReactNode
  open?: boolean
}) {
  return (
    <Accordion
      key={String(open)}
      type="single"
      collapsible
      defaultValue={open ? 'row' : undefined}
      className="disclosure"
    >
      <AccordionItem value="row">
        <AccordionTrigger>
          <span className="disclosure-label">
            {Icon && <Icon aria-hidden />}
            <span>{title}</span>
            {value != null && <span className="disclosure-value">{value}</span>}
          </span>
        </AccordionTrigger>
        <AccordionContent className="stack">{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}
export function More({
  query,
}: {
  query: {
    hasNextPage: boolean
    isFetching: boolean
    isFetchingNextPage: boolean
    isFetchNextPageError?: boolean
    error?: Error | null
    fetchNextPage: () => unknown
  }
}) {
  return query.hasNextPage ? (
    <Row>
      {query.isFetchNextPageError && <ErrorNote error={query.error ?? null} />}
      <Button
        onClick={() => query.fetchNextPage()}
        disabled={query.isFetching}
        busy={query.isFetchingNextPage}
      >
        {query.isFetchNextPageError ? 'Try again' : 'Load more'}
      </Button>
    </Row>
  ) : null
}
