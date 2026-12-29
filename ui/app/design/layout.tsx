import { useState, useEffect, type ReactNode } from 'react'
import tmdb from '../assets/tmdb.svg?url'
import { Link, useLocation, type LinkProps } from '@tanstack/react-router'
import { Menu, Search, Sun, Moon, LogOut, Plus } from 'lucide-react'
import { Brand, Button, IconButton, Modal, Row, Avatar, Stack, Muted, Text } from '.'
import { NavIcon, type NavSymbol } from './navigation'

export function ThemeButton() {
  const [dark, theme] = useState(() =>
    localStorage.getItem('theme')
      ? localStorage.getItem('theme') === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches,
  )
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  return (
    <IconButton
      label={dark ? 'Use light theme' : 'Use dark theme'}
      icon={dark ? Sun : Moon}
      onClick={() => {
        localStorage.setItem('theme', dark ? 'light' : 'dark')
        theme(!dark)
      }}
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
  const [menu, setMenu] = useState(false),
    [find, setFind] = useState(false)
  const path = useLocation({ select: (s) => s.pathname })
  useEffect(() => {
    setFind(false)
    setMenu(false)
    window.scrollTo(0, 0)
  }, [path])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        if (!document.querySelector('[role=dialog]')) setFind(true)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  const nav = (
    <nav aria-label="Main">
      {Object.entries(groups).map(([group, links]) => (
        <div key={group} className="group" role="group" aria-label={group}>
          {links.map(({ to, icon, label, count }) => (
            <Link key={label} to={to} activeOptions={{ exact: to === '/' }} onClick={() => setMenu(false)}>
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
              open={menu}
              onOpenChange={setMenu}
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
            open={find}
            onOpenChange={setFind}
            trigger={
              <button className="search">
                <Search />
                <span>Search films and shows</span>
                <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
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
        <main>{children}</main>
      </div>
    </>
  )
}
export function Welcome({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <main className="welcome">
      <div className={wide ? 'wide' : ''}>
        <Brand />
        {children}
      </div>
    </main>
  )
}
export function Shelf({ children }: { children: ReactNode }) {
  return <div className="shelf">{children}</div>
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
