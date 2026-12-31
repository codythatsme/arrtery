// Run the built site without a server. Pass a local Alchemy URL to exercise the same checks there.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { examples } from './examples.ts'
import { samples } from './test-files.ts'

declare global {
  interface Window {
    axe: typeof import('axe-core')
    copied?: string
  }
}

const dist = path.resolve('dist')
const origin = process.argv[2] || 'https://arrtery.test'
const local = origin !== 'https://arrtery.test'
if (local) assert.match(origin, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/)
const output = '../out/www'
mkdirSync(output, { recursive: true })
assert.deepEqual(readFileSync('dist/install.sh'), readFileSync('../install.sh'))
const readme = readFileSync('../README.md', 'utf8')
const commands = ['curl -fsSL https://arrtery.app/install.sh | sh', 'arrtery start']
for (const command of commands) assert.ok(readme.includes('\n' + command + '\n'), 'Missing from README: ' + command)
const browser = await chromium.launch({
  executablePath: process.env.ARRTERY_CHROME,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'],
})
const errors: string[] = []
async function visit(width: number, scripting = true) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    javaScriptEnabled: scripting,
    reducedMotion: 'reduce',
    isMobile: width < 640,
    hasTouch: width < 640,
  })
  page.setDefaultTimeout(5000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => {
    if (r.status() >= 400 && r.url() !== origin + '/missing') errors.push(r.url())
  })
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) {
      errors.push(url.href)
      return route.abort()
    }
    if (local) return route.continue()
    const file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname)
    return existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ path: path.join(dist, '404.html'), status: 404 })
  })
  // Don't touch the desktop clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText(text: string) { window.copied = text } } })
  })
  await page.goto(origin)
  if (scripting) await page.evaluate(() => document.fonts.ready)
  return page
}

async function accessible(page: Page) {
  await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
  const issues = await page.evaluate(async () => {
    const { violations } = await window.axe.run()
    return violations.map(v => [v.id, v.nodes.map(n => n.target)])
  })
  assert.deepEqual(issues, [])
}

async function fits(page: Page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal page scroll')
  const outside = await page.evaluate(() => {
    const items = document.querySelectorAll(
      'h1,h2,p,nav a,label,summary,table,pre,.actions,.features>div,.console,.command,code',
    )
    return [...items].filter(el => {
      const box = el.getBoundingClientRect()
      return box.width && (box.left < -1 || box.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1)
    }).map(el => [el.tagName, el.className, el.textContent?.slice(0, 48)])
  })
  assert.deepEqual(outside, [], 'Layout at ' + page.viewportSize()?.width + 'px')
}

async function zoom(page: Page) {
  const sizes = () => page.locator('nav a, .hero h1, .words p, .actions .btn, .imports dd, .command code, footer a')
    .evaluateAll(items => items.map(el => parseFloat(getComputedStyle(el).fontSize)))
  await page.setViewportSize({ width: 1280, height: 900 })
  const normal = await sizes()
  const heroWidth = () => page.locator('.hero').evaluate(el => el.clientWidth)
  const desktopWidth = await heroWidth()
  // At 200% browser zoom the layout sees half as many CSS pixels. Halving
  // the CSS font size too would cancel the user's zoom.
  for (const factor of [0.5, 1.25, 2, 4]) {
    await page.setViewportSize({ width: 1280 / factor, height: 900 / factor })
    await fits(page)
    if (factor < 1) assert.equal(await heroWidth(), desktopWidth, 'Keep the hero bounded on wide screens')
    if (factor <= 2) assert.deepEqual(await sizes(), normal, 'Text sizing at ' + factor * 100 + '%')
  }
  const client = await page.context().newCDPSession(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await client.send('Page.setFontSizes', { fontSizes: { standard: 32 } })
  assert.deepEqual(await sizes(), normal.map(n => n * 2), 'Double the browser default font size')
  await fits(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await fits(page)
}

async function pinchShelf(page: Page) {
  const client = await page.context().newCDPSession(page)
  await page.locator('.rack').evaluate(el => el.scrollIntoView({ block: 'center' }))
  const { width, height } = page.viewportSize()!
  async function pinch(spreads: number[]) {
    for (const [i, spread] of spreads.entries()) {
      await client.send('Input.dispatchTouchEvent', {
        type: i === 0 ? 'touchStart' : 'touchMove',
        touchPoints: [-spread, spread].map((dx, id) => ({ x: width / 2 + dx, y: height / 2, id })),
      })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const spreads = [35, 55, 75, 95, 115, 135]
  await pinch(spreads)
  await page.waitForFunction(() => visualViewport!.scale > 1.5)
  await pinch(spreads.toReversed())
  await page.waitForFunction(() => visualViewport!.scale === 1)
  assert.equal(await page.locator('.film').textContent(), 'Paris, Texas')
}

// Independently calculate each series from the same readings that a visitor downloads.
const median = (a: number[]) => a.toSorted((x, y) => x - y)[Math.floor(a.length / 2)]
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
function expected(names: string[]) {
  const memory = samples.map(run => median(run.arrtery.map((_, i) => sum(names.map(name => run[name][i][0])))))
  const cpu = samples.map(run => sum(names.map(name => run[name][12][1] - run[name][0][1])))
  return [median(memory) / 2 ** 20, median(cpu) / 1000]
}

async function compare(page: Page) {
  const core = ['sonarr', 'radarr', 'prowlarr', 'bazarr']
  const ours = expected(['arrtery'])
  for (const id of ['seerr', 'overseerr', 'core']) {
    if (id === 'core') await page.locator('[commandfor=readings]').click()
    else await page.locator('.request-app select').selectOption(id)
    const theirs = expected(id === 'core' ? core : [...core, 'pulsarr', id])
    const table = page.locator('.plots[data-app=' + id + ']')
    assert.ok(await table.isVisible())
    if (id !== 'core') assert.equal(await page.locator('.plots:visible').count(), 1)
    assert.deepEqual(await table.locator('strong').allTextContents(), ours.map((n, i) =>
      (100 * (theirs[i] - n) / theirs[i]).toFixed(1) + '%'))
    const cells = table.locator('td')
    const values = [...theirs, ...ours]
    assert.deepEqual(await cells.allTextContents(), values.map((value, i) => value.toFixed(1) + (i % 2 ? ' ms/min' : ' MiB')))
    const fractions = await cells.locator('i').evaluateAll(bars =>
      bars.map(b => b.getBoundingClientRect().width / b.parentElement!.getBoundingClientRect().width))
    assert.equal(fractions.length, 4)
    fractions.forEach((fraction, j) => assert.ok(Math.abs(fraction - values[j] / Math.max(ours[j%2], theirs[j%2])) < .001))
  }
}

async function projector(page: Page) {
  // A passing stripe changes the foreground from dark to light or vice versa, even with film grain.
  const foregroundIs = (light: boolean) => {
    const screen = document.querySelector<HTMLCanvasElement>('.projected')!
    const { data } = screen.getContext('2d')!.getImageData(screen.width / 2, screen.height * 0.9, 1, 1)
    return (data[1] > 128) === light
  }
  const light = await page.evaluate(foregroundIs, true)
  const run = page.getByRole('button', { name: 'Run projector' })
  await run.click()
  await page.waitForFunction(foregroundIs, !light)
  await page.getByRole('button', { name: 'Pause projector' }).click()
  assert.ok(await run.isVisible())
}

async function request(page: Page) {
  const selected = page.locator('.book[aria-pressed=true]')
  const titles = await page.locator('.book strong').allTextContents()
  assert.equal(new Set(titles).size, 50)
  assert.equal(await selected.locator('strong').textContent(), 'Paris, Texas')
  await selected.press('ArrowRight')
  assert.equal(await selected.locator('strong').textContent(), 'Severance')
  await page.locator('.add').click()
  assert.equal(await page.locator('.station.done').count(), 5)
  assert.equal(await page.locator('#resolution').textContent(), '1080p')
  assert.equal(await page.locator('#folder-label').textContent(), 'TV')
  assert.equal(await page.locator('.detail').nth(2).textContent(), 'Severance (2022) - S01E01.mkv')
  await selected.press('ArrowLeft')
  assert.equal(await page.locator('.station.done').count(), 0)
  assert.equal(await page.locator('#folder-label').textContent(), 'Films')
  await page.locator('.station').last().click()
  assert.equal(await page.locator('.detail').nth(2).textContent(), 'Paris, Texas (1984).mkv')
}

async function tryExamples(page: Page) {
  const tabs = page.locator('.topics button')
  assert.deepEqual(await tabs.allTextContents(), examples.map(example => example.label))
  for (const [i, { command, data }] of examples.entries()) {
    await tabs.nth(i).click()
    assert.equal(await page.locator('#cli .command code').textContent(), command)
    await page.locator('#cli .copy-command').click()
    await page.locator('#cli .copy-command.copied').waitFor()
    assert.equal(await page.evaluate(() => window.copied), command)
    await page.locator('.data-swap').click()
    const json = page.locator('.values')
    assert.ok(await json.isVisible())
    assert.deepEqual(JSON.parse(await json.innerText()), data)
    await page.locator('.data-swap').click()
  }
}

async function exercise(width: number, scripting: boolean) {
  const page = await visit(width, scripting)
  const tour = page.locator('input[name=view]')
  assert.equal(await tour.count(), 4)
  const active = page.locator('.glass:visible')
  assert.equal(await active.count(), 1)
  const overview = await active.locator('img').getAttribute('src')
  assert.ok(overview)
  assert.ok(readFileSync(path.join(dist, overview)).equals(readFileSync('../assets/screens/home.png')),
    'The opening screenshot must match the README overview')
  if (scripting) {
    await accessible(page)
    await fits(page)
    await page.screenshot({ path: path.join(output, 'home-' + width + '.png'), fullPage: true })
  }
  const hero = page.locator('.hero')
  const command = hero.locator('.command')
  assert.equal(await command.locator('code').textContent(), commands[0])
  const copyInstall = hero.getByRole('button', { name: 'Copy install command' })
  if (scripting) {
    await projector(page)
    const run = hero.getByRole('link', { name: 'Try a request' })
    const box = await command.boundingBox()
    const button = await run.boundingBox()
    assert.ok(box && button && button.y >= box.y + box.height)
    await copyInstall.click()
    await hero.getByText('Copied', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.copied), commands[0])
    await run.click()
    assert.ok(await page.locator('.add').evaluate(el => el === document.activeElement))
    if (width === 390) await pinchShelf(page)
    await request(page)
  } else {
    assert.ok(await command.locator('code').isVisible())
    assert.ok(await command.locator('button').isHidden())
  }
  await tour.first().focus()
  await page.keyboard.press('ArrowRight')
  assert.ok(await tour.nth(1).isChecked())
  for (const name of ['Overview', 'Requests', 'Downloads', 'Library']) {
    await page.locator('label.selector').filter({ hasText: name }).click()
    assert.equal(await active.getAttribute('aria-label'), 'Enlarge ' + name + ' screenshot')
    await active.click()
    const dialog = page.getByRole('dialog', { name })
    await dialog.waitFor()
    const image = await dialog.locator('img').elementHandle()
    const loaded = await page.waitForFunction(el => el instanceof HTMLImageElement && el.complete && el.naturalWidth, image)
    assert.equal(await loaded.jsonValue(), width <= 640 ? 390 : 1440)
    if (name === 'Overview') await page.keyboard.press('Escape')
    else await dialog.getByRole('button', { name: 'Close' }).click()
    await dialog.waitFor({ state: 'hidden' })
  }
  if (scripting) {
    await active.click()
    await page.locator('dialog[open] [data-view=downloads]').click()
    await page.locator('#full-downloads').waitFor()
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('#downloads').isChecked())
    await tryExamples(page)
  }
  await compare(page)
  for (const summary of await page.locator('summary').all()) await summary.click()
  assert.equal(await page.locator('details:not([open])').count(), 0)
  const rows = await page.locator('.table-wrap tbody tr').all()
  assert.equal(rows.length, 8)
  for (const row of rows) {
    const name = await row.locator('th').evaluate(el => el.firstChild?.nodeValue?.toLowerCase())
    assert.ok(name)
    assert.deepEqual(await row.locator('td').allTextContents(), expected([name]).map(x => x.toFixed(1)))
  }
  await fits(page)
  if (scripting) await accessible(page)
  await page.locator('#readings button[aria-label=Close]').click()
  await page.locator('nav [commandfor=beta]').click()
  await fits(page)
  if (scripting) await accessible(page)
  const setup = page.locator('#beta')
  assert.deepEqual(await setup.locator('.terminal pre code').allTextContents(), commands)
  assert.equal(await setup.getByRole('link', { name: 'localhost:4747' }).getAttribute('href'), 'http://localhost:4747')
  const terminals = await setup.locator('.terminal').all()
  for (const terminal of terminals) {
    const copy = terminal.locator('[data-bw-tap=copy]')
    if (scripting) {
      await copy.click()
      await terminal.getByText('Copied', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => window.copied), await terminal.locator('pre code').textContent())
    } else {
      assert.ok(await copy.isHidden())
    }
  }
  await setup.getByRole('button', { name: 'Close' }).click()
  const source = 'https://github.com/codythatsme/arrtery/blob/main/'
  const links = await page.locator('a').evaluateAll(anchors => anchors.map(a => a.getAttribute('href')))
  for (const href of links) {
    assert.ok(href)
    if (href.startsWith(source)) assert.ok(existsSync('../' + href.slice(source.length)), href)
    if (href.startsWith('#')) assert.equal(await page.locator(href).count(), 1)
    if (href.startsWith('/')) assert.ok(existsSync(path.join(dist, href)), href)
  }
  const result = await page.goto(origin + '/missing')
  assert.equal(result?.status(), 404)
  await page.getByRole('link', { name: 'Back to arrtery' }).click()
  await page.locator('.hero h1').waitFor()
  await page.close()
  console.log('ok', width, scripting ? 'interactive' : 'without JavaScript')
}

// Keep a full-resolution sharing card beside the screenshots for the next refresh.
async function shareCard() {
  const page = await visit(1200)
  const domain = process.env.ARRTERY_WWW_DOMAIN
  if (!local && domain) {
    const canonical = 'https://' + domain + '/'
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), canonical)
    const image = await page.locator('meta[property="og:image"]').getAttribute('content')
    assert.ok(image?.startsWith(canonical) && existsSync(path.join(dist, new URL(image).pathname)))
  } else if (!local) {
    assert.equal(await page.locator('link[rel=canonical]').count(), 0)
    assert.ok(!existsSync('dist/sitemap.xml'))
  }
  await page.setViewportSize({ width: 1200, height: 630 })
  await page.addStyleTag({ content: `
    header, .actions, .demo { display:none }
    .hero { height:630px }
    .machine { top:50%; transform:translateY(-50%) }
    .words { margin:0 }
    .front { height:630px }` })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(output, 'share.png') })
  await page.close()
}

try {
  await shareCard()
  for (const width of [1440, 390]) await exercise(width, true)
  await exercise(320, false)
  const page = await visit(768)
  for (const width of [360, 480, 481, 641, 768, 928, 929, 1200, 1920]) {
    await page.setViewportSize({ width, height: 850 })
    await fits(page)
  }
  await zoom(page)
  await page.close()
  assert.deepEqual(errors, [])
  console.log('ok responsive layouts and local assets')
} finally {
  await browser.close()
}
