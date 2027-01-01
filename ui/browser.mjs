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
  execFileSync('node', [path.join(ui, '../tools/fetch.ts'), 'chrome'], { encoding: 'utf8' }).trim()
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
        'node',
        [
          path.join(ui, 'serve.ts'),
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
    reducedMotion: name === 'first-half' ? 'no-preference' : 'reduce',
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
      root
        .getByLabel(label, { exact: false })
        .and(page.locator(':not(.step-slide[inert] *)'))
        .filter({ visible: true })
        .first()
        .fill(String(value))
    const see = (text, timeout = 20000) =>
      page
        .getByText(text, { exact: typeof text === 'string' })
        .and(page.locator(':not(.step-slide[inert] *)'))
        .filter({ visible: true })
        .first()
        .waitFor({ timeout })
    const confirm = async (label, root) => {
      await button(label, root)
      const warning = page.getByRole('group', { name: label, exact: true })
      const dialog = page.getByRole('dialog', { name: label + '?', exact: true })
      await button(label, warning.or(dialog))
    }
    const goto = async (route) => {
      const response = await page.goto(base + route)
      assert.equal(response?.status(), 200, 'Direct navigation to /' + route)
      await ready()
      assert.equal(new URL(page.url()).hash, '')
    }
    const ready = async () => {
      await page.locator('h1:visible,h2:visible').first().waitFor()
      // The catalogue deliberately displays the loading state.
      await page.locator('.loading:visible:not(.catalogue *)').first().waitFor({ state: 'hidden' })
      await page.evaluate(() => document.fonts.ready)
    }
    const shoot = async (label, { fullPage = false } = {}) => {
      await ready()
      await page.evaluate(
        (all) =>
          Promise.all(
            [...document.images]
              .filter((i) => {
                const r = i.getBoundingClientRect()
                return (
                  (all && i.getClientRects().length) ||
                  (r.width > 0 &&
                    r.height > 0 &&
                    r.bottom > 0 &&
                    r.y < innerHeight &&
                    r.right > 0 &&
                    r.x < innerWidth)
                )
              })
              .map((i) => {
                i.loading = 'eager'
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
      await loc('textbox', 'Username').waitFor({ state: 'hidden' })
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
      await loc('searchbox', 'Search films and shows').fill(title)
      const link = page.getByRole('link').filter({ hasText: title })
      await (year ? link.filter({ hasText: year }) : link).first().click()
      await button('Add to library')
      await page.waitForURL((url) => /^\/title\/\d+$/.test(url.pathname))
      await ready()
    }
    if (name === 'first-half') await page.clock.install()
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
      await page
        .screenshot({
          path: picture(`failed-${name}-${process.pid}`),
          mask: [page.locator('input, .pairing-qr')],
        })
        .catch(() => {})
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
    'tags',
    'languages',
    'quality',
    'naming',
    'advanced',
    'cleanup',
    'address',
    'backups',
    'about',
    'dry-run',
    'people',
    'keys',
    'password',
  ].map((k) => 'settings/' + k),
]
const inspect = (root, name) => root.locator('.inspector > summary').filter({ hasText: name }).first().click()

async function review({ goto, shoot, page, button, base, context, see }, prefix) {
  for (const route of screens) {
    await goto(route)
    if (route === 'health') {
      await page
        .getByRole('link', {
          name: 'Example Index Feed and requests Requests · 0 in the last hour · 0 in the last 24 hours',
          exact: true,
        })
        .waitFor()
    }
    await shoot(prefix + '-' + (route.replaceAll('/', '-') || 'overview'))
  }
  for (const tab of ['Downloads', 'Untracked', 'Upgrades']) {
    await goto('activity')
    await page.getByRole('tab', { name: tab }).click()
    await shoot(prefix + '-' + tab)
  }
  await goto('title/12')
  await page.getByRole('button', { name: 'Edit tags' }).click()
  await page.getByRole('checkbox', { name: 'Family' }).waitFor()
  await shoot(prefix + '-title-tags')
  await goto('settings/tags')
  const family = page.getByRole('button', { name: 'Edit Family' })
  await family.click()
  await button('Delete tag')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('group', { name: 'Delete tag' }).waitFor()
  assert.equal(await dialog.count(), 1)
  await shoot(prefix + '-review-removal')
  await button('Cancel', dialog)
  await dialog.getByRole('button', { name: 'Delete tag' }).and(page.locator(':focus')).waitFor()
  await button('Close', dialog)
  await family.and(page.locator(':focus')).waitFor()

  await goto('settings/folders')
  await button('Swap folders')
  await see(/forget matches/)
  await shoot(prefix + '-folder-swap', { fullPage: true })
  await button('Save folders')
  const review = page.getByRole('dialog', { name: 'Change library folders?' })
  await review.waitFor()
  await shoot(prefix + '-review-folders')
  await button('Cancel', review)
  await review.waitFor({ state: 'hidden' })

  // A second client changes one field while this form has an unsaved edit.
  await goto('settings/quality')
  const url = base + 'api/quality'
  const previous = await context.request.get(url)
  const { films, tv, exclude } = await previous.json()
  const changed = tv.resolution === '4k' ? '1080p' : '4k'
  const picker = page.getByLabel('TV episode resolution')
  await picker.selectOption(changed)
  const saved = await context.request.put(url, {
    data: {
      tv,
      films,
      exclude: { ...exclude, tv: { ...exclude.tv, remux: !exclude.tv.remux } },
      resume_scores: 0,
    },
    headers: { 'X-Arrtery': '1', 'X-Arrtery-Revision': previous.headers()['x-arrtery-revision'] },
  })
  assert.ok(saved.ok())
  await button('Save quality')
  await see(/These settings changed elsewhere/)
  assert.ok(await page.getByRole('button', { name: 'Save quality' }).isDisabled())
  assert.equal(await page.getByRole('button', { name: 'Reload and discard edits' }).count(), 0)
  assert.equal(await picker.inputValue(), changed)
  await shoot(prefix + '-settings-conflict', { fullPage: true })
  await button('Discard edits and reload')
  assert.equal(await picker.inputValue(), tv.resolution)
}
async function reviewActivity({ goto, page, shoot, button, see, fill, loc }, prefix) {
  await page.clock.install()
  await goto('activity')
  await loc('button', /Queued with downloader.*Salt and Satellites/).waitFor()
  await shoot(prefix + '-timeline')
  await button(/Send to downloader.*attempt 2/)
  await see(/POST 503/)
  await shoot(prefix + '-calls')
  await page.route(
    '**/api/history?limit=40',
    async (route) => {
      const response = await route.fetch()
      const data = await response.json()
      data.events.unshift({ ...data.events[0], id: 47, said: 'Another attempt' })
      await route.fulfill({ response, json: data })
    },
    { times: 1 },
  )
  await page.clock.fastForward(16000)
  await see('Show new activity')
  assert.equal(await page.getByText('Another attempt').count(), 0)
  await see(/POST 503/)
  await button('Show new activity')
  await see('Another attempt')
  await button('Previous attempt')
  await see(/Call details have expired/)
  await button('Clear filters')
  await button('Older events')
  await see('Page 2')
  await button('Back to latest')
  await fill('Search activity', 'no matching record')
  await see('No matching activity')
  await button('Clear filters')
  await button('Filters')
  await loc('combobox', /Source/).selectOption('sonarr')
  await loc('button', /Renamed file.*Series #9.*The Lantern Keepers/).waitFor()
  await loc('button', /Send to downloader/).waitFor({ state: 'hidden' })
  await shoot(prefix + '-activity-filters')
  await goto('activity?event=46')
  await see(/POST 503/)
  await page.getByText('Event details', { exact: true }).first().click()
  await button('download:7')
  await loc('button', /Queued with downloader.*Salt and Satellites/).waitFor()
  await loc('button', /Renamed file/).waitFor({ state: 'hidden' })
  assert.equal(new URL(page.url()).searchParams.get('job'), 'download:7')
  await page.goBack()
  await see(/POST 503/)
  await loc('tab', 'Downloads').click()
  await page.getByText('The Lantern Keepers', { exact: true }).first().waitFor()
  assert.equal(await loc('button', 'Cancel download').count(), 0)
  await shoot(prefix + '-activity-downloads')
  await inspect(page, 'The Lantern Keepers')
  await loc('button', 'Cancel download').waitFor()
  await shoot(prefix + '-activity-transfer')
  await page.route('**/api/history?limit=40', (route) => route.abort(), { times: 1 })
  await goto('activity')
  await see(/Cannot reach arrtery/)
  await button('Try again')
  await loc('button', /Queued with downloader.*Salt and Satellites/).waitFor()
  await goto('title/12')
  await shoot(prefix + '-activity-title')
  await loc('link', 'View activity').click()
  await loc('button', /Download imported.*The Lantern Keepers/).waitFor()
  assert.equal(new URL(page.url()).searchParams.get('title'), '12')
}
const setupCard = (page) => page.locator('.step-slide:not([inert])')
const expand = (page, label) => setupCard(page).locator('summary').filter({ hasText: label }).first().click()

async function previewImport({ page, button, fill, see, loc }, app, extra) {
  await loc('radio', 'Import', setupCard(page)).check()
  await button('Import from ' + app, setupCard(page))
  await see('Import from ' + app)
  assert.ok(await loc('button', 'Read preview').isDisabled())
  await fill('Server address', 'http://media.example')
  await fill('Source API key', 'example')
  if (extra) {
    await expand(page, 'More to preview')
    const preview = page.getByLabel(extra)
    assert.equal(await preview.isChecked(), false)
    await preview.check()
  }
  if (app === 'Prowlarr') assert.equal(await page.getByLabel(/Preview activity history/).count(), 0)
  await button('Read preview')
  await see(app + ' preview')
  assert.ok(await page.getByLabel('Server address').isHidden())
}

async function reviewOnly(p) {
  await p.button('Keep selection')
  await p.button('Continue in dry run')
  for (const step of ['Media server', 'Search sites', 'Downloaders']) {
    await p.loc('heading', step).waitFor()
    await p.button('Skip for now')
  }
  await p.loc('heading', 'Video quality').waitFor()
  await p.button('Continue')
  await p.loc('checkbox', 'English').uncheck()
  await p.button('Continue')
  await p.loc('heading', 'Review setup').waitFor()
  assert.ok(await p.loc('button', 'Apply import').isEnabled())
}

async function reviewActivityImport(p, prefix) {
  const { page, button, create, shoot } = p
  await create()
  await previewImport(p, 'Sonarr', /Preview activity history/)
  await button('Edit selection')
  await expand(page, 'Activity history')
  await page.getByLabel('Import activity from all folders').check()
  await page.getByRole('combobox', { name: /Original folder/ }).selectOption('')
  await expand(page, /events available/)
  await page.getByLabel('Import activity from all folders').scrollIntoViewIfNeeded()
  await shoot(prefix + '-activity-import')
  await reviewOnly(p)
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
  const busy = page.locator('.buttons button[aria-busy="true"]')
  assert.ok(await busy.count())
  assert.ok(
    await busy.evaluateAll((buttons) =>
      buttons.every((button) => {
        const style = getComputedStyle(button)
        const spinner = getComputedStyle(button.querySelector('.spin'))
        return (
          style.opacity === '1' &&
          style.color === 'rgba(0, 0, 0, 0)' &&
          spinner.color !== style.backgroundColor &&
          spinner.color !== style.color
        )
      }),
    ),
    'Busy buttons show a spinner instead of overlapping the label',
  )
  await shoot(prefix + '-design-system', { fullPage: true })
  await page.getByLabel('Jump to section').selectOption({ label: '10 · Setup steps' })
  const sample = page.locator('.setup-example')
  await loc('radio', 'Import', sample).check()
  await button('Sonarr', sample)
  await button('Continue', sample)
  await loc('heading', 'Review setup', sample).waitFor()
  await sample.getByText('/media/tv', { exact: true }).waitFor()
  await button('Back', sample)
  await page.getByLabel('Jump to section').selectOption({ label: '08 · Brand and startup' })
  await button('Play Silver Pulse')
  await button('Press play')
  await dialog.locator('.intro-stage[data-phase="running"]').waitFor()
  const canvas = dialog.locator('canvas')
  assert.match(await canvas.getAttribute('data-renderer'), /^web(gpu|gl2)$/)
  assert.equal(await canvas.evaluate((el) => el.width > el.height), prefix.startsWith('desktop'))
  assert.equal(await dialog.locator('video').count(), 0)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await canvas.count(), 0)
  await page.getByLabel('Jump to section').selectOption({ label: '06 · Tabs, disclosure and overlays' })
  await page.locator('h2 :focus').waitFor()
  const disclosure = page.locator('summary').filter({ hasText: 'Playback settings' })
  await disclosure.focus()
  await page.keyboard.press('Space')
  const setting = page.getByText('Play titles in release order.')
  await setting.waitFor()
  const head = await disclosure.boundingBox()
  assert.ok(head.height >= 44)
  assert.ok((await setting.boundingBox()).y >= head.y + head.height + 12)
  await shoot(prefix + '-disclosure')
  await page.keyboard.press('Enter')
  await setting.waitFor({ state: 'hidden' })
  await overlay('Edit collection', 'dialog')
  await overlay('Open drawer', 'drawer')
  await overlay('Clear collection', 'confirmation')
  // The dialog restores focus to its trigger asynchronously after it disappears.
  await loc('button', 'Clear collection').and(page.locator(':focus')).waitFor()
  await loc('button', /2 plays, 64 minutes$/).focus()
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
  await page.getByLabel('Jump to section').selectOption('09')
  await button(/Episode 1, First light/)
  await see('English + 2 more')
  const audio = page.locator('summary').filter({ hasText: 'Audio' })
  await audio.click()
  await see('German')
  await shoot(prefix + '-audio-tracks')
  const next = prefix.endsWith('dark') ? 'light' : 'dark'
  await button('Use ' + next + ' theme')
  await page.locator('html[data-theme="' + next + '"]').waitFor()
  await loc('link', 'Back to app').click()
  await see('Recently added')
  assert.equal(await page.locator('html').getAttribute('data-theme'), next)
}
async function sheets({ page, context, goto, loc, button, shoot }) {
  const dialog = page.getByRole('dialog').last()
  const field = dialog.getByLabel('Collection name')
  const trigger = loc('button', 'Edit collection')
  async function checkSheet() {
    await dialog.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished))
    })
    const box = await dialog.boundingBox()
    const size = page.viewportSize()
    assert.equal(box.width, size.width)
    assert.ok(Math.abs(box.y + box.height - size.height) < 1)
  }

  await goto('design-system')
  await trigger.click()
  await checkSheet()
  assert.equal(await dialog.evaluate((el) => getComputedStyle(el).animationName), 'none')
  await field.fill('Midnight matinee')
  await page.setViewportSize(desktop)
  const wide = await dialog.boundingBox()
  assert.ok(wide.width < desktop.width && Math.abs(wide.y * 2 + wide.height - desktop.height) < 1)
  assert.equal(await field.inputValue(), 'Midnight matinee')
  await page.setViewportSize(phone)
  await checkSheet()
  assert.equal(await field.inputValue(), 'Midnight matinee')
  await button('Save changes', dialog)
  await page.getByText('Midnight matinee', { exact: true }).waitFor()

  // Exercise the actual touch gesture with motion enabled, including release
  // before the dismissal threshold and focus restoration after the exit.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate(() => {
    document.addEventListener('animationstart', (event) => {
      if (event.target.matches('.dialog')) document.body.dataset.motion = event.animationName
    })
  })
  await trigger.click()
  await checkSheet()
  assert.equal(await page.locator('body').getAttribute('data-motion'), 'sheet-in')
  const cdp = await context.newCDPSession(page)
  const grip = await dialog.locator('.sheet-grip').boundingBox()
  const x = grip.x + grip.width / 2,
    y = grip.y + grip.height / 2
  async function drag(distance) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + distance }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await drag(15)
  await checkSheet()
  await drag(120)
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('body').getAttribute('data-motion'), 'sheet-out')
  await page.waitForFunction(() => document.activeElement?.textContent === 'Edit collection')
  await cdp.detach()

  await goto('title/14')
  await button('Video quality')
  await inspect(dialog, '1080p')
  await loc('button', 'Download release').waitFor()
  await checkSheet()
  await page.setViewportSize({ width: phone.height, height: phone.width })
  await checkSheet()
  assert.ok(
    await dialog.evaluate((el) => {
      el.scrollTop = el.scrollHeight
      return (
        el.scrollTop > 0 &&
        el.querySelector('.dialog-head').getBoundingClientRect().top >= el.getBoundingClientRect().top - 1
      )
    }),
  )
  await shoot('phone-landscape-releases')
  await button('Download release', dialog)
  const warning = dialog.getByRole('group', { name: 'Download release' })
  await warning.waitFor()
  assert.equal(await page.getByRole('dialog').count(), 1)
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel')
  await checkSheet()
  await button('Cancel', warning)
  await loc('button', 'Download release', dialog).and(page.locator(':focus')).waitFor()
  await page.getByRole('dialog', { name: 'Available releases' }).waitFor()
  await button('Close', dialog)
  await dialog.waitFor({ state: 'hidden' })
}

async function library({ page, loc, goto, button, see, shoot }) {
  await page.clock.install()
  await page.setViewportSize({ width: 320, height: 640 })
  await goto('library')
  const title = loc('searchbox', 'Filter by title')
  const type = loc('combobox', 'Type')
  const status = loc('combobox', 'Status')
  const sort = loc('combobox', 'Sort by')
  const toggle = loc('button', 'Filter & sort')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await status.count(), 0)
  await toggle.click()
  await sort.selectOption('added')
  await status.selectOption('suspect')
  await see('1 title · 1 with files')
  for (const width of [320, 390, 680, 801, 1041, 1152, 1280]) {
    await page.setViewportSize({ width, height: 680 })
    for (const control of [status, sort]) {
      const room = await control.evaluate((select) => {
        const style = getComputedStyle(select)
        const context = document.createElement('canvas').getContext('2d')
        context.font = style.font
        const text = context.measureText(select.selectedOptions[0].text).width
        return select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - text
      })
      assert.ok(room >= -1, 'Selected option clipped at ' + width + 'px')
    }
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  for (const width of [320, 801]) {
    await page.setViewportSize({ width, height: 844 })
    await see('File unavailable · Recently added first')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.evaluate(() => document.documentElement.style.removeProperty('font-size'))
  await page.setViewportSize(phone)
  await toggle.click()
  await see('File unavailable · Recently added first')
  await button('Clear filters')
  await title.and(page.locator(':focus')).waitFor()
  await toggle.click()
  assert.equal(await sort.inputValue(), 'added')
  assert.equal(await status.inputValue(), '')
  await type.selectOption('show')
  await loc('link', /The Night Gardeners/).waitFor()
  await toggle.click()
  await see('TV shows · Recently added first')
  await shoot('phone-library-filtered')

  // Back should return to this visit, including a deep scroll position.
  const card = loc('link', /Paper Harbour/)
  await card.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => scrollY)
  assert.ok(before > 0)
  await card.click()
  await loc('heading', 'Paper Harbour').waitFor()
  await page.goBack()
  await see('TV shows · Recently added first')
  await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, before)
  await button('Clear filters')
  await title.fill('Moth Department')
  await see('No matching titles')
  await button('Search catalogues')
  const dialog = loc('dialog', 'Search catalogues')
  assert.equal(await dialog.getByRole('searchbox').inputValue(), 'Moth Department')
  await loc('link', /The Moth Department/, dialog).click()
  await see('Add to library')
  // The results cache can expire while someone reads about a show.
  await page.clock.fastForward(6 * 60 * 1000)
  await page.goBack()
  await see('No matching titles')
  assert.equal(await title.inputValue(), 'Moth Department')
  assert.equal(new URL(page.url()).search, '')

  await page.route('**/api/titles?words=zzz*', (route) => route.abort(), { times: 1 })
  await title.fill('zzz')
  await loc('button', 'Try again').waitFor()
  await button('Clear filters')
  await loc('link', /The Lantern Keepers/).waitFor()
  assert.equal(await title.inputValue(), '')
  await goto('library')
  await toggle.click()
  assert.equal(await sort.inputValue(), '')

  await page.route('**/api/titles?page=2', (route) => route.abort(), { times: 1 })
  const next = page.getByRole('button', { name: 'Next page', exact: true })
  assert.equal(await next.count(), 2)
  const checkPagers = async () => {
    const pagers = page.getByRole('navigation', { name: 'Library pages' })
    assert.equal(await pagers.count(), 2)
    for (const pager of await pagers.all()) {
      assert.ok(
        await pager.evaluate((el) => {
          const top = el.firstElementChild.getBoundingClientRect().top
          return el.scrollWidth <= el.clientWidth && el.lastElementChild.getBoundingClientRect().top === top
        }),
        'Keep pagination on one line',
      )
    }
  }
  await checkPagers()
  await next.last().click()
  await see(/Cannot reach arrtery/)
  const retry = page.waitForResponse('**/api/titles?page=2')
  await button('Try again')
  assert.ok((await retry).ok())
  await loc('link', /Moth Season/).waitFor()
  assert.equal(await loc('link', /Salt and Satellites/).count(), 0)
  assert.ok(await next.first().isDisabled())
  await loc('button', 'Page 1 of 2').first().click()
  await loc('link', /Salt and Satellites/).waitFor()
  await next.first().click()
  await loc('link', /Moth Season/).click()
  await loc('heading', 'Moth Season').waitFor()
  await page.goBack()
  await loc('link', /Moth Season/).waitFor()
  assert.equal(await loc('button', 'Page 2 of 2').getAttribute('aria-current'), 'page')
  await shoot('phone-library-page-2')

  // On Back, wait for the saved tag instead of showing unrelated titles.
  const tags = loc('combobox', 'Tags')
  await tags.selectOption({ label: 'Weekend' })
  await see('1 title · 1 with files')
  await loc('link', /The Lantern Keepers/).click()
  await loc('heading', 'The Lantern Keepers').waitFor()
  await page.clock.fastForward(6 * 60 * 1000)
  await page.route('**/api/tags', (route) => route.abort(), { times: 1 })
  await page.goBack()
  await see(/Couldn’t load tags/)
  assert.equal(await loc('link', /Salt and Satellites/).count(), 0)
  assert.ok(await loc('button', 'Clear filters').isEnabled())
  await button('Retry tags')
  await see('1 title · 1 with files')
  assert.equal(await tags.inputValue(), '1')

  // The same controls must also fit a library with hundreds of pages.
  await page.route('**/api/titles?*', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    await route.fulfill({ response, json: { ...data, total: 11220, pages: 187 } })
  })
  await page.setViewportSize({ width: 320, height: 640 })
  await goto('library')
  await button('Page 187 of 187')
  await loc('button', 'Previous page').waitFor()
  await button('Previous page')
  await page.locator('[aria-current="page"][aria-label="Page 186 of 187"]').first().waitFor()
  await checkPagers()
  await page.setViewportSize(desktop)
  await checkPagers()
}

async function titleSearch({ page, context, base, goto, loc, see, button, section, shoot, api, signIn }) {
  await goto('library')
  await page.keyboard.press('Control+k')
  const dialog = loc('dialog', 'Search')
  const input = dialog.getByRole('searchbox')
  await dialog.getByText('Recently added').waitFor()
  const fieldTop = (await input.boundingBox()).y
  await input.fill('moth')
  const local = loc('link', /Moth Season.*Film.*2026.*Wanted/, dialog)
  const external = loc('link', /Moth Department.*TV show.*2025.*Add/, dialog)
  await external.waitFor()
  await local.waitFor()
  assert.equal(await dialog.getByRole('link', { name: /Moth Season/ }).count(), 1)
  assert.equal((await input.boundingBox()).y, fieldTop)
  await page.keyboard.press('ArrowDown')
  await local.and(page.locator(':focus')).waitFor()
  await page.keyboard.press('ArrowDown')
  await external.and(page.locator(':focus')).waitFor()
  await page.keyboard.press('ArrowUp')
  await local.and(page.locator(':focus')).waitFor()
  await page.keyboard.press('ArrowUp')
  await input.and(page.locator(':focus')).waitFor()

  const sample = await api('titles')
  let attempts = 0
  await page.route('**/api/titles?words=pages*', (route) => {
    const more = new URL(route.request().url()).searchParams.get('page') === '2'
    if (more && ++attempts === 1) return route.abort()
    return route.fulfill({
      json: {
        ...sample,
        total: 8,
        next: more ? null : 2,
        titles: more ? sample.titles.slice(7, 8) : sample.titles.slice(0, 7),
      },
    })
  })
  await input.fill('pages')
  await dialog.getByText('7 results loaded').waitFor()
  await loc('button', 'Show more library matches', dialog).press('Enter')
  await dialog.getByRole('link').nth(6).and(page.locator(':focus')).waitFor()
  await button('Load more', dialog)
  await dialog.getByText(/Cannot reach arrtery/).waitFor()
  await button('Try again', dialog)
  await dialog.getByText('8 results loaded').waitFor()
  assert.equal(attempts, 2)

  await page.setViewportSize({ width: 320, height: 568 })
  await input.fill('letters')
  await loc('link', /The Unreasonably Long/, dialog).waitFor()
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await shoot('phone-long-titles')

  // Enlarged text must leave enough room to read and focus a complete result.
  await page.setViewportSize({ width: 568, height: 320 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '150%'))
  await page.keyboard.press('ArrowDown')
  const first = dialog.getByRole('link').first()
  await first.and(page.locator(':focus')).waitFor()
  assert.ok(
    await first.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return (
        box.top >= document.querySelector('.dialog-head').getBoundingClientRect().bottom &&
        box.bottom <= innerHeight
      )
    }),
  )
  await page.setViewportSize({ width: 320, height: 844 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  const long = loc('link', /The Unreasonably Long/, dialog)
  await long.focus()
  assert.ok((await long.boundingBox()).height < 500)
  await page.evaluate(() => document.documentElement.style.removeProperty('font-size'))
  await input.focus()

  // A library error must not turn into a false empty state when the catalogue answers first.
  await page.route('**/api/titles?words=zzz', (route) => route.abort(), { times: 1 })
  await input.fill('zzz')
  await dialog.getByText(/Library search failed/).waitFor()
  assert.equal(await dialog.getByText('No matches', { exact: true }).count(), 0)
  await button('Try again', dialog)
  await dialog.getByText('No matches', { exact: true }).last().waitFor()
  await page.keyboard.press('Escape')

  // A failed poll keeps the previous reply in the cache. Stop announcing that search as in progress.
  await goto('add')
  let polls = 0
  await page.route(
    '**/api/find?words=Salt',
    (route) =>
      ++polls === 1 ? route.fulfill({ json: { looking: true, found: [], problem: null } }) : route.abort(),
    { times: 2 },
  )
  const add = loc('searchbox', 'Search films and shows')
  await add.fill('Salt')
  await see('Searching catalogues…')
  await see(/Catalogue search failed/)
  assert.equal(await page.getByText('Searching catalogues…').count(), 0)
  await button('Try again')
  await loc('link', /Salt and Satellites/).click()
  await loc('heading', 'Salt and Satellites').waitFor()
  await page.goBack()
  assert.equal(await add.inputValue(), 'Salt')
  await page.route(
    '**/api/find?words=Moth',
    (route) =>
      route.fulfill({
        json: { looking: false, found: [], problem: { cause: 'offline', said: 'Try later.', until: null } },
      }),
    { times: 1 },
  )
  await add.fill('Moth')
  await button('Try again')
  await loc('button', 'Retrying…').waitFor()
  await loc('link', /The Moth Department/).waitFor()
  await add.fill('鯨'.repeat(67))
  await see('Shorten the title to search catalogues.')
  assert.equal(await add.getAttribute('aria-invalid'), 'true')
  assert.equal(await loc('link', /Salt and Satellites/).count(), 0)

  // Signing out in another tab invalidates state without a local logout or a failed request.
  await context.request.delete(base + 'api/session', { headers: { 'X-Arrtery': '1' } })
  await context.request.post(base + 'dev/changed', { data: ['state'] })
  await signIn()
  assert.equal(await add.inputValue(), '')

  await goto('activity?view=untracked')
  await page.route('**/api/find?*', (route) => route.abort())
  await inspect(page, 'Low Tide Radio')
  await button('Match manually', section(/Low.Tide.Radio/))
  const match = loc('dialog', 'Match download')
  await match.getByText(/Catalogue search failed/).waitFor()
  await match.getByRole('searchbox').fill('Tide')
  await button(/Low Tide Radio.*Select/, match)
  await loc('button', 'Import episodes', match).waitFor()
  await button('Change title', match)
  await match.getByRole('searchbox').and(page.locator(':focus')).waitFor()
  assert.equal(await match.getByRole('searchbox').inputValue(), 'Tide')
  assert.equal(await loc('button', 'Import episodes', match).count(), 0)
  await page.keyboard.press('Escape')
  await match.waitFor({ state: 'hidden' })
  await button('Match manually', section(/Low.Tide.Radio/))
  assert.equal(await match.getByRole('searchbox').inputValue(), 'Low Tide Radio')
  await match.getByRole('searchbox').fill('Salt')
  await button(/Salt and Satellites.*Select/, match)
  const pending = Promise.withResolvers()
  await page.route('**/api/untracked-downloads/*', async (route) => {
    await pending.promise
    await route.fulfill({ status: 409, json: { error: { code: 'failed', said: 'Import failed.' } } })
  })
  const started = page.waitForRequest('**/api/untracked-downloads/*')
  await button('Import film', match)
  await started
  await page.keyboard.press('Escape')
  await match.waitFor({ state: 'hidden' })
  pending.resolve()
  await section(/Low.Tide.Radio/)
    .getByText('Import failed.')
    .waitFor()
}

async function inspectors({ page, goto, loc, see, button, api, shoot }) {
  const dialog = page.getByRole('dialog')
  const row = (text) =>
    page
      .locator('.inspector')
      .filter({ has: page.locator('summary').filter({ hasText: text }) })
      .first()
  await goto('activity?view=untracked')
  const first = row('Low Tide Radio')
  const heading = first.locator('summary')
  await row('backup-photos-2019').scrollIntoViewIfNeeded()
  assert.ok(await heading.evaluate((el) => el.getBoundingClientRect().top >= 0))
  assert.equal(await first.getByRole('button').count(), 0)
  assert.equal(await heading.locator('a,button').count(), 0)
  assert.ok(
    await first
      .getByText(/WEB.H264/)
      .first()
      .isHidden(),
  )
  await heading.press('Enter')
  await loc('button', 'Import file', first).waitFor()
  await loc('link', 'Low Tide Radio', first).waitFor()
  await shoot('inspect-untracked')
  await button('Ignore download', first)
  await button('Cancel', dialog)
  await dialog.waitFor({ state: 'hidden' })
  assert.equal((await api('untracked-downloads')).untracked_downloads.length, 3)
  await heading.press('Space')
  assert.ok(await loc('button', 'Import file', first).isHidden())
  await row('Nine Quiet Miles').locator('summary').tap()
  assert.equal(await loc('button', 'Import file').count(), 0)
  await button('Match manually')
  await dialog.getByRole('searchbox').fill('Lantern')
  await button(/The Lantern Keepers.*Select/, dialog)
  await dialog.getByRole('checkbox', { name: /Return Passage/ }).check()
  const submit = loc('button', 'Import episodes', dialog)
  assert.ok(
    await submit.evaluate((button) => {
      const bounds = button.closest('[role=dialog]').getBoundingClientRect()
      const footer = button.parentElement.getBoundingClientRect()
      return (
        Math.abs(footer.bottom - bounds.bottom) < 2 && button.getBoundingClientRect().bottom <= innerHeight
      )
    }),
    'no episodes show underneath the pinned submit button',
  )
  const seasons = loc('combobox', 'Season', dialog)
  await seasons.selectOption({ label: 'Season 1' })
  await dialog.getByRole('checkbox', { name: /A Light Left On/ }).check()
  await seasons.selectOption({ label: 'Season 2' })
  await loc('button', /Remove .*A Light Left On/, dialog).waitFor()
  assert.ok(await dialog.getByRole('checkbox', { name: /Return Passage/ }).isChecked())
  const request = page.waitForRequest('**/api/untracked-downloads/*')
  await button('Import episodes', dialog)
  assert.deepEqual((await request).postDataJSON(), { do: 'file', units: [1210, 1200] })
  await dialog.waitFor({ state: 'hidden' })
  assert.equal((await api('untracked-downloads')).untracked_downloads.length, 2)

  await page.route('**/api/untracked-downloads', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    const copy = data.untracked_downloads.find((item) => item.title)
    data.untracked_downloads.push(
      { ...copy, id: 'same-source', name: 'Low.Tide.Radio.S03E01.1080p.WEB.AV1' },
      { ...copy, id: 'other-source', name: 'Low.Tide.Radio.S03E01.720p', downloader: 'Second client' },
    )
    await route.fulfill({ response, json: data })
  })
  await goto('activity?view=untracked')
  const copies = page.locator('summary').filter({ hasText: 'Low Tide Radio' })
  await copies.filter({ hasText: 'AV1' }).waitFor()
  assert.equal(await copies.count(), 3)
  assert.equal(await copies.filter({ hasText: 'SABnzbd' }).count(), 2)
  assert.equal(await copies.filter({ hasText: 'Second client' }).filter({ hasText: '720p' }).count(), 0)
  await page.unroute('**/api/untracked-downloads')

  await goto('questions')
  const question = row('Kitchen for Strangers')
  assert.equal(await loc('button', 'Choose episodes', question).count(), 0)
  await page.route('**/api/downloads', async (route) => {
    const response = await route.fetch()
    const downloads = await response.json()
    downloads.now[0].question = 'e38-f5120'
    await route.fulfill({ response, json: downloads })
  })
  await goto('activity?view=downloads')
  await loc('link', 'Answer question').click()
  await loc('button', 'Choose episodes', question).waitFor()
  assert.ok(
    await page
      .locator('.inspector')
      .first()
      .evaluate((el) => el.open && el.textContent.includes('Kitchen for Strangers')),
  )
  await page.unroute('**/api/downloads')
  await button('Choose episodes', question)
  const choice = dialog.getByRole('checkbox', { name: /The Long Table/ })
  await choice.check()
  await page.route('**/api/reviews', (route) =>
    route.fulfill({
      json: {
        changes: [],
        deferred: [],
        effects: [{ kind: 'match', said: 'Review the selected episodes.' }],
        review: { id: 'episode-review', expires_in_s: 300 },
      },
    }),
  )
  const answers = []
  page.on('request', (req) => {
    if (req.url().endsWith('/api/questions/e38-f5120')) answers.push(req)
  })
  await button('Match episodes', dialog)
  const review = loc('group', 'Apply answer', dialog)
  await review.waitFor()
  assert.equal(await dialog.count(), 1)
  await button('Cancel', review)
  await loc('button', 'Match episodes', dialog).and(page.locator(':focus')).waitFor()
  assert.equal(answers.length, 0)
  assert.ok(await choice.isChecked())
  await dialog.getByRole('checkbox', { name: /Table for Nobody/ }).check()
  await button('Match episodes', dialog)
  await button('Apply answer', review)
  await question.waitFor({ state: 'detached' })
  assert.equal(answers.length, 1)
  assert.deepEqual(answers[0].postDataJSON(), { units: [2705, 2406] })
  assert.equal(answers[0].headers()['x-arrtery-review'], 'episode-review')
  await page.unroute('**/api/reviews')

  await goto('title/24')
  const group = row('Match season 2')
  await group.locator('summary').tap()
  await button(/A Word Before Dinner/, group)
  assert.ok(await loc('button', 'Match episodes', dialog).isDisabled())
  assert.equal(await dialog.getByRole('checkbox').count(), 2)
  assert.equal(await dialog.getByRole('checkbox', { checked: true }).count(), 0)
  await dialog.getByText('File options').click()
  await loc('button', 'Mark unlisted', dialog).waitFor()
  await button('Ignore video', dialog)
  await button('Cancel', loc('group', 'Ignore video', dialog))
  await page.keyboard.press('Escape')

  await button(/Salt & Smoke/, group)
  const suggestion = loc('region', 'Suggested match', dialog)
  await suggestion.getByText('Salt and Smoke').waitFor()
  await suggestion.getByText('S02E01').waitFor()
  assert.equal(await dialog.getByRole('checkbox').count(), 0)
  await shoot('episode-suggestion')
  await button('Change', dialog)
  assert.ok(await loc('button', 'Match episodes', dialog).isDisabled())
  await dialog.getByRole('checkbox', { name: /The First Table/ }).check()
  await page.keyboard.press('Escape')
  await button(/Salt & Smoke/, group)
  await suggestion.waitFor()
  const accepted = page.waitForRequest('**/api/titles/24/match')
  await button('Confirm match', dialog)
  assert.deepEqual((await accepted).postDataJSON(), {
    name: 'Kitchen for Strangers/Season 02/Kitchen for Strangers - S02E02 - Salt & Smoke.mkv',
    units: [2420],
  })
  await dialog.waitFor({ state: 'hidden' })
  await goto('settings/people')
  assert.equal(await loc('button', 'Always approve').count(), 0)
  await inspect(page, 'Noor')
  assert.equal(await page.getByRole('combobox', { name: 'Merge with' }).count(), 1)
  await loc('combobox', 'Merge with').selectOption({ index: 1 })
  await button('Merge people')
  await button('Cancel', dialog)
  await see('Noor')
  await goto('settings/keys')
  const keys = await api('keys')
  await see('Music only · #4')
  assert.equal(await loc('button', 'Revoke key').count(), 0)
  await inspect(page, 'Kitchen screen')
  await button('Revoke key')
  await button('Cancel', dialog)
  assert.deepEqual(await api('keys'), keys)
}

async function episodeMatching({ page, goto, loc, button, shoot }) {
  // Both halves of a double episode are deep in a season, behind many other seasons.
  const name = 'Kitchen for Strangers/Season 02/Kitchen for Strangers - S02E198-E199.mkv'
  await page.route('**/api/titles/24', async (route) => {
    const response = await route.fetch()
    const title = await response.json()
    const season = title.seasons[0]
    const extra = Array.from({ length: 200 }, (_, i) => ({
      ...season.units[0],
      id: 5000 + i,
      episode: 9 + i,
      title: 'Dinner ' + (9 + i),
    }))
    season.units.push(...extra)
    season.of = season.units.length
    title.seasons.unshift(
      ...Array.from({ length: 15 }, (_, i) => ({
        number: 17 - i,
        here: 0,
        of: 1,
        units: [{ ...season.units[0], id: 6000 + i }],
      })),
    )
    const video = title.unsure[0].videos[0]
    video.name = name
    video.could_be = extra.map((u) => ({
      unit: u.id,
      label: 'Season 2, episode ' + u.episode,
      title: u.title,
      here: false,
    }))
    video.likely = video.could_be.slice(188, 190)
    await route.fulfill({ response, json: title })
  })
  await goto('title/24')
  await page.locator('summary').filter({ hasText: 'Match season 2' }).click()
  await button(/S02E198-E199/)
  const dialog = page.getByRole('dialog')
  const confirm = loc('button', 'Confirm match', dialog)
  for (const viewport of [desktop, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport)
    await confirm.waitFor()
    for (const text of ['S02E197', 'S02E198', 'Dinner 197', 'Dinner 198'])
      await dialog.getByText(text, { exact: true }).waitFor()
    assert.equal(await dialog.getByRole('checkbox').count(), 0)
    assert.ok(
      await dialog.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth),
    )
    await shoot('episode-double-' + viewport.width)
  }
  await button('Change', dialog)
  assert.equal(await dialog.getByRole('checkbox').count(), 3)
  await button('Back to suggestion', dialog)
  const request = page.waitForRequest('**/api/titles/24/match')
  await confirm.click()
  assert.deepEqual((await request).postDataJSON(), { name, units: [5188, 5189] })
  await dialog.waitFor({ state: 'hidden' })

  await page.setViewportSize(desktop)
  await button(/Salt & Smoke/)
  await button('Change', dialog)
  await button('Browse all episodes', dialog)
  const search = loc('searchbox', 'Search episodes', dialog)
  assert.equal(await dialog.getByRole('checkbox').count(), 20)
  await button('Show more episodes', dialog)
  assert.equal(await dialog.getByRole('checkbox').count(), 40)
  await search.fill('s2e197')
  assert.equal(await dialog.getByRole('checkbox').count(), 1)
  await dialog.getByRole('checkbox', { name: /Dinner 197/ }).check()
  await button('Show possible matches', dialog)
  await loc('button', /Remove S02E197/, dialog).waitFor()
  await button('Browse all episodes', dialog)
  await search.fill('no episode with this name')
  await dialog.getByText('No matching episodes').waitFor()
  await loc('button', /Remove S02E197/, dialog).click()
  assert.ok(await loc('button', 'Match episodes', dialog).isDisabled())
  await search.fill('Bread')
  await dialog.getByRole('checkbox', { name: /Bread for the Bride/ }).check()
  const corrected = page.waitForRequest('**/api/titles/24/match')
  await button('Match 1 episode', dialog)
  assert.deepEqual((await corrected).postDataJSON().units, [2413])
  await dialog.waitFor({ state: 'hidden' })
}

async function titleActions({ page, goto, loc, see, button }) {
  // A provider can identify a show before it has published any seasons.
  await page.route('**/api/find/show/*', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), seasons: [] } })
  })
  await goto('find/show/tvmaze%3A900044')
  const monitor = loc('combobox', 'Monitor')
  await monitor.waitFor()
  assert.equal(await monitor.getByRole('option', { name: 'One season' }).count(), 0)
  await monitor.selectOption('new')
  assert.ok(await loc('button', 'Add to library').isEnabled())

  await goto('title/12')
  await page.route('**/api/reviews', (route) => {
    const proposal = route.request().postDataJSON()
    if (proposal.operation !== 'POST titles/:id/monitor') return route.continue()
    return route.fulfill({
      json: {
        review: { id: 'example-review', expires_in_s: 300 },
        effects: [
          {
            kind: 'monitor',
            from: 'all',
            title: 12,
            to: proposal.input,
            replaces_import: false,
            affected_requests: [1, 2],
            asked_by: ['Sam'],
          },
        ],
        changes: [],
        deferred: [],
      },
    })
  })
  await page.locator('summary').filter({ hasText: 'Monitoring' }).first().click()
  for (const [action, title] of [
    ['Stop monitoring', 'Stop monitoring?'],
    ['Monitor new episodes', 'Change monitoring?'],
  ]) {
    await button(action)
    const dialog = loc('dialog', title)
    await dialog.getByText(/declines pending and approved requests from Sam/).waitFor()
    assert.equal(await dialog.getByText('Affected requests').isVisible(), false)
    await dialog.locator('summary').filter({ hasText: 'Monitoring details' }).click()
    await dialog.getByText('Affected requests').waitFor()
    await button('Cancel', dialog)
    await dialog.waitFor({ state: 'hidden' })
  }
  await page.locator('summary').filter({ hasText: 'Remove title' }).click()
  for (const [files, label, outcome] of [
    ['bin', 'Move videos to bin', 'Moved to the bin'],
    ['delete', 'Delete videos permanently', 'Permanently deleted'],
  ]) {
    await page.route(
      '**/api/titles/12?files=' + files + '*',
      (route) =>
        route.fulfill({
          status: 409,
          json: {
            error: {
              code: 'partial',
              said: 'One video was removed from the library folder.',
              details: { title: 12, videos: [34], subtitles: [], removed_title: false },
            },
          },
        }),
      { times: 1 },
    )
    await button(label)
    const dialog = loc('dialog', label + '?')
    await dialog.getByText(/The Lantern Keepers.*Separate subtitle files stay in place/).waitFor()
    await button(label, dialog)
    await see(new RegExp(outcome + ' · video 34'))
  }
}

async function navigation({ page, goto, loc, see, button }) {
  const focused = (target) => target.and(page.locator(':focus')).waitFor()
  const main = page.getByRole('main')
  await see('Recently added')
  await page.keyboard.press('Tab')
  await focused(loc('link', 'Skip to content'))
  await page.keyboard.press('Enter')
  await focused(main)
  await page.keyboard.press('Tab')
  assert.ok(await main.locator(':focus').count())
  const next = loc('button', 'Next titles')
  const previous = loc('button', 'Previous titles')
  assert.equal(await next.count(), 0)
  await page.setViewportSize({ width: 940, height: 900 })
  await next.click()
  await next.and(page.locator('[aria-disabled="true"]')).waitFor()
  const last = loc('link', /The Lantern Keepers.*Season 2, episode 4/)
  assert.ok(await last.evaluate((a) => a.getBoundingClientRect().right <= innerWidth))
  await previous.focus()
  await page.keyboard.press('Enter')
  await previous.and(page.locator('[aria-disabled="true"]')).waitFor()
  await page.setViewportSize(desktop)
  await next.waitFor({ state: 'hidden' })
  await goto('library')
  const field = loc('searchbox', 'Filter by title')
  await field.focus()
  await page.keyboard.press('Control+k')
  const search = loc('dialog', 'Search').getByRole('searchbox')
  await focused(search)
  await page.keyboard.press('Escape')
  await focused(field)
  await page.keyboard.press('Control+k')
  await search.fill('Salt')
  await loc('link', /Salt and Satellites/, loc('dialog', 'Search')).click()
  await loc('heading', 'Salt and Satellites').waitFor()
  await focused(main)
  await loc('link', 'Add title').click()
  await focused(loc('searchbox', 'Search films and shows'))
  await page.setViewportSize(phone)
  await button('Open menu')
  await loc('link', 'Library').click()
  await focused(main)
  await field.waitFor()
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  for (const width of [320, 801]) {
    await page.setViewportSize({ width, height: 844 })
    const banner = page.getByRole('banner')
    assert.ok(await banner.evaluate((el) => el.scrollWidth <= el.clientWidth))
    assert.ok((await loc('button', 'Search films and shows', banner).boundingBox()).width >= 44)
  }
}

async function examples({ page, goto, button, loc, see, fill, confirm, section, add, base, context }) {
  await see('Recently added')
  const film = loc('link', /Salt and Satellites/)
  assert.equal(await film.getAttribute('href'), '/title/14')
  await film.click()
  await loc('button', 'Change quality').waitFor()
  assert.equal(page.url(), base + 'title/14')
  assert.ok((await page.reload())?.ok())
  await loc('button', 'Change quality').waitFor()
  assert.equal(await page.title(), 'Salt and Satellites · arrtery')
  await button('Video quality')
  await see('Available releases')
  await page.keyboard.press('Escape')
  await button('Subtitles')
  await see('Search again')
  await page.keyboard.press('Escape')
  await page.goBack()
  await see('Recently added')
  assert.equal(page.url(), base)
  await page.goForward()
  await loc('button', 'Change quality').waitFor()
  assert.equal(page.url(), base + 'title/14')
  await page.goBack()
  await see('Recently added')
  await button('Use dark theme')
  await loc('button', 'Use light theme').waitFor()
  await page.reload()
  await loc('button', 'Use light theme').waitFor()
  await page.keyboard.press('Control+k')
  await loc('searchbox', 'Search films and shows').fill('moth')
  await loc('link', /Moth Department/).click()
  await see('Add to library')
  // The search finished before its first reply arrived. No more change events will follow.
  let searches = 0
  await page.route('**/api/find?*', (route) => {
    searches++
    if (searches === 1) return route.fulfill({ json: { looking: true, found: [], problem: null } })
    return route.continue()
  })
  await add('The Moth Department')
  assert.equal(searches, 2)
  await page
    .locator('summary')
    .filter({ hasText: /Monitoring.*(All|Selected|New) episodes/ })
    .waitFor()
  await goto('library')
  await fill('Filter by title', 'blue comet')
  await see('No matching titles')
  await button('Clear filters')
  assert.equal(await page.getByLabel('Filter by title').inputValue(), '')
  await loc('link', /The Moth Department/).waitFor()
  await fill('Filter by title', 'moth')
  await loc('link', /The Moth Department/).waitFor()
  await goto('activity')
  await loc('tab', 'Downloads').click()
  const transfer = page.locator('.inspector').filter({ hasText: 'The Lantern Keepers' })
  await transfer.locator('summary').click()
  await confirm('Cancel download', transfer)
  await transfer.waitFor({ state: 'detached' })
  await goto('requests')
  await inspect(page, 'Moth Season')
  await button('Approve')
  await page.getByText(/Moth Season/).waitFor({ state: 'hidden' })
  await goto('settings/quality')
  await page.getByLabel('TV episode resolution').selectOption('4k')
  await button('Save quality')
  await see('Saved')
  await page.reload()
  await see('Save quality')
  assert.equal(await page.getByLabel('TV episode resolution').inputValue(), '4k')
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
  await see('Wrong username or password')
}
async function seasons({ page, goto, button, loc, see, shoot }, prefix) {
  const narrow = prefix.startsWith('phone')
  await page.route('**/api/titles/12', async (route) => {
    const response = await route.fetch()
    const title = await response.json()
    const [missing, offline] = title.seasons[0].units
    Object.assign(missing, { status: 'suspect', said: 'File not found on the last scan' })
    Object.assign(offline, { status: 'suspect', said: 'Folder unavailable', folder_unavailable: true })
    title.seasons[1].units[0].title = 'OneVeryLongEpisodeTitle'.repeat(6)
    await route.fulfill({ response, json: title })
  })
  await goto('title/12')
  const season = loc('region', 'Season 2')
  const monitor = loc('switch', 'Monitor season 2')
  const first = loc('button', /Episode 1, Return Passage, File not found/)
  const second = loc('button', /Episode 2, Salt in the Lens, Folder unavailable/)
  const third = loc('button', /Episode 3, The Inspector/)
  const overview = loc('group', 'Episodes', season)
  const detail = season.locator('.episode-detail')
  await first.waitFor()
  assert.equal(await monitor.isChecked(), true)
  await see('2 of 8 available')
  const showSeason = () => season.evaluate((s) => s.scrollIntoView({ block: 'start' }))
  await showSeason()
  await shoot(prefix + '-season-list')
  assert.equal(await detail.isVisible(), !narrow)
  await first.click()
  await see(/Check whether it was moved or renamed/)
  await see('Watched by')
  assert.equal(await overview.isVisible(), !narrow)
  if (narrow) {
    assert.ok(await loc('button', 'Previous episode').isDisabled())
    await button('Next episode')
    await see(/Check that the drive is connected/)
    await button('Previous episode')
    await see(/Check whether it was moved or renamed/)
    await button('Episodes')
    await first.and(page.locator(':focus')).waitFor()
  }
  await second.click()
  await see(/Check that the drive is connected/)
  if (narrow) await button('Episodes')
  await third.click()
  await loc('heading', 'The Inspector', season).waitFor()
  await showSeason()
  await shoot(prefix + '-seasons')
  if (!narrow) {
    assert.equal(await third.getAttribute('aria-current'), 'true')
    const list = await overview.boundingBox()
    const pane = await detail.boundingBox()
    assert.ok(list.x + list.width <= pane.x && list.y === pane.y)
  }
  await see('English, Dutch')
  const file = season.getByText('Video file', { exact: true })
  const change = loc('button', 'Change episode', season)
  await change.waitFor()
  await file.click()
  await change.waitFor({ state: 'hidden' })
  await file.click()
  await change.click()
  await loc('dialog', 'Select episodes').waitFor()
  await page.keyboard.press('Escape')
  await season.getByTitle('Show full folder path').click()
  const folder = '/media/tv/The Lantern Keepers (2024)/Season 02/'
  await see(folder)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (path) => (window.copied = path) } })
  })
  await button('Copy full path', season)
  await loc('button', 'Path copied', season).waitFor()
  assert.equal(
    await page.evaluate(() => window.copied),
    folder + 'The Lantern Keepers (2024) - S02E03 - The Inspector.mkv',
  )
  await button('Subtitles', season)
  await loc('button', 'Search again', season).waitFor()
  await button('Remove subtitles', season)
  await button('Cancel', loc('group', 'Remove subtitles', season))
  await button('Back to episode', season)
  await loc('button', 'Subtitles', season).and(page.locator(':focus')).waitFor()
  assert.equal(await loc('button', 'Find another copy', season).count(), 0)
  await button('Video quality', season)
  await inspect(season, '1080p')
  await loc('button', 'Download release', season).waitFor()
  await button('Find another copy', season)
  await button('Cancel', loc('group', 'Find another copy', season))
  await page.keyboard.press('Escape')
  await loc('button', 'Video quality', season).and(page.locator(':focus')).waitFor()
  if (narrow) await button('Episodes')
  await button(/^Season 1 /)
  await loc('button', /OneVeryLongEpisodeTitle/).waitFor()
  await button(/^Season 2 /)
  await first.waitFor({ state: 'hidden' })
  await showSeason()
  await shoot(prefix + '-older-season')
  await button(/^Season 2 /)
  await monitor.click()
  const prompt = loc('group', 'Monitoring for Season 2')
  await button('Cancel', prompt)
  assert.equal(await monitor.isChecked(), true)
  await monitor.click()
  await button('Stop monitoring', prompt)
  await season.getByRole('switch', { name: 'Monitor season 2', checked: false }).waitFor()
  await goto('title/12')
  assert.equal(await monitor.isChecked(), false)
  await page.route(
    '**/api/titles/12/monitor',
    (route) =>
      route.fulfill({
        status: 409,
        json: { error: { code: 'failed', said: 'Couldn’t save monitoring. Try again.', field: null } },
      }),
    { times: 1 },
  )
  await monitor.click()
  await see('Couldn’t save monitoring. Try again.')
  assert.equal(await monitor.isChecked(), false)
  await monitor.click()
  await season.getByRole('switch', { name: 'Monitor season 2', checked: true }).waitFor()
  await button(/Episode 6, Wick and Wire/)
  await loc('button', 'Choose release', season).waitFor()
  const episodeMonitor = loc('switch', 'Monitor episode', season)
  await episodeMonitor.click()
  await button('Cancel', loc('group', 'Stop monitoring episode', season))
  assert.ok(await episodeMonitor.isChecked())
  await episodeMonitor.click()
  await button('Stop monitoring episode', loc('group', 'Stop monitoring episode', season))
  await button('7 of 8 monitored')
  if (narrow) {
    await page.setViewportSize({ width: 320, height: 780 })
    await showSeason()
    await shoot(prefix + '-narrow-season')
  }
  await button('Monitor entire season', prompt)
  await season.getByRole('switch', { name: 'Monitor season 2', checked: true }).waitFor()
  assert.ok(await episodeMonitor.isChecked())
}
async function tags({ page, context, base, api, goto, button, fill, see, loc, confirm }) {
  await goto('title/12')
  const dialog = page.getByRole('dialog')
  const choice = (name) => dialog.getByRole('checkbox', { name, exact: true })
  const assigned = async () => (await api('titles/12')).tags.map((t) => t.name)
  await button('Edit tags')
  await choice('Weekend').uncheck()
  await choice('Rainy days').check()
  for (const name of ['Meadow', 'meadow']) {
    await fill('Find or create a tag', name)
    await button('Add tag')
  }
  assert.equal(await dialog.getByRole('checkbox', { name: /^meadow$/i }).count(), 1)
  assert.deepEqual(await assigned(), ['Family', 'Weekend'])
  const request = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/titles/12/tags'))
  await button('Save tags')
  assert.deepEqual((await request).postDataJSON(), { tags: [2, 3], create: ['Meadow'] })
  await dialog.waitFor({ state: 'hidden' })
  await see('3 tags')
  assert.deepEqual(await assigned(), ['Family', 'Meadow', 'Rainy days'])

  // A second session assigns Weekend and deletes Rainy days while we edit Family.
  const headers = { 'X-Arrtery': '1' }
  const meadow = (await api('tags')).tags.find((t) => t.name === 'Meadow').id
  await button('Edit tags')
  await choice('Family').uncheck()
  assert.ok(
    (
      await context.request.put(base + 'api/titles/12/tags', {
        headers,
        data: { tags: [1, 2, 3, meadow], create: [] },
      })
    ).ok(),
  )
  await dialog.getByRole('checkbox', { name: 'Weekend', checked: true }).waitFor()
  assert.ok((await context.request.delete(base + 'api/tags/3', { headers })).ok())
  await choice('Rainy days').waitFor({ state: 'hidden' })
  assert.ok(!(await choice('Family').isChecked()))
  await button('Save tags')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await assigned(), ['Meadow', 'Weekend'])

  await goto('library')
  const filter = loc('combobox', 'Tags')
  await filter.selectOption({ label: 'Meadow' })
  await see('1 title · 1 with files')
  const sorted = page.waitForResponse((r) => {
    const url = new URL(r.url())
    return (
      url.pathname === '/api/titles' &&
      url.searchParams.get('sort') === 'year' &&
      url.searchParams.get('tag') === String(meadow)
    )
  })
  await page.getByLabel('Sort by').selectOption('year')
  await sorted
  await loc('link', /The Lantern Keepers/).waitFor()
  assert.ok((await context.request.delete(base + 'api/tags/' + meadow, { headers })).ok())
  await loc('link', /Salt and Satellites/).waitFor()
  assert.equal(await filter.inputValue(), '')

  await goto('settings/tags')
  await fill('New tag', 'Garden')
  await button('Create tag')
  await button('Edit Garden')
  await fill('Tag name', 'Friends', dialog)
  await button('Save name')
  await see('Friends')
  const row = loc('button', 'Edit Friends')
  await row.click()
  await button('Delete tag', dialog)
  await button('Cancel', dialog)
  await confirm('Delete tag', dialog)
  await dialog.waitFor({ state: 'hidden' })
  await row.waitFor({ state: 'hidden' })
  assert.ok(!(await api('tags')).tags.some((t) => t.name === 'Friends'))
}
async function naming({ page, goto, see, shoot, button, api, loc }, prefix) {
  await goto('settings/naming')
  await see('Paper Lanterns (2024)/Paper Lanterns (2024) - 1080p.mkv')
  await page.getByLabel('Film folder').selectOption('tmdb')
  await loc('switch', 'Include resolution').click()
  await see('Paper Lanterns (2024) {tmdb-900044}/Paper Lanterns (2024).mkv')
  await shoot(prefix + '-film-names', { fullPage: true })
  await loc('tab', 'TV shows').click()
  await page.getByLabel('Season folder').selectOption('short')
  await page.locator('summary').filter({ hasText: 'Multiple episodes and specials' }).click()
  await loc('switch', 'Put season 0 in Specials').click()
  await page.getByLabel('Multiple episodes').selectOption('repeat')
  await page.getByLabel('Start episode names with').selectOption('none')
  await see('Harbour Lights (2021)/S01/S01E02E03 - Low Water + The Beacon.mkv')
  await see('Harbour Lights (2021)/Specials/S00E01 - First Light.mkv')
  await shoot(prefix + '-tv-names', { fullPage: true })
  await button('Save file names')
  await see('Saved')
  const saved = await api('naming')
  assert.equal(saved.series.prefix, 'none')
  assert.equal(saved.films.folder, 'tmdb')
  await button('Reset TV names')
  await see('Harbour Lights (2021)/Season 01/Harbour Lights (2021) - S01E02 - Low Water.mkv')
  assert.equal((await api('naming')).series.prefix, 'none')
}
async function namingImport(p, prefix) {
  const { page, create, button, see, shoot, confirm, api } = p
  await create()
  await previewImport(p, 'Sonarr')
  await button('Edit selection')
  await expand(page, 'File names')
  const choice = page.getByLabel('Import TV naming')
  assert.equal(await choice.isChecked(), false)
  await page.getByLabel('Original folder').selectOption('')
  await expand(page, 'Preview file names and differences')
  await see('Harbour Lights/Specials/Harbour Lights - S00E01 - First Light.mkv')
  await choice.check()
  await choice.scrollIntoViewIfNeeded()
  await shoot(prefix + '-import-names')
  await reviewOnly(p)
  await confirm('Apply import')
  await see(/Import complete/)
  assert.equal((await api('naming')).series.season, 'short')
}

async function reviewLibrarySettings({ goto, page, loc, button, fill, see, shoot }, prefix) {
  await goto('settings/quality')
  const exclusions = page.locator('summary').filter({ hasText: 'Exclude releases' })
  await exclusions.click()
  const films = loc('switch', 'Remuxes', loc('region', 'Films'))
  const shows = loc('switch', 'Remuxes', loc('region', 'TV shows'))
  await films.click()
  await button('Save quality')
  await see('Saved')
  await page.reload()
  await exclusions.click()
  assert.equal(await films.getAttribute('aria-checked'), 'true')
  assert.equal(await shows.getAttribute('aria-checked'), 'false')
  await shoot(prefix + '-exclusions', { fullPage: true })

  const seen = 'https://media.example.test:8443'
  await page.route('**/api/address', (route) => route.fulfill({ json: { address: null, seen, links: true } }))
  await goto('settings/address')
  const address = loc('textbox', 'Public address')
  assert.equal(await address.getAttribute('placeholder'), seen)
  assert.equal(await address.inputValue(), '')
  await goto('settings/about')
  assert.equal(await loc('switch', 'Check for updates daily').getAttribute('aria-checked'), 'true')

  const dialog = page.getByRole('dialog')
  await goto('settings/folders')
  await button('Browse films folder')
  await dialog.locator('summary').filter({ hasText: 'New folder' }).click()
  const name = loc('textbox', 'New folder name', dialog)
  await name.fill('Premieres')
  await name.press('Enter')
  await dialog.getByText('/media/films/Premieres', { exact: true }).waitFor()
  await button('Use this folder', dialog)
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await page.getByLabel('Films folder', { exact: true }).inputValue(), '/media/films/Premieres')
  assert.equal(await dialog.count(), 0)
  await goto('settings/connections')
  await button('Add destination')
  await dialog.locator('summary').filter({ hasText: 'Events' }).click()
  const preset = loc('combobox', /Event preset/, dialog)
  const requests = loc('combobox', /New requests/, dialog)
  assert.equal(await requests.inputValue(), 'request.pending')
  await preset.selectOption('request.ready')
  assert.equal(await requests.inputValue(), '')
  await dialog.getByText('Requests', { exact: true }).click()
  await dialog.getByLabel('Ready to watch').uncheck()
  await see('Choose at least one event.')
  assert.ok(await loc('button', 'Send test message', dialog).isDisabled())
  await requests.selectOption('request.created')
  assert.equal(await preset.inputValue(), '')
  await preset.selectOption({ label: 'Problems only' })
  assert.equal(await requests.inputValue(), '')
  await loc('combobox', /Service/, dialog).selectOption('other')
  await see('JSON template')
  await shoot(prefix + '-notification-events')
  await page.keyboard.press('Escape')
  await goto('settings/cleanup')
  const purge = loc('switch', 'Permanently delete binned videos after a delay')
  assert.equal(await purge.getAttribute('aria-checked'), 'false')
  await purge.click()
  await fill('Days to keep videos in the bin', '0')
  await see('Enter a whole number from 1 to 3650.')
  assert.ok(await loc('button', 'Save TV settings').isDisabled())
  await fill('Days to keep videos in the bin', '14')
  await see(/Deletion is permanent/)
  assert.ok(await loc('button', 'Save TV settings').isEnabled())
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shoot(prefix + '-removed-videos', { fullPage: true })
}
async function reviewBlocks({ goto, button, fill, see, shoot, page, confirm }, prefix) {
  await goto('title/14')
  await button('Video quality')
  const releases = page.getByRole('dialog', { name: 'Available releases' })
  const rows = releases.locator('.inspector > summary')
  await rows.first().getByText('Moth.Season.2026.1080p.WEB.H264-EXAMPLE').waitFor()
  assert.match(await rows.first().innerText(), /1080p WEB-DL/)
  assert.match(await rows.first().innerText(), /Usenet/)
  assert.ok(await releases.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await shoot(prefix + '-releases')
  await releases.getByLabel('Sort by').selectOption('seeders')
  assert.match(await rows.first().innerText(), /28 seeders/)
  await fill('Filter releases', 'remux h.265')
  assert.equal(await rows.count(), 1)
  assert.match(await rows.first().innerText(), /Too large/)
  await fill('Filter releases', '')
  await releases.getByLabel('Sort by').selectOption('rank')
  await inspect(releases, '1080p')
  await button('Block release')
  assert.equal(await page.getByRole('dialog').count(), 1)
  await fill('Reason (optional)', 'Commentary only')
  await shoot(prefix + '-confirm-block')
  await button('Block this release')
  await see('Commentary only')
  await shoot(prefix + '-blocked-offer')
  await goto('settings/blocklist')
  await see('Commentary only')
  await shoot(prefix + '-blocklist')
  await fill('Search blocked releases', 'commentary')
  await page.getByText('Wrong audio').waitFor({ state: 'hidden' })
  await inspect(page, 'Commentary only')
  await confirm('Unblock release')
  await see('No matching releases')
  await goto('activity')
  await page.getByRole('tab', { name: 'Downloads' }).click()
  await inspect(page, 'The Lantern Keepers')
  await button('Cancel download')
  await see('Block this release and stop searching for a replacement.')
  await shoot(prefix + '-cancel-release')
}

async function reviewBlockImport(p, prefix) {
  const { create, page, button, shoot } = p
  await create()
  await previewImport(p, 'Sonarr', /Preview blocked releases/)
  await button('Edit selection')
  await expand(page, /Blocked releases.*0 of 2 selected/)
  const release = page.getByLabel(/Harbour.Lights.S04E03/)
  const all = page.getByLabel('Select all 2 blocked releases')
  assert.equal(await all.isChecked(), false)
  await all.check()
  assert.ok(await release.isChecked())
  await all.uncheck()
  assert.equal(await release.isChecked(), false)
  await release.check()
  await page.getByLabel('Filter blocked releases').evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await shoot(prefix + '-import-blocks')
  await page.reload()
  await button('Review Sonarr')
  await button('Edit selection')
  await expand(page, /Blocked releases.*1 of 2 selected/)
  assert.ok(await release.isChecked())
}

async function introduction({ page, loc, button, ready, shoot }) {
  const welcome = loc('dialog', 'Welcome to arrtery')
  const owner = loc('heading', 'Create owner account')
  const movies = []
  page.on('response', (response) => {
    if (response.headers()['content-type']?.startsWith('video/')) movies.push(response.url())
  })
  await ready()
  assert.equal(await welcome.count(), 0, 'Reduced motion goes straight to the owner form')
  await owner.waitFor()
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error('Blocked by ' + e.violatedDirective),
    )
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.reload()
  const play = loc('button', 'Press play')
  await play.waitFor()
  await shoot('first-launch')
  const backend = await welcome.locator('canvas').evaluate((canvas) => {
    const name = canvas.dataset.renderer
    return canvas.getContext(name) ? name : null
  })
  assert.match(backend, /^web(gpu|gl2)$/)
  assert.equal(await welcome.locator('video').count(), 0)
  const prompt = play.locator('span')
  assert.equal(await prompt.evaluate((el) => getComputedStyle(el).opacity), '0')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await prompt.evaluate((el) => getComputedStyle(el).opacity), '1')
  assert.deepEqual(await welcome.boundingBox(), { x: 0, y: 0, ...page.viewportSize() })
  assert.equal(await welcome.getByRole('button').count(), 2, 'Only play and skip are available')
  await play.press('Enter')
  await play.waitFor({ state: 'hidden' })
  assert.equal(await welcome.getByRole('button').count(), 1, 'Only skip remains during playback')
  await page.keyboard.press('Escape')
  await welcome.waitFor({ state: 'hidden' })
  await owner.waitFor()

  await page.reload()
  await ready()
  await owner.waitFor()
  assert.equal(await welcome.count(), 0, 'A skipped introduction stays skipped')

  await page.evaluate(() => localStorage.removeItem('arrtery.intro'))
  await page.reload()
  await play.waitFor()
  await button('Skip')
  await welcome.waitFor({ state: 'hidden' })
  await owner.waitFor()

  await page.evaluate(() => localStorage.removeItem('arrtery.intro'))
  await page.clock.install()
  await page.reload()
  await button('Press play')
  const enter = loc('button', 'Get started')
  await enter.waitFor({ timeout: 20000 })
  await enter.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
  const mark = await welcome.locator('.intro-wordmark').boundingBox()
  const action = await enter.boundingBox()
  assert.ok(mark.y + mark.height < action.y, 'The wordmark clears Get started')
  assert.ok(mark.x > 0 && mark.x + mark.width < page.viewportSize().width)
  await shoot('first-launch-ready')
  assert.equal(await welcome.locator('video').count(), 0)
  assert.equal(await loc('button', 'Skip').count(), 0)
  assert.deepEqual(movies, [], 'The introduction must draw live without fetching footage')
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 3000)
  const replay = loc('button', 'Replay')
  const drop = await replay.boundingBox()
  assert.ok(drop.y + drop.height < mark.y, 'Replay sits on the drop above the wordmark')
  const canvas = await welcome.locator('canvas').elementHandle()
  await replay.click()
  await page.clock.fastForward(1050)
  await welcome.locator('.intro-stage[data-phase="returning"]').waitFor()
  await shoot('first-launch-replay')
  await page.clock.fastForward(400)
  await welcome.locator('.intro-stage[data-phase="running"]').waitFor()
  assert.equal(await enter.count(), 0)
  await page.clock.fastForward(12000)
  await enter.waitFor()
  assert.ok(await canvas.evaluate((el) => el.isConnected), 'Replay keeps the live scene')
  assert.equal(await page.evaluate(() => localStorage.getItem('arrtery.intro')), null)
  await enter.press('Enter')
  await page.clock.fastForward(1000)
  await welcome.locator('.intro-stage[data-phase="melting"]').waitFor()
  assert.equal(await enter.count(), 0)
  await shoot('first-launch-melting')
  const header = page.locator('.setup-bar')
  const revealed = await header.screenshot()
  const covered = await page.screenshot()
  await page.clock.fastForward(1000)
  await welcome.waitFor({ state: 'hidden' })
  await owner.waitFor()
  assert.ok(revealed.equals(await header.screenshot()), 'The setup header shows through the draining intro')
  assert.ok(!covered.equals(await page.screenshot()), 'The last drops clear the rest of the page')
  assert.equal(await page.evaluate(() => localStorage.getItem('arrtery.intro')), 'seen')
}

async function manualSetup(p, prefix) {
  const { page, button, loc, create, see, fill, shoot, confirm, api } = p
  const card = setupCard(page)
  const heading = (name) => loc('heading', name, card).waitFor()
  const shot = async (label) => {
    await page.mouse.move(0, 0)
    await shoot(prefix + '-setup-' + label)
    assert.ok(
      await card.evaluate((el) => {
        const rect = el.querySelector('.step-footer').getBoundingClientRect()
        const body = el.querySelector('.step-body')
        return rect.bottom <= innerHeight && rect.top > 0 && body.scrollWidth <= body.clientWidth + 1
      }),
      label + ' should fit the available screen',
    )
  }
  const desktop = page.viewportSize().width > 960
  await heading('Create owner account')
  assert.ok(await loc('button', 'Create account').isDisabled())
  await shot('account')
  if (!desktop) {
    // A phone keyboard can shrink the visual viewport while the layout stays full height.
    await page.getByLabel('Password', { exact: true }).focus()
    const visible = await card.evaluate(async (el) => {
      const viewport = window.visualViewport
      Object.defineProperty(viewport, 'height', { value: 357, configurable: true })
      viewport.dispatchEvent(new Event('resize'))
      // Measure after the stack has recentered for the new viewport.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const input = document.activeElement.getBoundingClientRect()
      const body = el.querySelector('.step-body').getBoundingClientRect()
      const footer = el.querySelector('.step-footer').getBoundingClientRect()
      delete viewport.height
      viewport.dispatchEvent(new Event('resize'))
      return input.top >= body.top && input.bottom <= footer.top && footer.bottom <= 357
    })
    assert.ok(visible, 'the focused password and action should stay above the keyboard')
  }
  await create()
  await shot('folders')
  assert.deepEqual(
    await page
      .locator('[data-step="owner"] input')
      .evaluateAll((inputs) => inputs.map((input) => input.value)),
    ['', ''],
  )
  await button('Choose Films folder')
  await button('media')
  await button('films')
  await button('Use folder')
  await button('Choose TV shows folder')
  await fill('Folder path', '/media/tv')
  await button('Use folder')
  await shot('chosen')
  if (desktop) {
    // Observe directions at creation, before a slow test runner could miss the animation.
    await page.evaluate(() => {
      window.directions = []
      const deck = document.querySelector('.step-deck')
      new MutationObserver(() => {
        const animation = deck.getAnimations()[0]
        if (!animation) return
        const start = animation.effect.getKeyframes()[0]
        window.directions.push(new DOMMatrix(start.transform).m42)
      }).observe(deck, { attributes: true, subtree: true, attributeFilter: ['inert'] })
    })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
  }
  await button('Continue')
  await heading('Media server')
  assert.equal(await loc('heading', 'Library folders').count(), 0)
  await shot('media')
  const panels = await card.evaluate((el) => {
    const before = el.previousElementSibling
    const after = el.nextElementSibling
    const prior = before.querySelector('.step-card').getBoundingClientRect()
    const current = el.querySelector('.step-card').getBoundingClientRect()
    const next = after.querySelector('.step-card').getBoundingClientRect()
    const deck = el.parentElement
    const viewport = deck.parentElement.getBoundingClientRect()
    const peek = (viewport.height - current.height - 2 * parseFloat(getComputedStyle(deck).rowGap)) / 4
    return {
      sameFolders: before.textContent.includes('/media/films') && before.textContent.includes('/media/tv'),
      nextTitle: after.querySelector('h1').textContent,
      peeking:
        peek > 0 &&
        Math.abs(prior.bottom - viewport.top - peek) < 1 &&
        Math.abs(viewport.bottom - next.top - peek) < 1,
      inert: before.inert && after.inert && !el.inert,
    }
  })
  assert.deepEqual(panels, {
    sameFolders: true,
    nextTitle: 'Search sites',
    peeking: true,
    inert: true,
  })
  await button('Back')
  await heading('Library folders')
  if (desktop) {
    const directions = await page.evaluate(() => window.directions)
    assert.equal(directions.length, 2)
    assert.ok(directions[0] > 0 && directions[1] < 0)
    assert.equal(directions[0], -directions[1])
    await page.emulateMedia({ reducedMotion: 'reduce' })
  } else {
    await button(/All steps/)
    const nav = loc('dialog', 'Setup steps')
    assert.ok(await loc('button', /^Account/, nav).isDisabled())
    assert.ok(await loc('button', /^Search sites/, nav).isDisabled())
    await shoot(prefix + '-setup-steps')
    await button('Close', nav)
  }
  await button('Continue')
  await heading('Media server')
  if (desktop) assert.equal(await page.evaluate(() => window.directions.length), 2)
  await button('Add Plex')
  await shot('plex')
  await button('Enter server details manually')
  await fill('Address', 'http://media.example')
  await page.goBack()
  await heading('Library folders')
  await see('/media/films')
  await page.goForward()
  await heading('Connect Plex')
  assert.equal(await loc('textbox', 'Address').inputValue(), 'http://media.example')
  assert.equal((await api('state')).setup, 'media_server')
  await button('Back')
  await button('Skip for now')
  await heading('Search sites')
  await shot('sites')
  await button('Skip for now')
  await heading('Downloaders')
  await shot('downloaders')
  await button('Skip for now')
  await heading('Video quality')
  await shot('quality')
  await loc('combobox', 'TV episode resolution').selectOption('4k')
  await button('Back')
  await heading('Downloaders')
  await button('Skip for now')
  await heading('Video quality')
  assert.equal(await loc('combobox', 'TV episode resolution').inputValue(), '4k')
  await button('Continue')
  await heading('Subtitles')
  await shot('subtitles')
  await button('More languages')
  await fill('Find a language', 'Portuguese')
  await page.keyboard.press('Enter')
  await heading('Subtitle languages')
  await loc('checkbox', /Portuguese/).check()
  await button('Back')
  assert.equal(await loc('checkbox', /Portuguese/).count(), 0)
  await loc('checkbox', 'English').uncheck()
  await button('Continue')
  await heading('Review setup')
  await shot('review')
  const jump = async (name) => {
    if (!desktop) await button(/All steps/)
    await button(name, loc('navigation', 'Setup steps'))
  }
  await jump(/^Folders/)
  await button('Choose Films folder')
  await fill('Folder path', '/media/changed')
  await jump(/^Review/)
  await see('Unsaved changes')
  assert.ok(await loc('button', 'Finish setup').isDisabled())
  await button('Edit Folders')
  assert.equal(await loc('textbox', 'Folder path').inputValue(), '/media/changed')
  await button('Back')
  await button('Return to review')
  assert.equal((await api('folders')).films.path, '/media/films')
  await button('Edit Quality')
  await loc('combobox', 'Film resolution').selectOption('720p')
  await button('Back')
  await heading('Review setup')
  await see('Unsaved changes')
  assert.ok(await loc('button', 'Finish setup').isDisabled())
  await button('Edit Quality')
  await button('Return to review')
  await heading('Review setup')
  assert.equal((await api('quality')).films.resolution, '720p')
  await confirm('Finish setup')
  await see('Overview')
}

async function setupRecovery({ page, create, fill, loc, button, see, shoot, api, confirm }) {
  await page.setViewportSize({ width: 320, height: 420 })
  await page.route(
    '**/api/setup/owner',
    (route) =>
      route.fulfill({
        status: 422,
        json: { error: { code: 'weak_password', said: 'Too easy to guess', field: 'password' } },
      }),
    { times: 1 },
  )
  await fill('Username', 'Robin')
  await fill('Password', 'password')
  await page.keyboard.press('Enter')
  await see('Too easy to guess')
  assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('aria-invalid'), 'true')
  assert.equal(await page.getByRole('alert').count(), 1)
  // A slow first folder read must not let the owner select a mode that then vanishes.
  const folders = Promise.withResolvers()
  await page.route(
    '**/api/folders',
    async (route) => {
      await folders.promise
      await route.continue()
    },
    { times: 1 },
  )
  try {
    await create()
    assert.ok(await loc('radio', 'Import').isDisabled())
  } finally {
    folders.resolve()
  }
  await loc('radio', 'Import').check()
  const endpoint = '**/api/setup/import'
  const delayed = Promise.withResolvers()
  const resume = Promise.withResolvers()
  await page.route(
    endpoint,
    async (route) => {
      const response = await route.fetch()
      delayed.resolve()
      await resume.promise
      await route.fulfill({ response })
    },
    { times: 1 },
  )
  await button('Import from Radarr')
  await delayed.promise
  await fill('Server address', 'http://manual.example')
  const arrived = page.waitForResponse((r) => r.url().endsWith('/api/setup/import'))
  resume.resolve()
  await arrived
  await fill('Source API key', 'example')
  assert.equal(await loc('textbox', 'Server address').inputValue(), 'http://manual.example')
  await button('Read preview')
  await see('Radarr preview')
  const card = setupCard(page)
  await shoot('setup-small-preview')
  const footer = await card.locator('.step-footer').boundingBox()
  assert.ok(footer.y + footer.height <= 420)
  await button('Keep selection')
  await page.route(
    endpoint,
    (route) =>
      route.fulfill({
        status: 400,
        json: {
          error: {
            code: 'expired',
            said: 'This preview expired. Connect the app again.',
            field: 'ticket',
          },
        },
      }),
    { times: 1 },
  )
  await page.reload()
  await see(/Some previews could not be restored/)
  await button('Dismiss')
  await loc('radio', 'Import').check()
  assert.ok(await loc('button', 'Import from Radarr').isEnabled())
  assert.equal(await loc('button', 'Review Radarr').count(), 0)
  await loc('radio', 'Choose folders').check()
  await button('Choose Films folder')
  await button('media')
  await button('Create a folder')
  await fill('New folder name', 'films/new')
  await page.keyboard.press('Enter')
  await see(/is not a valid folder name/)
  await fill('New folder name', 'New films')
  await page.keyboard.press('Enter')
  await loc('heading', 'Films folder').waitFor()
  assert.equal(await loc('textbox', 'Folder path').inputValue(), '/media/New films')
  await fill('Folder path', '/media/unavailable')
  await button('Use folder')
  await page.route(
    '**/api/folders',
    (route) =>
      route.fulfill({
        status: 422,
        json: {
          error: {
            code: 'bad_input',
            said: 'Choose a folder on this server.',
            field: 'films',
          },
        },
      }),
    { times: 1 },
  )
  await button('Continue')
  await see('Choose a folder on this server.')
  assert.equal(await page.getByText('Choose a folder on this server.', { exact: true }).count(), 1)
  assert.equal((await api('state')).setup, 'folders')
  await button('Choose Films folder')
  assert.equal(await loc('textbox', 'Folder path').inputValue(), '/media/unavailable')
  await fill('Folder path', '/media/films')
  await button('Use folder')
  await button('Continue')
  await loc('heading', 'Media server').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Skip for now')
  await loc('heading', 'Search sites').waitFor()
  await button('Import from Prowlarr')
  await see('Check the address before you enter your API key.')
  await fill('Source API key', 'example')
  await button('Read preview')
  await loc('checkbox', /Example Index/).check()
  await fill('Site API key', 'example')
  await button('Keep selection')
  await loc('heading', 'Search sites').waitFor()
  await button('Continue')
  await button('Skip for now')
  await loc('heading', 'Video quality').waitFor()
  await button('Continue')
  await loc('checkbox', 'English').uncheck()
  await button('Continue')
  await loc('heading', 'Review setup').waitFor()
  assert.ok(await loc('button', 'Turn on dry run').isEnabled())
  await button('Turn on dry run')
  await loc('button', 'Apply import').waitFor()
  assert.ok((await api('dry-run')).only)
  await confirm('Apply import')
  await loc('heading', 'Import complete').waitFor()
  await see('Example Index')
  await button('Edit Search sites')
  await loc('button', 'Edit Example Index').waitFor()
  assert.equal(await loc('button', 'Example Index').count(), 0)
}

async function setup(p) {
  const { page, create, fill, button, see, shoot, confirm, loc, api } = p
  const card = setupCard(page)
  await shoot('setup-owner')
  await create()
  await shoot('setup-folders')
  await previewImport(p, 'Sonarr', /Preview activity history/)
  await see('Importing')
  await see('Not importing')
  await see(/with tags/)
  await shoot('setup-import')
  await button('Keep selection')
  await previewImport(p, 'Prowlarr')
  await page.getByLabel(/Example Index/).check()
  await see('Site API key')
  const searches = loc('combobox', 'Searches')
  assert.equal(await searches.inputValue(), 'requests')
  await see(/Imported gaps wait for new releases/)
  await searches.selectOption('all')
  await see(/Also search the imported backlog/)
  await searches.selectOption('feed')
  await see(/Older requests may stay unfilled/)
  await searches.selectOption('requests')
  await see(/Imported gaps wait for new releases/)
  assert.ok(await loc('button', 'Keep selection').isDisabled())
  assert.equal(await page.getByLabel(/Original folder/).count(), 0)
  await button('Discard')
  await button('Review Sonarr')
  await button('Edit selection')
  await expand(page, 'Activity history')
  const activity = page.getByLabel('Import activity from all folders')
  assert.equal(await activity.isChecked(), false)
  await activity.check()
  await expand(page, 'Review titles')
  await expand(page, /Harbour Lights/)
  await see('Tags will transfer with this title.')
  const gaps = page.getByLabel('Monitor missing releases')
  assert.ok(!(await gaps.isChecked()))
  await gaps.check()
  await expand(page, 'Notifications')
  const destination = page.getByLabel(/Screening room/)
  assert.ok(!(await destination.isChecked()))
  await destination.check()
  await expand(page, 'Downloaders')
  await page.getByLabel(/SABnzbd/).check()
  await fill('Override address', 'http://other.example')
  await fill('Required credential', 'fixture value')
  await page.reload()
  await button('Review Sonarr')
  await button('Edit selection')
  await expand(page, 'Review titles')
  await expand(page, /Harbour Lights/)
  assert.ok(await gaps.isChecked())
  assert.ok(await destination.isChecked())
  assert.ok(await activity.isChecked())
  assert.equal(await page.getByLabel('Source API key').count(), 0)
  assert.equal(await page.getByLabel('Override address').inputValue(), '')
  assert.equal(await page.getByLabel('Replacement credential').inputValue(), '')
  await expand(page, 'Downloaders')
  await page.getByLabel(/SABnzbd/).uncheck()
  await button('Keep selection')
  await loc('radio', 'Choose folders').check()
  await button('Choose Films folder')
  await fill('Folder path', '/media/films')
  await button('Use folder')
  await button('Continue in dry run')
  await see('Step 3 of 8')
  assert.equal((await api('folders')).tv.path, '/media/tv')
  assert.ok((await api('dry-run')).only)
  await button('Add Plex')
  assert.equal(await loc('button', 'Test connection').count(), 0)
  await button('Enter server details manually')
  await fill('Address', 'http://media.example')
  assert.ok(await loc('button', 'Test connection').isDisabled())
  await button('Change sign-in method')
  await see('Sign in with Plex')
  await button('Back')
  await button('Skip for now')
  await see('Step 4 of 8')
  await button(/^Add Newznab/i)
  await fill('API address', 'http://search.example')
  await fill('API key', 'example')
  await button('Test connection')
  await button('Connect')
  await loc('button', /^Edit /, card).waitFor()
  await button('Continue')
  await see('Step 5 of 8')
  await page.reload()
  await see('Step 5 of 8')
  await button('Add SABnzbd')
  await fill('Address', 'http://downloader.example')
  await fill('API key', 'wrong')
  await button('Test connection')
  await see(/SABnzbd rejects this API key/)
  await button(/All steps/)
  const steps = loc('dialog', 'Setup steps')
  assert.ok(await loc('button', /Downloaders.*Needs attention/, steps).isDisabled())
  assert.ok(await loc('button', 'Quality', steps).isDisabled())
  await button(/^Search sites/, steps)
  await page.locator('h1:focus').filter({ hasText: 'Search sites' }).waitFor()
  await button('Continue')
  await see(/SABnzbd rejects this API key/)
  await button('Back')
  await button('Skip for now')
  await see('Step 6 of 8')
  const proceed = loc('button', 'Continue')
  const paused = loc('checkbox', /Keep new downloads paused for 1 title/)
  const allow = loc('checkbox', /Allow downloads without these rules/)
  assert.ok(await proceed.isDisabled())
  await paused.check()
  assert.ok(await proceed.isEnabled())
  await expand(page, 'Web HD')
  await see('Allowed releases')
  await see(/Remuxes must be listed here to qualify/)
  await see('Rules that won’t transfer')
  await allow.check()
  await allow.uncheck()
  assert.ok(await proceed.isDisabled())
  await paused.check()
  await shoot('setup-quality')
  await expand(page, 'Exclude releases')
  const remuxes = page.getByRole('switch', { name: 'Remuxes' })
  assert.equal(await remuxes.count(), 2)
  await remuxes.last().click()
  assert.equal(await remuxes.first().getAttribute('aria-checked'), 'false')
  const quality = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/quality'))
  await button('Continue')
  const body = (await quality).postDataJSON()
  assert.deepEqual(body.exclude, {
    films: { full_disc: false, remux: false, three_d: false },
    tv: { full_disc: false, remux: true, three_d: false },
  })
  assert.equal(body.resume_scores, 0)
  await see('Step 7 of 8')
  await button('Set up OpenSubtitles')
  await button('Skip')
  await see('Step 8 of 8')
  await expand(page, 'Review titles')
  await expand(page, /Harbour Lights/)
  const individual = loc('checkbox', 'Monitor missing releases')
  assert.ok(await individual.isChecked())
  const bulk = loc('switch', /^Monitor (all )?[\d,]+ older gap/)
  if (!(await bulk.isChecked())) await bulk.click()
  assert.ok(await bulk.isChecked())
  await bulk.click()
  assert.equal(await individual.isChecked(), false)
  await individual.check()
  await button('Continue')
  await see('Review setup')
  await button('Edit Quality')
  await loc('combobox', 'Film resolution').selectOption('4k')
  await button('Return to review')
  await see(/4K films/)
  await shoot('setup-review')
  await button('Apply import')
  await button('Cancel', loc('dialog', 'Apply import?'))
  assert.ok(await loc('button', 'Apply import').isVisible())
  await confirm('Apply import')
  await see(/Import complete/)
  await confirm('Finish setup')
  await see('Overview')
  await button('Open menu')
  await loc('link', 'Library').click()
  await see('Filter by title')
}

async function interrupted({ loc, see }) {
  // Chromium may recover the interrupted preload and replace the startup
  // screen between locating the link and clicking it. Do both in one turn.
  await loc('link', 'reload arrtery').evaluateAll(([link]) => link?.click())
  await see('Recently added')
}
async function basic({ loc }) {
  const plain = loc('link', 'use basic mode')
  await plain.waitFor()
  assert.equal(await plain.getAttribute('href'), '/plain')
}
const examplesOnly = {
  examples,
  inspectors,
  episodeMatching,
  navigation,
  titleSearch,
  titleActions,
  library,
  tags,
  introduction,
  setup,
  'setup-recovery': setupRecovery,
  interrupted,
  basic,
  sheets,
}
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
      : [
          'examples',
          'inspectors',
          'episodeMatching',
          'navigation',
          'titleSearch',
          'titleActions',
          'library',
          'tags',
          'introduction',
          'setup',
          'manual-setup',
          'setup-recovery',
          'interrupted',
          'basic',
          'sheets',
          'seasons',
          'screens',
          'design',
          'activity',
          'naming',
          'blocklist',
          'library-settings',
        ]) {
      if (name === 'manual-setup') {
        for (const [device, viewport] of Object.entries({ desktop, phone })) {
          for (const colorScheme of ['light', 'dark']) {
            const prefix = device + '-' + colorScheme
            await visit(name + '-' + prefix, (p) => manualSetup(p, prefix), {
              fresh: true,
              viewport,
              colorScheme,
            })
          }
        }
      } else if (
        name === 'library-settings' ||
        name === 'blocklist' ||
        name === 'naming' ||
        name === 'activity' ||
        name === 'screens' ||
        name === 'design' ||
        name === 'seasons'
      ) {
        const capture = {
          design: reviewDesign,
          screens: review,
          seasons,
          'library-settings': reviewLibrarySettings,
          blocklist: reviewBlocks,
          naming,
          activity: reviewActivity,
        }[name]
        for (const [device, viewport] of Object.entries({ desktop, phone }))
          for (const colorScheme of ['light', 'dark']) {
            const prefix = device + '-' + colorScheme
            await visit(prefix, (p) => capture(p, prefix), { viewport, colorScheme })
            if (name === 'activity')
              await visit(prefix + '-import', (p) => reviewActivityImport(p, prefix), {
                viewport,
                colorScheme,
                fresh: true,
              })
            if (name === 'naming')
              await visit(prefix, (p) => namingImport(p, prefix), { viewport, colorScheme, fresh: true })
            if (name === 'blocklist')
              await visit(prefix, (p) => reviewBlockImport(p, prefix), { fresh: true, viewport, colorScheme })
          }
      } else {
        assert.ok(Object.hasOwn(examplesOnly, name), name)
        await visit(
          name,
          examplesOnly[name],
          name === 'setup' || name === 'setup-recovery' || name === 'introduction'
            ? { fresh: true, viewport: phone, colorScheme: 'dark' }
            : name === 'sheets' || name === 'inspectors'
              ? { viewport: phone }
              : {},
        )
      }
    }
  }
} finally {
  await browser.close()
}
