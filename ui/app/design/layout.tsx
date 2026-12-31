import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react'
import tmdb from '../assets/tmdb.svg?url'
import { Link, useRouter, type LinkProps } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, Menu, Search, Sun, Moon, LogOut, Plus } from 'lucide-react'
import { Brand, Button, IconButton, Modal, Row, Avatar, Section, Stack, Muted, Text } from '.'
import { NavIcon, type NavSymbol } from './navigation'

export const ThemeControl = createContext({ dark: false, toggle: () => {}, pending: true })

export function ThemeButton() {
  const { dark, toggle, pending } = useContext(ThemeControl)
  return (
    <IconButton
      label={dark ? 'Use light theme' : 'Use dark theme'}
      icon={dark ? Sun : Moon}
      disabled={pending}
      onClick={toggle}
    />
  )
}

type Destination = NonNullable<LinkProps['to']>
export type NavEntry = { to: Destination; label: string; icon: NavSymbol; count?: number }
export function Frame({
  groups,
  owner,
  version,
  logout,
  search,
  children,
}: {
  groups: Record<string, NavEntry[]>
  owner: string
  version: string
  logout: () => void
  search: ReactNode
  children: ReactNode
}) {
  const router = useRouter()
  const [overlay, show] = useState<'menu' | 'search' | null>(null)
  const main = useRef<HTMLElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  function closeForNavigation() {
    // Wait for the dialog to release its focus trap before entering the new page.
    returnTo.current = main.current
    show(null)
  }
  useEffect(
    () =>
      router.subscribe('onRendered', ({ fromLocation, pathChanged, hrefChanged }) => {
        // Changing a filter in the URL shouldn't move focus or close a search.
        if (!fromLocation || (!pathChanged && hrefChanged)) return
        if (overlay) {
          closeForNavigation()
        } else if (pathChanged && !main.current?.contains(document.activeElement)) {
          main.current?.focus({ preventScroll: true })
        }
      }),
    [router, overlay],
  )
  function restoreFocus(event: Event) {
    const target = returnTo.current
    returnTo.current = null
    if (target) {
      target.focus({ preventScroll: true })
      if (document.activeElement === target) event.preventDefault()
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey) return
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      if (document.querySelector('[role=dialog]')) return
      const active = document.activeElement
      returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null
      show('search')
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  const nav = (
    <nav aria-label="Main">
      {Object.entries(groups).map(([group, links]) => (
        <div key={group} className="group" role="group" aria-label={group}>
          {links.map(({ to, icon, label, count }) => (
            <Link
              key={label}
              to={to}
              activeOptions={{ exact: to === '/' }}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
                if (overlay === 'menu' && to === location.pathname) closeForNavigation()
              }}
            >
              <NavIcon name={icon} />
              {label}
              {!!count && <span className="nav-count">{count}</span>}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  )
  const footer = (
    <div className="profile">
      <Avatar name={owner} />
      <Stack gap="none">
        <Text strong>{owner}</Text>
        <Muted>Owner</Muted>
      </Stack>
      <IconButton icon={LogOut} label="Sign out" onClick={logout} />
    </div>
  )
  return (
    <>
      <Button asChild>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
      </Button>
      <aside>
        <Link to="/">
          <Brand />
        </Link>
        {nav}
        <div className="version">arrtery v{version}</div>
        {footer}
      </aside>
      <div className="workspace">
        <header>
          <div className="mobile">
            <Modal
              drawer
              title="arrtery"
              open={overlay === 'menu'}
              onOpenChange={(open) => show(open ? 'menu' : null)}
              onCloseAutoFocus={restoreFocus}
              trigger={
                <Button size="icon" variant="ghost" aria-label="Open menu">
                  <Menu />
                </Button>
              }
            >
              {nav}
              {footer}
            </Modal>
          </div>
          <Modal
            title="Search"
            open={overlay === 'search'}
            onOpenChange={(open) => show(open ? 'search' : null)}
            onCloseAutoFocus={restoreFocus}
            trigger={
              <button
                className="search"
                aria-label="Search films and shows"
                aria-keyshortcuts="Control+K Meta+K"
              >
                <Search />
                <span>
                  Search<span className="search-scope"> films and shows</span>
                </span>
                <kbd aria-hidden>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
              </button>
            }
          >
            {search}
          </Modal>
          <Row nowrap>
            <ThemeButton />
            <Button asChild>
              <Link to="/add" aria-label="Add title">
                <Plus />
                <span className="desktop">Add title</span>
              </Link>
            </Button>
          </Row>
        </header>
        <main id="main" ref={main} tabIndex={-1}>
          {children}
        </main>
      </div>
    </>
  )
}
export function Welcome({ children }: { children: ReactNode }) {
  return (
    <main className="welcome">
      <div>
        <Brand />
        {children}
      </div>
    </main>
  )
}
export function Shelf({
  title,
  actions,
  children,
}: {
  title: string
  actions?: ReactNode
  children: ReactNode
}) {
  const track = useRef<HTMLDivElement>(null)
  const [back, setBack] = useState(false)
  const [ahead, setAhead] = useState(false)
  useEffect(() => {
    const el = track.current!
    function update() {
      setBack(el.scrollLeft > 1)
      setAhead(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update)
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [children])
  function move(direction: number) {
    const el = track.current!
    el.scrollBy({ left: direction * el.clientWidth })
  }
  return (
    <Section
      title={title}
      actions={
        <Row>
          {(back || ahead) && (
            <div className="shelf-controls">
              <IconButton
                label="Previous titles"
                icon={ChevronLeft}
                aria-disabled={!back}
                onClick={() => back && move(-1)}
              />
              <IconButton
                label="Next titles"
                icon={ChevronRight}
                aria-disabled={!ahead}
                onClick={() => ahead && move(1)}
              />
            </div>
          )}
          {actions}
        </Row>
      }
    >
      <div className="shelf" ref={track}>
        {children}
      </div>
    </Section>
  )
}
export function CoverTitle({ children }: { children: ReactNode }) {
  return <span className="cover-title">{children}</span>
}
export function External({ href, children }: { href: string; children: ReactNode }) {
  return /^(https?:\/\/|\/[^/])/.test(href) ? (
    <a className="link" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <>{children}</>
  )
}

export function Credit({
  provider,
  href,
  children,
}: {
  provider: string
  href: string
  children: ReactNode
}) {
  return (
    <External href={href}>
      <Stack gap="sm">
        {provider === 'tmdb' && <img className="provider-logo" src={tmdb} alt="TMDB" />}
        {children}
      </Stack>
    </External>
  )
}
