// Driven by tests/support/browser.blood. Only the test harness supplies these loopback addresses.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
async function told(mock, path = '', body, method = body ? 'POST' : 'GET') {
  const result = await fetch(mock + '/mock/' + path, {
    method,
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
  assert.ok(result.ok, 'Mock failed on ' + path)
  return result.json()
}
async function eventually(label, test, timeout = 60000) {
  const until = Date.now() + timeout
  do {
    if (await test()) return
    await delay(400)
  } while (Date.now() < until)
  throw Error('Timed out waiting for ' + label)
}
async function inspectMusic(p, name) {
  const row = p.page
    .locator('summary')
    .filter({ has: p.page.getByText(name, { exact: true }) })
    .first()
  await row.waitFor()
  if (!(await row.evaluate((el) => el.parentElement.open))) await row.click()
}
async function present(p, title) {
  await eventually(
    title,
    async () =>
      (await p.api('titles?words=' + encodeURIComponent(title))).titles.some(
        (t) => t.title === title && t.status === 'here',
      ),
    90000,
  )
}
async function connect(p, id, values, { edit = false, extra } = {}) {
  const part = (await p.api('parts')).parts.find((x) => x.id === id)
  assert.ok(part, id)
  const setup = p.page.locator('.step-slide:not([inert])')
  const onboarding = await setup.isVisible()
  if (onboarding && id === 'opensubtitles') await p.button('Set up ' + part.name)
  else if (onboarding && edit) await p.button('Edit ' + part.name)
  else if (edit)
    await p.page
      .getByRole('button', { name: /^Edit / })
      .filter({ hasText: part.name })
      .last()
      .click()
  else {
    if (!onboarding) {
      const add = p.page
        .locator('details')
        .filter({ has: p.page.getByLabel('Add ' + part.name, { exact: true }) })
      if ((await add.count()) && !(await add.evaluate((el) => el.open))) await add.locator('summary').click()
    }
    await p.button('Add ' + part.name)
  }
  const dialog = onboarding ? setup : p.page.getByRole('dialog').last()
  const action = edit ? 'Save connection' : 'Connect'
  async function fill(values, index) {
    for (const field of part.settings.filter(
      (f) => (!index || f.each) && (f.needed || ['port', 'plain', 'reserve'].includes(f.key)),
    )) {
      if (values[field.key] === undefined) continue
      const label =
        onboarding && field.key === 'name' && /^(user )?name$/i.test(field.label) ? 'Username' : field.label
      const input = dialog.getByLabel(label, { exact: true }).nth(index)
      await input.waitFor({ state: 'attached' })
      if (!(await input.isVisible()))
        await dialog
          .getByText(part.several ? 'Server options' : 'More options', { exact: true })
          .nth(index)
          .click()
      if (field.input === 'switch') {
        if (values[field.key]) await input.click()
      } else await input.fill(String(values[field.key]))
    }
  }
  await fill(values, 0)
  if (extra) {
    await p.button('Add ' + part.several)
    await fill(extra, 1)
  }
  await p.button('Test connection')
  await p.button(action)
  if (onboarding) await p.loc('button', action, dialog).waitFor({ state: 'hidden' })
  else await dialog.waitFor({ state: 'hidden' })
}
async function requests(p, custom) {
  await p.signIn()
  await p.see('imke.osei')
  await p.goto('requests')
  const film = p.page.locator('.inspector').filter({ hasText: 'Grandmother Versus the Moon' })
  await film.locator('summary').click()
  if (custom) {
    await film.getByLabel('Custom quality').check()
    await film.getByLabel('Resolution').selectOption('4k')
  }
  await p.button('Approve', film)
  await film.waitFor({ state: 'hidden' })
  await p.button('Decline', p.page.locator('.inspector').filter({ hasText: 'The Moth Department' }))
  await p.see('No pending requests')
  if (custom) {
    await p.goto('settings/people')
    const person = p.page
      .locator('.inspector')
      .filter({ has: p.page.locator('summary').filter({ hasText: 'imke.osei' }) })
    await person.locator('summary').click()
    await p.confirm('Always approve', person)
    await p.see('Require approval')
    await p.goto('watching')
    await p.see('Slow Thunder')
  }
}
async function match(p, label) {
  const row = p.page.getByRole('button', { name: /Match/ }).filter({ hasText: label }).last()
  await row.click()
  await row.waitFor({ state: 'hidden' })
}
async function configureFilms(p, mock) {
  const { services } = await told(mock)
  await connect(p, 'tmdb', services.tmdb, { edit: true })
}
async function saveLanguages(p, value) {
  await p.goto('settings/languages')
  await p.fill('Subtitle languages', value)
  await p.button('Save languages')
  await p.see('Saved')
}
export const scenarios = {
  real: async (p) => p.see('Create owner account'),
  terminal: async (p) => {
    const home = mkdtempSync(join(tmpdir(), 'arrtery-browser-cli-'))
    const exe = resolve(process.env.ARRTERY_BIN || join(import.meta.dirname, '../out/arrtery'))
    function run(args, code = 0, input = '') {
      const result = spawnSync(exe, [...args, '--server', p.base, '--json'], {
        cwd: home,
        env: { HOME: home, ARRTERY_CLIENT_HOME: join(home, 'cli') },
        input,
        encoding: 'utf8',
        timeout: 10000,
      })
      assert.equal(result.status, code, args[0] + ' exit code')
      return JSON.parse(result.stdout)
    }
    const quality = () => run(['settings', 'quality', 'show'])
    try {
      await p.signIn()
      await p.goto('settings/quality')
      run(['login', 'rowan', '--password-fd', '0'], 0, 'correct horse battery\n')
      await p.loc('button', 'Use dark theme').waitFor()
      run(['settings', 'theme', 'set', 'dark'])
      await p.button('Use light theme')
      await p.loc('button', 'Use dark theme').waitFor()
      const { theme, browsers } = run(['settings', 'theme', 'show']).data
      assert.equal(theme, 'dark')
      assert.equal(browsers[0].theme, 'light')

      const old = quality().meta.revision
      await p.page.getByLabel('TV episode resolution').selectOption('4k')
      await p.button('Save quality')
      await p.see('Saved')
      assert.equal(quality().data.tv.resolution, '4k')
      const edit = ['settings', 'quality', 'set', '--films-resolution', '720p']
      assert.equal(run([...edit, '--if-revision', old], 6).error.code, 'changed')

      const size = p.page.getByLabel('TV episode file size')
      await size.selectOption('small')
      run(edit)
      await p.see(/These settings changed elsewhere/)
      assert.ok(await p.loc('button', 'Save quality').isDisabled())
      assert.equal(await size.inputValue(), 'small')
      const current = quality().data
      assert.equal(current.films.resolution, '720p')
      assert.notEqual(current.tv.size, 'small')
      await p.button('Discard edits and reload')
      const film = p.page.getByLabel('Film resolution')
      await eventually('reloaded settings', async () => (await film.inputValue()) === '720p')
      assert.equal(await size.inputValue(), current.tv.size)
      run(['settings', 'quality', 'set', '--films-resolution', '1080p'])
      await eventually('live updates on a clean form', async () => (await film.inputValue()) === '1080p')
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  },
  'first-half': async (p, mock) => {
    const { services } = await told(mock)
    await p.loc('button', 'Press play').waitFor()
    await p.shoot('first-run-introduction')
    // Hold the intro in its idle state so a slow tap cannot race the end of playback.
    await p.page.clock.pauseAt((await p.page.evaluate(() => Date.now())) + 3000)
    await p.loc('button', 'Press play').tap()
    await p.page.clock.fastForward(2000)
    await p.page.locator('.intro-stage[data-phase="running"][data-idle]').waitFor()
    await p.loc('button', 'Skip').tap()
    await p.page.clock.resume()
    await p.loc('dialog', 'Welcome to arrtery').waitFor({ state: 'hidden' })
    await p.shoot('first-run-welcome')
    await p.create()
    for (const [label, folder] of [
      ['Films', 'films'],
      ['TV shows', 'tv'],
    ]) {
      await p.button('Choose ' + label + ' folder')
      await p.button(folder)
      await p.button('Use folder')
    }
    await p.shoot('first-run-folders')
    await p.button('Continue')
    await p.see('Step 3 of 7')
    const plex = (await p.api('parts')).parts.find((x) => x.id === 'plex')
    await p.button('Add ' + plex.name)
    await p.button('Sign in with ' + plex.name)
    const popup = p.context.waitForEvent('page')
    await p.loc('link', /Continue sign-in/).click()
    const auth = await popup
    await auth.locator('[data-who="rowan"]').click()
    await p.see('Signed in')
    await p.button('Test connection')
    await p.button('Connect')
    await p.button('Continue')
    await p.see('Step 4 of 7')
    await connect(p, 'newznab', services.newznab)
    await p.button('Continue')
    await p.see('Step 5 of 7')
  },
  'second-half': async (p, mock) => {
    const { services } = await told(mock)
    await p.signIn(true)
    await p.loc('heading', 'Downloaders').waitFor()
    await connect(p, 'sabnzbd', services.sabnzbd)
    await p.button('Continue')
    await p.loc('heading', 'Video quality').waitFor()
    await p.button('Continue')
    await p.loc('heading', 'Subtitles').waitFor()
    await p.loc('checkbox', 'English').check()
    await p.page.getByText('More languages', { exact: true }).click()
    await p.fill('Find a language', 'Dutch')
    await p.loc('checkbox', 'Dutch').check()
    await p.button('Done')
    await connect(p, 'opensubtitles', services.opensubtitles)
    await p.loc('heading', 'Review setup').waitFor()
    await p.confirm('Finish setup')
    await p.see('Recently added')
    await told(mock, 'trouble', undefined, 'DELETE')
    await eventually(
      'initial scan',
      async () => {
        const r = await p.api('recognition')
        return !r.busy && !r.first && r.titles === 4
      },
      120000,
    )
    await p.shoot('first-run-home')
  },
  'third-part': async (p) => {
    await p.signIn(true)
    await p.goto('recognition')
    await match(p, /Harbour Nine.*2017/)
    for (const folder of ['Holiday 2019', 'untitled folder']) {
      const panel = p.section(folder)
      await panel.getByText('Files and folders', { exact: true }).click()
      await p.confirm('Ignore', panel)
      await panel.waitFor({ state: 'hidden' })
    }
    await p.loc('link', /Kettle & Co/).click()
    const group = p.page
      .locator('.inspector')
      .filter({ hasText: /Match .*episodes/ })
      .first()
    await group.locator('summary').click()
    await group.locator('.action-row').first().click()
    await p.page.getByText('File options', { exact: true }).click()
    await p.confirm('Ignore video')
    await p.goto('settings/quality')
    await p.page.getByLabel('TV episode file size').selectOption('small')
    await p.button('Save quality')
    await p.see('Saved')
    await p.button('Sign out')
    await p.signIn(true)
  },
  'first-day': async (p, mock) => {
    await p.signIn()
    await p.goto('recognition')
    await told(mock, 'trouble', undefined, 'DELETE')
    await eventually('first scan', async () => !(await p.api('recognition')).first)
    await match(p, /Harbour Nine.*2025/)
  },
  'something-else': async (p) => {
    await p.signIn()
    await p.goto('library')
    await p.loc('link', /The Lodge Keeper/).click()
    await p.confirm('Change match')
    await match(p, /The Lodge Keeper.*2014/)
  },
  company: (p) => requests(p, false),
  'evening-together': (p) => requests(p, true),
  evening: async (p) => {
    await p.signIn()
    await p.add('Slow Thunder', '2013')
    await p.goto('questions')
    await p.fill('Archive password', 'tide 42')
    await p.button('Unlock download')
    await p.see('No unanswered questions')
    await present(p, 'Slow Thunder')
  },
  'evening-choosing': async (p) => {
    await p.signIn()
    await p.add('Copperwing')
    // The review names the download it will replace. Let the automatic choice start first.
    await p.see('Downloading')
    await p.button('Choose release')
    const release = p.page.locator('.inspector').filter({ hasText: '720p' }).first()
    await release.locator('summary').click()
    await p.confirm('Download release', release)
    await p.see('Download requested.')
    await p.goto('activity')
    await p.loc('tab', 'Downloads').click()
    const download = p.page.locator('.inspector').filter({ hasText: 'Copperwing' })
    await download.filter({ hasText: '720p' }).locator('summary').click()
    await p.confirm('Try next release')
    await eventually('replacement', async () => {
      const { now } = await p.api('downloads')
      return now.length === 1 && !now[0].name.includes('720p')
    })
    await download.filter({ hasNotText: '720p' }).locator('summary').waitFor()
    if (!(await download.evaluate((el) => el.open))) await download.locator('summary').click()
    await p.confirm('Cancel download', download)
    await p.see('No active downloads')
  },
  'evening-by-hand': async (p, mock) => {
    await p.signIn()
    await p.goto('activity')
    await p.loc('tab', 'Untracked').click()
    await p.page.locator('.inspector > summary').filter({ hasText: 'Marrow & Tin' }).click()
    await p.button('Import file')
    await present(p, 'Marrow & Tin')
    const { services } = await told(mock)
    const sab = services.sabnzbd
    const res = await fetch(
      sab.address +
        '/api?' +
        new URLSearchParams({ mode: 'queue', name: 'delete', value: 'all', output: 'json', apikey: sab.key }),
    )
    assert.ok(res.ok)
    await p.goto('questions')
    await p.see('Download again', 60000)
    await p.button('Download again')
    await p.see('No unanswered questions')
  },
  keyless: async (p, mock) => {
    await p.signIn()
    await p.goto('settings/connections')
    await configureFilms(p, mock)
    await eventually('film catalogue', async () => (await p.api('overview')).films.count === 2)
  },
  'setup-import': async (p) => {
    await p.signIn()
    async function read(name) {
      await p.button('Import from ' + name)
      await p.see('Check the address before you enter your API key.')
      await p.fill('Source API key', 'mock-preview')
      await p.button('Read preview')
      await p.loc('heading', name + ' preview').waitFor()
    }
    const music = p.loc('switch', 'Enable music tracking')
    await music.waitFor()
    assert.equal(await music.isChecked(), false)
    assert.equal(await p.loc('button', 'Import from Lidarr').count(), 0)
    await p.shoot('setup-music-off')
    await music.click()
    await p.loc('button', 'Import from Lidarr').waitFor()
    await p.shoot('setup-music-on')
    await p.loc('radio', 'Import').check()
    for (const app of ['Sonarr', 'Radarr', 'Lidarr']) {
      await read(app)
      await p.shoot('setup-' + app.toLowerCase())
      await p.button('Keep selection')
    }
    await p.button('Continue in dry run')
    await p.button('Skip for now')
    await read('Prowlarr')
    await p.loc('checkbox', /Harbour Index/).check()
    await p.button('Keep selection')
    await p.loc('heading', 'Search sites').waitFor()
    await p.button('Continue')
    await p.loc('heading', 'Downloaders').waitFor()
    await p.button('Skip for now')
    await p.loc('heading', 'Video quality').waitFor()
    for (const box of await p.page.getByRole('checkbox', { name: /Keep new downloads paused/ }).all())
      await box.check()
    await p.button('Continue')
    await p.loc('checkbox', 'English').uncheck()
    await p.button('Continue')
    await p.loc('heading', 'Tracking').waitFor()
    await p.button('Continue')
    await p.loc('heading', 'Review setup').waitFor()
    await p.shoot('setup-combined-import')
    await p.button('Apply import')
    const dialog = p.loc('dialog', 'Apply import?')
    await dialog.waitFor()
    for (const app of ['Sonarr', 'Radarr', 'Lidarr', 'Prowlarr'])
      await dialog.getByText(app, { exact: true }).waitFor()
    await p.shoot('setup-confirm-import')
    await p.button('Apply import', dialog)
    await p.see(/Import complete/)
    await p.confirm('Finish setup')
    await p.see('Overview')
    await p.loc('link', 'Music').click()
    await p.loc('button', /^Summer Parade/).click()
    await p.see('In Lidarr')
    await p.shoot('music-imported')
    await inspectMusic(p, 'Red Umbrellas')
    await p.button('Request Red Umbrellas')
    await p.button('Wanted')
    await inspectMusic(p, 'Red Umbrellas')
    await p.loc('button', 'Skip Red Umbrellas').waitFor()
    await p.button('Upcoming')
    await p.see('Pale Sun')
  },
  pairing: async (p, mock) => {
    await p.signIn()
    await p.goto('settings/keys')
    assert.ok(await p.loc('button', 'Connect client').isDisabled())
    await p.loc('link', 'Music tracking').click()
    await p.loc('switch', 'Enable music tracking').click()
    await p.button('Save changes')
    await p.see('Saved')
    await p.goto('settings/keys')
    const qr = p.page.locator('svg.pairing-qr')
    async function issue(button) {
      const issued = p.page.waitForResponse(p.base + 'api/clients/code')
      await p.button(button)
      const { code } = await (await issued).json()
      await qr.waitFor()
      await p.see('https://music.example.test:8443/arrtery')
      assert.ok(!(await p.page.content()).includes(code))
      const box = await qr.boundingBox()
      assert.ok(box && box.width >= 240 && box.height === box.width)
      return code
    }
    const payload = (code) =>
      JSON.stringify({ type: 'arrtery.connect', url: 'https://music.example.test:8443/arrtery', code })
    // Don't touch the desktop clipboard. Plain HTTP on a local network has no navigator.clipboard.
    const clipboard = (access) =>
      p.page.evaluate((access) => {
        window.copied = null
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: access === 'allowed' ? { writeText: async (text) => (window.copied = text) } : undefined,
        })
        document.execCommand = (command) => {
          if (access !== 'selection' || command !== 'copy') return false
          window.copied = getSelection().toString()
          return document.queryCommandEnabled('copy')
        }
      }, access)
    const text = p.loc('textbox', 'Pairing code')
    async function copies(code) {
      await p.button('Copy code')
      await p.loc('button', 'Code copied').and(p.page.locator(':focus')).waitFor()
      assert.equal(await p.page.evaluate(() => window.copied), payload(code))
      assert.equal(await p.page.locator('textarea').count(), 0)
      assert.equal(await text.count(), 0)
      assert.ok(!(await p.page.content()).includes(code))
      await p.loc('button', 'Copy code').waitFor()
    }
    async function copiesByHand(code) {
      await clipboard('blocked')
      await p.button('Copy code')
      await text.and(p.page.locator(':focus')).waitFor()
      assert.equal(await text.inputValue(), payload(code))
      const selected = await text.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd))
      assert.equal(selected, payload(code))
    }
    async function gone(code) {
      await text.waitFor({ state: 'hidden' })
      assert.equal(await p.loc('button', 'Copy code').count(), 0)
      assert.ok(!(await p.page.content()).includes(code))
    }
    async function redeem(code, status) {
      const r = await fetch(p.base + 'api/clients/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Arrtery': '1' },
        body: JSON.stringify({ code, name: 'Murmur' }),
      })
      assert.equal(r.status, status)
      await r.body.cancel()
    }
    const first = await issue('Connect client')
    await clipboard('allowed')
    await copies(first)
    await clipboard('selection')
    await copies(first)
    await copiesByHand(first)
    await p.button('Cancel')
    await qr.waitFor({ state: 'hidden' })
    await gone(first)
    await redeem(first, 410)
    const second = await issue('Connect client')
    await copiesByHand(second)
    await told(mock, 'clock', { advance: '2m' })
    await p.see(/Code expired/)
    await gone(second)
    await p.page.setViewportSize({ width: 390, height: 844 })
    const next = await issue('New code')
    await copiesByHand(next)
    await redeem(next, 200)
    await p.see(/Murmur connected/)
    await p.see(/Music only/)
    await qr.waitFor({ state: 'hidden' })
    await gone(next)
    await p.confirm('Revoke key')
    await p.loc('button', 'Revoke key').waitFor({ state: 'hidden' })
  },
  music: async (p) => {
    await p.signIn()
    await p.see('Overview')
    assert.equal(await p.loc('link', 'Music').count(), 0)
    await p.goto('settings/music')
    await p.loc('switch', 'Enable music tracking').click()
    await p.button('Save changes')
    await p.loc('link', 'Music').click()
    await p.see('Start your collection')
    await p.shoot('music-empty')
    await p.button('Import from Lidarr')
    await p.see('Check the address before you enter your API key.')
    await p.button('Back')
    await p.button('Find an artist, album or song')
    await p.fill('Artist name', 'Finch')
    await p.button('Search MusicBrainz')
    await p.see('Finch Avenue')
    await p.shoot('music-search')
    await inspectMusic(p, 'Finch Avenue')
    await p.button('Follow')
    await p.see('Evening Papers')
    assert.equal(await p.loc('button', 'Request Evening Papers').count(), 0)
    await inspectMusic(p, 'First Frost')
    await p.loc('button', 'Skip First Frost').waitFor()
    await inspectMusic(p, 'Evening Papers')
    await p.button('Request Evening Papers')
    await p.loc('button', 'Skip Evening Papers').waitFor()
    await p.button('Show all artists')
    await p.button('Add music')
    await p.loc('combobox', 'Search for').selectOption('album')
    await p.fill('Album name', 'Red Umbrellas')
    await p.button('Search MusicBrainz')
    await inspectMusic(p, 'Red Umbrellas')
    await p.button('Request album')
    await p.loc('dialog', 'Add music').waitFor({ state: 'hidden' })
    await inspectMusic(p, 'Red Umbrellas')
    await p.loc('button', 'Skip Red Umbrellas').waitFor()
    await p.button('Show all artists')
    await p.see('Finch Avenue')
    await p.loc('button', /^Summer Parade/).click()
    await p.see('Red Umbrellas')
    await p.shoot('music-collection')
    await p.page.setViewportSize({ width: 390, height: 844 })
    await p.page.emulateMedia({ colorScheme: 'dark' })
    await p.shoot('music-phone', { fullPage: true })
    await p.button('Wanted')
    await p.see('Evening Papers')
    await p.see('Red Umbrellas')
    await inspectMusic(p, 'Red Umbrellas')
    await p.button('Skip Red Umbrellas')
    await p.page.getByText('Red Umbrellas', { exact: true }).waitFor({ state: 'hidden' })
    await p.fill('Filter your collection', 'Finch')
    await p.see('Evening Papers')
    await p.loc('link', 'Music settings').click()
    await p.button('Import from Lidarr')
    await p.see('Check the address before you enter your API key.')
    await p.fill('Source API key', 'mock-preview')
    await p.button('Read preview')
    await p.see('Import monitoring')
    await p.shoot('music-lidarr-settings', { fullPage: true })
    await p.button('Turn on dry run')
    await p.confirm('Import music')
    await p.see(/Music imported/)
    assert.equal((await p.api('music')).total, 3)
    await p.button('Done')
    await p.loc('switch', 'Enable music tracking').click()
    await p.button('Save changes')
    await eventually('music tracking off', async () => !(await p.api('state')).music)
    await p.goto('music')
    await p.see('Music tracking is off')
  },
  songs: async (p) => {
    await p.signIn()
    await p.see('Overview')
    await p.loc('link', 'Music').click()
    await p.button('Add music')
    await p.loc('combobox', 'Search for').selectOption('song')
    await p.fill('Song title', 'High Street')
    await p.button('Search MusicBrainz')
    await p.see('High Street')
    await p.see('High Street (Live)')
    assert.equal(await p.loc('button', 'Request High Street by Summer Parade').count(), 0)
    await p.shoot('music-song-search')
    await inspectMusic(p, 'High Street (Live)')
    assert.equal(await p.loc('button', 'Request High Street by Summer Parade').count(), 0)
    await p.button('Request High Street (Live) by Summer Parade')
    await p.loc('dialog', 'Add music').waitFor({ state: 'hidden' })
    await inspectMusic(p, 'High Street (Live)')
    await p.loc('button', 'Stop tracking High Street (Live)').waitFor()
    await p.button('Add music')
    await p.loc('combobox', 'Search for').selectOption('album')
    await p.fill('Album name', 'Red Umbrellas')
    await p.button('Search MusicBrainz')
    await inspectMusic(p, 'Red Umbrellas')
    await p.button('Tracks on Red Umbrellas')
    await p.loc('checkbox', /^1\. High Street/).check()
    await p.loc('checkbox', /^2\. Bus Stop/).check()
    await p.shoot('music-tracks')
    await p.button('Request 2 songs')
    await p.see('Bus Stop')
    await p.see('High Street')
    await p.see('Red Umbrellas')
    await p.shoot('music-songs')
    await inspectMusic(p, 'High Street')
    await p.loc('button', 'Stop tracking High Street').waitFor()
    await inspectMusic(p, 'Red Umbrellas')
    await p.loc('button', 'Request Red Umbrellas').waitFor()
    await inspectMusic(p, 'Bus Stop')
    await p.button('Stop tracking Bus Stop')
    await p.loc('button', 'Request Bus Stop').waitFor()
    await p.fill('Filter your collection', 'Umbrellas')
    await p.loc('button', 'Request Bus Stop').waitFor({ state: 'hidden' })
    await inspectMusic(p, 'Red Umbrellas')
    await p.button('Tracks on Red Umbrellas')
    const first = p.loc('checkbox', /^1\. High Street/)
    await first.waitFor()
    assert.ok((await first.isChecked()) && (await first.isDisabled()))
    await p.loc('checkbox', /^2\. Bus Stop/).check()
    await p.page.setViewportSize({ width: 390, height: 844 })
    await p.page.emulateMedia({ colorScheme: 'dark' })
    await p.shoot('music-tracks-phone')
    await p.button('Request 1 song')
    await p.loc('dialog', 'Choose songs').waitFor({ state: 'hidden' })
    await inspectMusic(p, 'Bus Stop')
    await p.loc('button', 'Stop tracking Bus Stop').waitFor()
    await p.button('Songs')
    await p.page.getByText('Red Umbrellas', { exact: true }).waitFor({ state: 'hidden' })
    await p.shoot('music-songs-phone', { fullPage: true })
    await p.fill('Filter your collection', 'live')
    await p.page.getByText('High Street', { exact: true }).waitFor({ state: 'hidden' })
    await inspectMusic(p, 'High Street (Live)')
    await p.loc('button', 'Stop tracking High Street (Live)').waitFor()
    assert.equal((await p.api('music')).songs.length, 3)
  },
  'keyless-setup': async (p, mock) => {
    await p.signIn()
    await p.see('Add a TMDB key to identify films')
    await p.button('Film and TV catalogues')
    await configureFilms(p, mock)
    await p.button('Done')
    await p.page.getByText('More options', { exact: true }).click()
    await p.button('Swap folders')
    await p.see(/forget matches/)
    await p.button('Continue')
    await p.button('Change library folders')
    for (const step of ['Media server', 'Search sites', 'Downloaders']) {
      await p.loc('heading', step).waitFor()
      await p.button('Skip for now')
    }
    await p.loc('heading', 'Video quality').waitFor()
    await p.button('Continue')
    await p.loc('heading', 'Subtitles').waitFor()
    await p.loc('checkbox', 'English').uncheck()
    await p.button('Continue')
    await p.confirm('Finish setup')
    await eventually('all titles', async () => {
      const d = await p.api('overview')
      return d.films.count === 6 && d.shows.count === 2
    })
  },
  'change-it-all': async (p, mock) => {
    await p.signIn()
    await p.goto('settings/connections')
    const { services } = await told(mock)
    await connect(p, 'newznab', services.newznab2)
    const sources = p.section('Search sites')
    await p.button(/^Move .* up$/, sources)
    await eventually(
      'site order',
      async () =>
        (await p.api('connections')).connections.find((c) => c.role === 'source').settings.address ===
        services.newznab2.address,
    )
    const existing = sources
      .locator('.row')
      .filter({ hasText: services.newznab.address, hasNotText: services.newznab2.address })
      .last()
    await p.button(/^Edit /, existing)
    await p.confirm('Disconnect')
    await p.page.getByRole('dialog').waitFor({ state: 'hidden' })
    await p.goto('settings/quality')
    await p.page.getByLabel('TV episode resolution').selectOption('4k')
    await p.button('Save quality')
    await p.see('Saved')
    await saveLanguages(p, 'en, fr')
    await p.goto('settings/advanced')
    await p.fill('Excluded words', 'screener')
    await p.button('Save changes')
    await p.see('Saved')
    await p.goto('settings/keys')
    await p.fill('Key name', 'Doorbell')
    await p.button('Create key')
    await p.button('Done')
    await p.goto('settings/password')
    await p.fill('Current password', 'correct horse battery')
    await p.fill('New password', 'another sentence entirely')
    await p.confirm('Change password')
    await p.see(/Password changed/)
    await p.button('Sign out')
    await p.see('Sign in')
  },
  subtitles: async (p) => {
    await p.signIn()
    await p.goto('library')
    await p.loc('link', /Copperwing/).click()
    await p.button('Subtitles')
    await p.confirm('Remove subtitles')
    await p.page.getByRole('combobox', { name: 'Language' }).selectOption('de')
    await p.page.locator('.inspector').filter({ hasText: 'Use subtitles' }).first().locator('summary').click()
    await p.confirm('Use subtitles')
    await p.see('Subtitles requested.')
    await saveLanguages(p, 'en, nl')
  },
  'moving-over': async (p, mock) => {
    const { services } = await told(mock)
    await p.signIn()
    await p.goto('settings/connections')
    await connect(
      p,
      'usenet',
      { ...services.news, plain: true },
      { extra: { ...services.news2, plain: true, reserve: true } },
    )
    await p.button(/^Move .* up$/, p.section('Downloaders'))
    await told(mock, 'sab', { seconds: 1 })
    await present(p, 'Copperwing')
    await p.page
      .getByRole('button', { name: /^Edit / })
      .filter({ hasText: 'SABnzbd' })
      .last()
      .click()
    await p.confirm('Disconnect')
    await p.page.getByRole('dialog').waitFor({ state: 'hidden' })
    await p.add('Two Moons over Kessel')
    await told(mock, 'news', { seconds: 1 })
    await present(p, 'Two Moons over Kessel')
  },
  'one-product': async (p, mock) => {
    await p.signIn()
    await p.add('Copperwing')
    await present(p, 'Copperwing')
    await told(mock, 'watching', {
      who: 'imke',
      unit: 'copperwing',
      at: 600,
      player: 'Living room',
      product: 'TV App',
    })
    await p.goto('')
    await p.see('imke.osei')
    await told(mock, 'watchlist', { who: 'teodor', title: 'eleven-doors-down' })
    await p.goto('requests')
    await p.button('Approve')
    await p.see('No pending requests')
    await p.add('Harbour Nine', '2025')
    await p.goto('questions')
    await p.page.locator('section.panel .row button').first().click()
    await p.button('Apply answer')
    await present(p, 'Harbour Nine')
    await told(mock, 'sab', { seconds: 1 })
    await p.add('Orbital Janitors')
    await present(p, 'Orbital Janitors')
    await told(mock, 'clock', { advance: '95m' })
    await eventually('episode in media library', async () =>
      (await told(mock, 'library')).plex.files.some((f) => f.path.includes('The Tidewater Office')),
    )
  },
  'one-product-desk': async (p) => {
    await p.signIn()
    await p.see('The Tidewater Office')
    await p.goto('library')
    await p.loc('link', /Eleven Doors Down/).click()
    await p.see(/teodorv/)
  },
  updating: async (p) => {
    await p.signIn()
    await p.goto('settings/about')
    const toggle = p.loc('switch', 'Check for updates daily')
    if ((await toggle.getAttribute('aria-checked')) === 'false') await toggle.click()
    const newest = await p.loc('link', /^Version /).innerText()
    const restarted = p.page.waitForEvent('framenavigated', {
      predicate: (frame) => frame === p.page.mainFrame(),
      timeout: 90000,
    })
    await p.confirm('Install update')
    await restarted
    await p.see(newest.replace('Version', 'arrtery'), 90000)
  },
}
