// Run the built site without a server. Pass a local Alchemy URL to exercise the same checks there.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { unzipSync } from 'fflate'
import { chromium, type Page } from 'playwright-core'
import type { Manifest, Sample } from './benchmarks/measure.ts'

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
  const outside = await page.evaluate(() => {
    const items = document.querySelectorAll('h1,h2,p,nav a,label,summary,table,pre,.actions,.panel')
    return [...items].filter(el => {
      const box = el.getBoundingClientRect()
      return box.width && (box.left < -1 || box.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1)
    }).map(el => [el.tagName, el.className, el.textContent?.slice(0, 48)])
  })
  assert.deepEqual(outside, [], 'Layout at ' + page.viewportSize()?.width + 'px')
}

const kit = unzipSync(readFileSync('dist/benchmark-kit.zip'))
assert.deepEqual(Object.keys(kit).sort(), ['README.md', 'images.json', 'measure.ts', 'results.json'])
for (const [name, bytes] of Object.entries(kit)) {
  assert.ok(readFileSync('benchmarks/' + name).equals(bytes), name + ' differs in the benchmark kit')
}

// Independently calculate each series from the same readings that a visitor downloads.
type Measurements = Manifest & { samples: Record<string, Sample[]>[] }
const measurements: Measurements = JSON.parse(readFileSync('dist/benchmarks.json', 'utf8'))
const manifest: Manifest = JSON.parse(readFileSync('benchmarks/images.json', 'utf8'))
assert.deepEqual(measurements, JSON.parse(readFileSync('benchmarks/results.json', 'utf8')))
assert.equal(measurements.commit, manifest.commit)
for (const [name, { image_digest, ...image }] of Object.entries(measurements.images)) {
  assert.match(image_digest ?? '', /^[a-f0-9]{64}$/)
  assert.deepEqual(image, manifest.images[name])
}
const { samples } = measurements
assert.equal(samples.length, 5)
for (const run of samples) {
  for (const name of Object.keys(manifest.images)) assert.equal(run[name].length, 13)
}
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
    await page.locator('label[for="' + id + '"]').click()
    const theirs = expected(id === 'core' ? core : [...core, 'pulsarr', id])
    const panel = page.locator('.panel:visible')
    assert.equal(await panel.count(), 1)
    const charts = await panel.locator('.chart').all()
    assert.equal(charts.length, 2)
    for (const [i, chart] of charts.entries()) {
      const suffix = i === 0 ? ' MiB' : ' ms'
      const values = [ours[i], theirs[i]]
      assert.deepEqual(await chart.locator('strong').allTextContents(), values.map(value => value.toFixed(1) + suffix))
      const fractions = await chart.locator('rect').evaluateAll(bars =>
        bars.map(b => b.getBoundingClientRect().width / b.closest('svg')!.getBoundingClientRect().width))
      assert.equal(fractions.length, 2)
      fractions.forEach((fraction, j) => assert.ok(Math.abs(fraction - values[j] / Math.max(...values)) < .001))
    }
  }
}

async function exercise(width: number, scripting: boolean) {
  const page = await visit(width, scripting)
  const tour = page.locator('input[name=view]')
  assert.equal(await tour.count(), 4)
  const active = page.locator('.still:visible')
  assert.equal(await active.count(), 1)
  const overview = await active.locator('img').getAttribute('src')
  assert.ok(overview)
  assert.ok(readFileSync(path.join(dist, overview)).equals(readFileSync('../assets/screens/home.png')),
    'The opening screenshot must match the README overview')
  if (scripting) {
    await accessible(page)
    await page.screenshot({ path: path.join(output, 'home-' + width + '.png'), fullPage: true })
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
    else await dialog.getByRole('button').click()
    await dialog.waitFor({ state: 'hidden' })
  }
  await compare(page)
  for (const summary of await page.locator('summary').all()) await summary.click()
  assert.equal(await page.locator('details:not([open])').count(), 0)
  const rows = await page.locator('tbody tr').all()
  assert.equal(rows.length, 8)
  for (const row of rows) {
    const name = await row.locator('th').evaluate(el => el.firstChild?.nodeValue?.toLowerCase())
    assert.ok(name)
    assert.deepEqual(await row.locator('td').allTextContents(), expected([name]).map(x => x.toFixed(1)))
  }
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
  const links = await page.locator('a').evaluateAll(anchors => anchors.map(a => a.getAttribute('href')))
  for (const href of links) {
    assert.ok(href)
    if (href.startsWith('#')) assert.equal(await page.locator(href).count(), 1)
    if (href.startsWith('/')) assert.ok(existsSync(path.join(dist, href)), href)
  }
  const result = await page.goto(origin + '/missing')
  assert.equal(result?.status(), 404)
  await page.getByRole('link', { name: 'Back to arrtery' }).click()
  await page.locator('h1 em').waitFor()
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
    const sitemap = readFileSync('dist/sitemap.xml', 'utf8')
    assert.deepEqual(sitemap.match(/<loc>[^<]*<\/loc>/g), ['<loc>' + canonical + '</loc>'])
  } else if (!local) {
    assert.equal(await page.locator('link[rel=canonical]').count(), 0)
    assert.ok(!existsSync('dist/sitemap.xml'))
  }
  await page.setViewportSize({ width: 1200, height: 630 })
  await page.addStyleTag({ content: `
    .masthead nav, .github, .selector, .actions { display: none }
    .masthead { border: 0 }
    .brand { font-size: 48px }
    .hero { padding-top: 26px }
    .intro h1 { font-size: 80px }
    .intro .summary { font-size: 21px }
    .still { aspect-ratio: 1440/990 }` })
  await page.screenshot({ path: path.join(output, 'share.png') })
  await page.close()
}

try {
  await shareCard()
  for (const width of [1440, 390]) await exercise(width, true)
  await exercise(320, false)
  const page = await visit(768)
  for (const width of [360, 640, 641, 768, 816, 817, 992, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 850 })
    await fits(page)
  }
  await page.close()
  assert.deepEqual(errors, [])
  console.log('ok responsive layouts and local assets')
} finally {
  await browser.close()
}
