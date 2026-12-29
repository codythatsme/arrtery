#!/usr/bin/env node
// The same Chromium workflows run against packaged example data and Blood's isolated test servers.
import { chromium } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'

const ui = import.meta.dirname
const args = process.argv.slice(2)
function option(name, fallback = '') {
  const i = args.indexOf(name)
  return i < 0 ? fallback : args.splice(i, 2)[1]
}
const out = path.resolve(option('--out', path.join(ui, '../out/ui')))
const web = path.resolve(option('--web', path.join(ui, '../out/web')))
const server = option('--server'),
  mock = option('--mock').replace(/\/$/, '')
fs.mkdirSync(out, { recursive: true })
const executablePath =
  process.env.ARRTERY_CHROME ||
  execFileSync('python3', [path.join(ui, '../tools/fetch.py'), 'chrome'], { encoding: 'utf8' }).trim()
const browser = await chromium.launch({
  executablePath,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'],
})
const picture = (name) => path.join(out, 'browser-' + name + '.png')
const desktop = { width: 1440, height: 990 },
  phone = { width: 390, height: 844 }
async function visit(name, run, { fresh = false, viewport = desktop, colorScheme = 'light', at = '' } = {}) {
  const processMock = server
    ? null
    : spawn(
        'python3',
        [
          path.join(ui, 'serve.py'),
          '--web',
          web,
          ...(fresh ? ['--fresh'] : []),
          ...(name === 'interrupted' ? ['--cut'] : []),
        ],
        {
          stdio: ['ignore', 'pipe', 'inherit'],
        },
      )
  const context = await browser.newContext({
    viewport,
    colorScheme,
    hasTouch: viewport === phone,
    javaScriptEnabled: name !== 'basic',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000)
  const failures = []
  page.on('pageerror', (e) => {
    if (
      name === 'interrupted' &&
      /Failed to fetch dynamically imported module|Importing a module script failed/.test(e.message)
    )
      return
    failures.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      failures.push(m.text().slice(0, 160))
  })
  try {
    const base = server || (await once(processMock.stdout, 'data'))[0].toString().trim()
    const loc = (role, name, root = page) =>
      root.getByRole(role, { name, exact: typeof name === 'string' }).first()
    const button = (label, root) => loc('button', label, root).click()
    const fill = (label, value, root = page) =>
      root.getByLabel(label, { exact: false }).first().fill(String(value))
    const see = (text, timeout = 20000) =>
      page
        .getByText(text, { exact: typeof text === 'string' })
        .filter({ visible: true })
        .first()
        .waitFor({ timeout })
    const confirm = async (label, root) => {
      await button(label, root)
      await button(label, page.getByRole('dialog').last())
    }
    const goto = async (route) => {
      const response = await page.goto(base + route)
      assert.equal(response?.status(), 200, 'Direct navigation to /' + route)
      await ready()
      assert.equal(new URL(page.url()).hash, '')
    }
    const ready = async () => {
      await page.locator('h1,h2').first().waitFor()
      // The catalogue deliberately displays the loading state.
      await page.locator('.loading:not(.catalogue *)').first().waitFor({ state: 'hidden' })
      await page.evaluate(() => document.fonts.ready)
    }
    const shoot = async (label, { fullPage = false } = {}) => {
      await ready()
      await page.evaluate(
        (all) =>
          Promise.all(
            [...document.images]
              .filter((i) => all || i.getBoundingClientRect().y < innerHeight)
              .map((i) => {
                if (all) i.loading = 'eager'
                return i.decode().catch(() => {})
              }),
          ),
        fullPage,
      )
      const error = page.getByText(
        /Unexpected response|Could not display this page|Page not found|Cannot reach arrtery/,
      )
      assert.equal(await error.count(), 0, label + ' failed to render')
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        label + ' overflows',
      )
      await page.screenshot({ path: picture(label), fullPage, animations: 'disabled' })
    }
    const section = (text) => page.locator('section.panel').filter({ hasText: text }).first()
    const signIn = async (first = false) => {
      await fill('Username', first ? 'Robin' : 'rowan')
      await fill('Password', first ? 'a sentence nobody knows' : 'correct horse battery')
      await button('Sign in')
      await page.getByLabel('Username').waitFor({ state: 'hidden' })
    }
    const create = async () => {
      await fill('Username', 'Robin')
      await fill('Password', 'a sentence nobody knows')
      await button('Create account')
      await see('Library folders')
    }
    const api = async (path) => {
      const res = await context.request.get(base + 'api/' + path)
      assert.ok(res.ok(), path)
      return res.json()
    }
    const add = async (title, year) => {
      await goto('add')
      await fill('Search films', title)
      const link = page.getByRole('link').filter({ hasText: title })
      await (year ? link.filter({ hasText: year }) : link).first().click()
      await button('Add to library')
      await page.waitForURL((url) => /^\/title\/\d+$/.test(url.pathname))
      await ready()
    }
    await page.goto(base + at)
    await run({
      page,
      context,
      base,
      loc,
      button,
      fill,
      see,
      confirm,
      goto,
      ready,
      shoot,
      section,
      signIn,
      create,
      api,
      add,
    })
    assert.deepEqual(failures, [])
    console.log('ok', name)
  } catch (e) {
    // API keys can be shown once. Never include one in a diagnostic screenshot.
    if (!(await page.getByText('Save your key').count()))
      await page.screenshot({ path: picture('failed'), mask: [page.locator('input')] }).catch(() => {})
    throw e
  } finally {
    await context.close()
    processMock?.kill()
  }
}
const screens = [
  '',
  'library',
  'title/14',
  'title/12',
  'title/24',
  'add',
  'find/show/tvmaze%3A900044',
  'activity',
  'requests',
  'questions',
  'recognition',
  'watching',
  'health',
  'settings',
  'settings/connection/2',
  ...[
    'folders',
    'connections',
    'languages',
    'quality',
    'advanced',
    'address',
    'backups',
    'about',
    'dry-run',
    'people',
    'keys',
    'password',
  ].map((k) => 'settings/' + k),
]
async function review({ goto, shoot, page }, prefix) {
  for (const route of screens) {
    await goto(route)
    await shoot(prefix + '-' + (route.replaceAll('/', '-') || 'overview'))
  }
  for (const tab of ['Untracked', 'Upgrades', 'History']) {
    await goto('activity')
    await page.getByRole('tab', { name: tab }).click()
    await shoot(prefix + '-' + tab)
  }
}
async function reviewDesign({ page, goto, shoot, button, see, loc, confirm }, prefix) {
  await see('Recently added')
  assert.equal(await page.locator('a[href*="design-system"]').count(), 0)
  await shoot(prefix + '-home', { fullPage: true })
  const dialog = page.getByRole('dialog')
  async function overlay(label, name) {
    await button(label)
    await dialog.waitFor()
    await shoot(prefix + '-' + name)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  }
  if (prefix.startsWith('phone')) await overlay('Open menu', 'menu')
  await page.keyboard.press('Control+k')
  await dialog.waitFor()
  await dialog.getByRole('searchbox').fill('Salt')
  await see('In your library')
  await shoot(prefix + '-search')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await goto('design-system')
  await see(/Brand and startup/)
  await shoot(prefix + '-design-system', { fullPage: true })
  await page.getByLabel('Jump to section').selectOption({ label: '06 · Tabs, disclosure and overlays' })
  await page.locator('h2 :focus').waitFor()
  await overlay('Edit collection', 'dialog')
  await overlay('Open drawer', 'drawer')
  await overlay('Clear collection', 'confirmation')
  await loc('button', 'Dec 8, 64 minutes').focus()
  await page.getByRole('tooltip').waitFor()
  await shoot(prefix + '-tooltip')
  await page.keyboard.press('Escape')
  await button('Try again')
  await see('Reconnected')
  await button('Save example')
  await see('Saved')
  await button('Load more')
  await see('Noor')
  await confirm('Clear collection')
  await see('0 titles')
  const next = prefix.endsWith('dark') ? 'light' : 'dark'
  await button('Use ' + next + ' theme')
  await page.locator('html[data-theme="' + next + '"]').waitFor()
  await loc('link', 'Back to app').click()
  await see('Recently added')
  assert.equal(await page.locator('html').getAttribute('data-theme'), next)
}
async function examples({ page, goto, button, loc, see, fill, confirm, section, add, base, context }) {
  await see('Recently added')
  const film = loc('link', /Salt and Satellites/)
  assert.equal(await film.getAttribute('href'), '/title/14')
  await film.click()
  await see('Change quality')
  assert.equal(page.url(), base + 'title/14')
  assert.ok((await page.reload())?.ok())
  await see('Change quality')
  assert.equal(await page.title(), 'Salt and Satellites · arrtery')
  await button('Choose release')
  await see('Available releases')
  await page.keyboard.press('Escape')
  await button('Subtitles')
  await see('Search again')
  await page.keyboard.press('Escape')
  await page.goBack()
  await see('Recently added')
  assert.equal(page.url(), base)
  await page.goForward()
  await see('Change quality')
  assert.equal(page.url(), base + 'title/14')
  await page.goBack()
  await see('Recently added')
  await button('Use dark theme')
  await page.reload()
  await loc('button', 'Use light theme').waitFor()
  await page.keyboard.press('Control+k')
  await fill('Search films', 'moth')
  await loc('link', /Moth Department/).click()
  await see('Add to library')
  await add('The Moth Department')
  await see(/Monitoring (all|selected|new) episodes/)
  await goto('library')
  await fill('Filter library', 'moth')
  await loc('link', /The Moth Department/).waitFor()
  await goto('activity')
  await confirm('Cancel download', section('The Lantern Keepers'))
  await page.getByText(/The.Lantern.Keepers.S02E05/).waitFor({ state: 'hidden' })
  await goto('requests')
  await button('Approve', section('Moth Season'))
  await page.getByText(/Moth Season/).waitFor({ state: 'hidden' })
  await goto('settings/quality')
  await page.getByLabel('TV shows resolution').selectOption('4k')
  await button('Save quality')
  await see('Saved')
  await page.reload()
  await see('Save quality')
  assert.equal(await page.getByLabel('TV shows resolution').inputValue(), '4k')
  await goto('settings/dry-run')
  await button('Turn on dry run')
  await see('Dry run is on')
  await confirm('Turn off dry run')
  await see('Dry run is off')
  const changed = page.waitForResponse((r) => r.url().endsWith('/api/questions'))
  await context.request.post(base + 'dev/changed', { data: ['questions'] })
  await changed
  await button('Sign out')
  await see('Sign in')
  await fill('Username', 'Robin')
  await fill('Password', 'wrong')
  await button('Sign in')
  await see('Wrong name or password')
}
async function setup({ page, create, fill, button, see, shoot, confirm, loc }) {
  await shoot('setup-owner')
  await create()
  await shoot('setup-folders')
  await page.getByText('Import from Sonarr, Radarr or Prowlarr').click()
  await fill('Server address', 'http://media.example')
  await fill('Source API key', 'example')
  await button('Read preview')
  await see('Sonarr preview')
  await page.getByText(/Harbour Lights ·/).click()
  await page.getByLabel('Request missing releases').check()
  await page.getByLabel(/SABnzbd ·/).check()
  await fill('Override address', 'http://other.example')
  await fill('Required credential', 'fixture value')
  await page.reload()
  await page.getByText('Import from Sonarr, Radarr or Prowlarr').click()
  await page.getByText(/Harbour Lights ·/).click()
  assert.ok(await page.getByLabel('Request missing releases').isChecked())
  assert.equal(await page.getByLabel('Source API key').inputValue(), '')
  assert.equal(await page.getByLabel('Override address').inputValue(), '')
  assert.equal(await page.getByLabel('Replacement credential').inputValue(), '')
  await page.getByLabel(/SABnzbd ·/).uncheck()
  await page.getByText('Review quality rules').scrollIntoViewIfNeeded()
  await shoot('setup-import')
  const apply = loc('button', 'Apply import')
  assert.ok(await apply.isDisabled())
  await page.getByLabel(/Keep 1 title paused/).check()
  assert.ok(await apply.isEnabled())
  await page.getByLabel(/Use resolution only/).check()
  await page.getByLabel(/Use resolution only/).uncheck()
  assert.ok(await apply.isDisabled())
  await page.getByLabel(/Keep 1 title paused/).check()
  await confirm('Apply import')
  await see(/Import complete/)
  await fill('Films folder', '/media/films')
  await fill('TV shows folder', '/media/tv')
  await button('Save and continue')
  await see('Step 3 of 7')
  await button('Continue')
  await see('Step 4 of 7')
  await button(/^Add Newznab/i)
  await fill('API address', 'http://search.example')
  await fill('API key', 'example')
  await button('Test connection')
  await button('Connect')
  await loc('button', 'Edit').waitFor()
  await button('Continue')
  await see('Step 5 of 7')
  await page.reload()
  await see('Step 5 of 7')
  await button('Continue')
  await see('Step 6 of 7')
  await button('Save and continue')
  await see('Step 7 of 7')
  await button('Finish setup')
  await see('Overview')
  await button('Open menu')
  await loc('link', 'Library').click()
  await see('Filter library')
}
async function interrupted({ loc, see }) {
  // Chromium can retry an interrupted preload before showing the fallback.
  const reload = loc('link', 'reload arrtery')
  if (await reload.isVisible()) await reload.click()
  await see('Recently added')
}
async function basic({ loc }) {
  const plain = loc('link', 'use basic mode')
  await plain.waitFor()
  assert.equal(await plain.getAttribute('href'), '/plain')
}
const examplesOnly = { examples, setup, interrupted, basic }
try {
  if (server) {
    const { scenarios } = await import('./scenarios.mjs')
    for (const name of args.length ? args : ['real']) {
      assert.ok(Object.hasOwn(scenarios, name), name)
      await visit(name, (p) => scenarios[name](p, mock), {
        viewport: name === 'first-half' ? phone : desktop,
      })
    }
  } else {
    for (const name of args.length
      ? args
      : ['examples', 'setup', 'interrupted', 'basic', 'screens', 'design']) {
      if (name === 'screens' || name === 'design') {
        const capture = name === 'design' ? reviewDesign : review
        for (const [device, viewport] of Object.entries({ desktop, phone }))
          for (const colorScheme of ['light', 'dark']) {
            const prefix = device + '-' + colorScheme
            await visit(prefix, (p) => capture(p, prefix), { viewport, colorScheme })
          }
      } else {
        assert.ok(Object.hasOwn(examplesOnly, name), name)
        await visit(
          name,
          examplesOnly[name],
          name === 'setup' ? { fresh: true, viewport: phone, colorScheme: 'dark' } : {},
        )
      }
    }
  }
} finally {
  await browser.close()
}
