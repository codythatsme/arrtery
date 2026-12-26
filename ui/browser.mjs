#!/usr/bin/env node
// The real browser build in headless Chromium, in front of ui/serve.py.
//
//     ui/browser.mjs [--out out/ui] [--web out/web] [NAME…]
//     ui/browser.mjs --server http://127.0.0.1:4747/          the real one, which nobody has set up yet
//     ui/browser.mjs --server … --world http://127.0.0.1:4748/ first-half second-half third-part
//                                                             all of setup, against the real server and the pretend world
//
// Walks through setup with taps and typing, uses the app with a mouse, and scrolls it by touch over plain
// http from another name, where a browser gives a page less. Writes browser-*.png and fails loudly.
// It uses the Chromium that `./dev setup` fetched, or Playwright's, or the one ARRTERY_CHROME names.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ui = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, usual) => { const at = args.indexOf(name); return at < 0 ? usual : args.splice(at, 2)[1]; };
const out = path.resolve(flag('--out', path.join(ui, '../out/ui')));
const web = path.resolve(flag('--web', path.join(ui, '../out/web')));
const real = flag('--server', '');
const world = flag('--world', '').replace(/\/$/, '');
fs.mkdirSync(out, { recursive: true });

function chromium() {
  if (process.env.ARRTERY_CHROME) return process.env.ARRTERY_CHROME;
  for (const home of ['.cache/arrtery/tools', 'Library/Caches/ms-playwright', '.cache/ms-playwright'].map((p) => path.join(os.homedir(), p))) {
    if (!fs.existsSync(home)) continue;
    for (const kind of fs.readdirSync(home).filter((n) => /^chrom(e|ium)/.test(n)).sort().reverse()) {
      for (const inner of fs.readdirSync(path.join(home, kind))) {
        for (const name of ['chrome-headless-shell', 'headless_shell', 'chrome']) {
          const tool = path.join(home, kind, inner, name);
          if (fs.existsSync(tool)) return tool;
        }
      }
    }
  }
  throw new Error('No Chromium found. Run ./dev setup, or set ARRTERY_CHROME to one.');
}

// A shared machine that draws without a GPU, beside five other parts of ./dev verify, needs longer for everything.
const PATIENCE = process.env.CI ? 3 : 1;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const firstLine = (stream, match) => new Promise((done, fail) => {
  let said = '';
  stream.on('data', (d) => { said += d; const m = said.match(match); if (m) done(m[0]); });
  stream.on('end', () => fail(new Error(`ended before saying ${match}: ${said.slice(-400)}`)));
});

/** One browser, one page, one pretend server. Everything it starts, it stops. `early` begins before the app is there. */
async function visit({ fresh = false, cut = false, size, touch = false, dark = false, host = '127.0.0.1', at = '', language = '', early = false, first = () => {} }, play) {
  const serve = (...more) => spawn('python3', [path.join(ui, 'serve.py'), '--web', web, ...(fresh ? ['--fresh'] : []), ...(cut ? ['--cut'] : []), ...more], { stdio: ['ignore', 'pipe', 'inherit'] });
  let server = real ? undefined : serve();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'arrtery-browser-'));
  let browser;
  try {
    const base = real || await firstLine(server.stdout, /http:\S+/);
    const port = new URL(base).port;
    browser = spawn(chromium(), ['--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-background-networking', ...(process.env.CI ? ['--no-sandbox'] : []), '--host-resolver-rules=MAP arrtery.test 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const socket = new WebSocket(await firstLine(browser.stderr, /ws:\/\/\S+/));
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
    let id = 0;
    const waiting = new Map(), trouble = [], pressed = [];
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') trouble.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      // What the page's own Content-Security-Policy forbids is only said here.
      else if (m.method === 'Log.entryAdded' && m.params.entry.source === 'security') trouble.push(m.params.entry.text);
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') trouble.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    };
    const call = (method, params = {}, sessionId) => new Promise((done, fail) => {
      waiting.set(++id, (m) => (m.error ? fail(new Error(`${method}: ${m.error.message}`)) : done(m.result)));
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const { targetInfos } = await call('Target.getTargets');
    const { sessionId } = await call('Target.attachToTarget', { targetId: targetInfos.find((t) => t.type === 'page').targetId, flatten: true });
    const send = (method, params) => call(method, params, sessionId);
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: touch ? 2 : 1, mobile: touch });
    if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    // As on a phone of some years ago, or on a machine where nine others draw as well.
    if (process.env.ARRTERY_SLOW_PAGE) await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.ARRTERY_SLOW_PAGE) });
    if (language) {
      const { userAgent } = await call('Browser.getVersion');
      await send('Emulation.setUserAgentOverride', { userAgent, acceptLanguage: language });
      await send('Emulation.setLocaleOverride', { locale: language });
    }
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });

    const page = {
      trouble, send, sleep,
      /** The server goes away, and comes back at the same address. */
      async leave() { server.kill(); await new Promise((done) => server.on('exit', done)); },
      async back() { server = serve('--port', port); await firstLine(server.stdout, /http:\S+/); },
      async key(key) {
        const code = { Tab: 9, Enter: 13 }[key];
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, ...(key === 'Enter' ? { text: '\r' } : {}) });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
        await sleep(120);
      },
      /** On to the next thing, however long a slow machine takes to draw it. */
      async tab() {
        const before = await page.focus();
        await page.key('Tab');
        for (const end = Date.now() + 3000; Date.now() < end && (await page.focus()) === before;) await sleep(50);
        return page.focus();
      },
      /** What has the keyboard, by the name a screen reader says. */
      focus: () => page.run(`(() => {
        const e = document.activeElement, id = e?.getAttribute('aria-activedescendant'), it = id ? document.getElementById(id) : e;
        return (it?.getAttribute('aria-label') || it?.innerText || it?.placeholder || '').replace(/\\s+/g, ' ').trim();
      })()`),
      dev: (what, body = []) => fetch(`${base}dev/${what}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json()),
      async run(code) {
        const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      },
      words: () => page.run(`document.querySelector('[data-rune-a11y]')?.innerText ?? ''`),
      async until(what, test, ms = 15000) {
        for (const end = Date.now() + ms * PATIENCE; Date.now() < end; await sleep(50)) if (await test()) return;
        await page.picture('failed').catch(() => {});
        throw new Error(`waited too long for ${what}. Pressed last: ${pressed.slice(-4).join(', ')}. At ${await page.run('location.hash')}. On screen: ${(await page.words()).replace(/\s+/g, ' ').slice(0, 500)} ${trouble.slice(0, 3).join(' | ')}`);
      },
      see: (words) => page.until(JSON.stringify(words), async () => (await page.words()).replace(/\s+/g, ' ').includes(words)),
      /** All of what begins with these words is in the window, and nobody has to scroll to read it. */
      shows: (start) => page.until(`${JSON.stringify(start)} to be in the window`, () => page.run(`(() => {
        window.dispatchEvent(new Event('beforeprint'));
        const all = [...document.querySelectorAll('[data-rune-a11y] *')].filter((e) => (e.getAttribute('aria-label') || e.innerText || '').replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(start)}));
        const rects = all.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height).sort((a, b) => a.width * a.height - b.width * b.height);
        return rects.length > 0 && rects[0].top >= 0 && rects[0].bottom <= innerHeight;
      })()`)),
      /** The middle of the thing with this name, as a screen reader would find it. What a screen reader is told follows the
          picture by a quarter of a second, and by up to a whole one while something moves. So when a line comes in above, a
          button is said to be where it was, and a press there hits what is there now. Asked to print, the page tells at once. */
      async where(name, role = '') {
        let found;
        await page.until(`something called ${JSON.stringify(name)}`, async () => {
          found = await page.run(`(() => {
            window.dispatchEvent(new Event('beforeprint'));
            for (const e of document.querySelectorAll('[data-rune-a11y] *')) {
              const called = (e.getAttribute('aria-label') || e.innerText || e.placeholder || '').replace(/\\s+/g, ' ').trim();
              if (called !== ${JSON.stringify(name)}) continue;
              const role = e.getAttribute('role') || e.tagName.toLowerCase();
              if (${JSON.stringify(role)} && role !== ${JSON.stringify(role)}) continue;
              const r = e.getBoundingClientRect();
              if (!r.width || !r.height) continue;
              const x = r.x + r.width / 2, y = r.y + r.height / 2;
              // What stays at the bottom, such as Done, lies over what is scrolled beneath it.
              const under = [...document.querySelectorAll('[data-rune-a11y] :is(button, a, [role=button], [role=link])')].some((o) => {
                if (o === e || o.contains(e) || e.contains(o)) return false;
                const c = o.getBoundingClientRect();
                return c.width && x >= c.left && x <= c.right && y >= c.top && y <= c.bottom;
              });
              return { x, y, under };
            }
          })()`);
          return found;
        });
        return found;
      },
      /** The same once it has stood still for half a second. While a list springs back from beyond its end, what a screen
          reader is told stays as it was for up to a third of one, and a press would go to where the thing no longer is. */
      async resting(name, role) {
        let at = await page.where(name, role);
        for (let i = 0, same = 0; i < 100 && same < (process.env.CI ? 12 : 6); i++) {
          await sleep(80);
          // Time alone proves nothing: on a busy machine half a second can pass without a picture, and then everything seems
          // to stand still while it is about to move.
          await page.run(`new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); setTimeout(done, 2000); }).then(() => 0)`);
          const next = await page.where(name, role);
          same = Math.abs(next.x - at.x) + Math.abs(next.y - at.y) < 0.5 ? same + 1 : 0;
          at = next;
        }
        return at;
      },
      async press(name, role) {
        // A field that was found wrong has the keyboard already, and is no longer where the others are.
        if (role === 'textbox' && (await page.focus()) === name) return;
        let { x, y, under } = await page.resting(name, role);
        // For a moment after somebody goes from a page they had scrolled to another one, a screen reader is told of the new page
        // as if it were scrolled too. Nobody presses what is above the window.
        for (const end = Date.now() + 5000 * PATIENCE; y < 0 && Date.now() < end;) ({ x, y, under } = await page.resting(name, role));
        // A person scrolls to what is further down. The bars cover a little at both ends.
        for (let i = 0; i < 12 && (under || y > size[1] - (i ? 160 : 80)); i++) {
          const before = y;
          const by = Math.min(y - size[1] / 2, size[1] * 0.55);
          if (touch) await page.drag(size[1] * 0.75, size[1] * 0.75 - by);
          else {
            // The wheel turns where the mouse is. Left where the last button was, it may be over a note that has just come up.
            for (const type of ['mouseMoved', 'mouseWheel']) await send('Input.dispatchMouseEvent', { type, x: size[0] / 2, y: size[1] / 2, ...(type === 'mouseWheel' ? { deltaX: 0, deltaY: by } : {}) });
          }
          ({ x, y, under } = await page.resting(name, role));
          // What stands still at the bottom is within reach already.
          if (y === before) break;
        }
        pressed.push(`${JSON.stringify(name.slice(0, 40))} at ${Math.round(x)} ${Math.round(y)}`);
        if (touch) {
          await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          await sleep(40);
          await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } else {
          for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
        }
      },
      async type(name, words) {
        await page.press(name, 'textbox');
        await sleep(150);
        await send('Input.insertText', { text: words });
        await sleep(100);
      },
      async drag(from, to) {
        const x = size[0] / 2, steps = 16;
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
        for (let i = 1; i <= steps; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from + ((to - from) * i) / steps }] }); await sleep(16); }
        await sleep(80);
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(600);
      },
      /** Runs something on the page that was opened beside this one, until it answers true, and closes that page. */
      async beside(match, code) {
        let other;
        await page.until(`another page at ${match}`, async () => (other = (await call('Target.getTargets')).targetInfos.find((t) => t.type === 'page' && t.url.includes(match))));
        const there = (await call('Target.attachToTarget', { targetId: other.targetId, flatten: true })).sessionId;
        await page.until(`the page at ${match} to do its part`, async () => (await call('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }, there)).result?.value === true);
        await call('Target.closeTarget', { targetId: other.targetId });
      },
      /** How busy the page is while nobody touches it, as a part of one processor. */
      async busy() {
        await send('Performance.enable');
        const spent = async () => (await send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
        await sleep(1500);
        const before = await spent();
        await sleep(2000);
        return ((await spent()) - before) / 2;
      },
      async picture(name) {
        await sleep(700);
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(out, `browser-${name}.png`), Buffer.from(data, 'base64'));
      },
    };
    await first(page);
    const began = Date.now();
    await send('Page.navigate', { url: `http://${host}:${port}/${at}` });
    if (!early) await page.until('the app', () => page.run(`!!document.querySelector('[data-rune-a11y]')?.innerText.trim()`), 30000);
    if (!early) console.log(`  on screen after ${Date.now() - began} ms, ${await page.run(`isSecureContext ? 'a secure page' : 'plain http'`)}, ${await page.run(`navigator.gpu ? 'WebGPU offered' : 'no WebGPU'`)}`);
    await play(page);
    if (trouble.length && !page.expects) throw new Error(`the page complained: ${trouble.slice(0, 5).join('\n')}`);
  } finally {
    browser?.kill();
    server?.kill();
    await sleep(300);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

const equal = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); };

/** The whole name of something that goes on with what is not known here. */
const named = async (p, start, role = '*') => {
  const find = () => p.run(`[...document.querySelectorAll('[data-rune-a11y] ${role === '*' ? '*' : `[role="${role}"], [data-rune-a11y] ${role}`}')].map((e) => (e.getAttribute('aria-label') || e.innerText || '').replace(/\\s+/g, ' ').trim()).filter((n) => n.startsWith(${JSON.stringify(start)})).sort((a, b) => a.length - b.length)[0]`);
  await p.until(`something that begins with ${JSON.stringify(start)}`, find);
  return find();
};


const plays = {
  // Seven steps, by touch, from nothing to the front page.
  setup: () => visit({ fresh: true, size: [390, 844], touch: true, dark: true }, async (p) => {
    await p.see('Welcome. Let’s make this yours.');
    await p.press('Start', 'button');
    await p.see('What should arrtery call you?');
    await p.type('Your name', 'Robin');
    await p.type('A password', 'short');
    await p.press('Start', 'button');
    await p.see('Make it at least 8 characters.');
    await p.type('A password', ' but long enough');
    await p.press('Start', 'button');
    await p.see('Where do your shows and films live?');
    await p.press('Choose the folder for shows', 'button');
    await p.press('Open media', 'button');
    await p.press('Open tv', 'button');
    await p.press('Use /media/tv', 'button');
    await p.see('1,284 videos');
    // It begins beside the other one.
    await p.press('Choose the folder for films', 'button');
    await p.press('Open films', 'button');
    await p.press('Use /media/films', 'button');
    await p.see('312 videos');
    await p.press('Continue', 'button');
    await p.see('What do you watch with?');
    // Closing the page here must not lose anything.
    await p.send('Page.reload');
    await p.see('What do you watch with?');
    await p.press('Plex Signs in through plex.tv and finds your server.', 'button');
    await p.press('Sign in with Plex', 'button');
    await p.see('Your Plex is connected.');
    await p.press('Continue', 'button');
    await p.see('Where should arrtery look?');
    await p.press('Newznab site Any Usenet search site. Your account there shows an API address and key.', 'button');
    await p.type('API address', 'https://api.example.org');
    await p.type('API key', 'wrong');
    await p.press('Connect', 'button');
    await p.see('it does not accept this key.');
    await p.picture('setup-wrong');
    await p.press('Show api key', 'button');
    await p.press('API key', 'textbox');
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: process.platform === 'darwin' ? 4 : 2, commands: ['selectAll'] });
    await p.send('Input.insertText', { text: 'a-good-key' });
    await p.press('Connect', 'button');
    await p.see('Your Newznab site is connected.');
    await p.press('Continue', 'button');
    await p.see('What does the downloading?');
    await p.press('Do this later', 'button');
    await p.see('How good should it look?');
    // The browser's own Back goes one question back, and does not leave.
    await p.run('history.back()');
    await p.see('What does the downloading?');
    await p.press('SABnzbd Downloads from Usenet. Already running somewhere? Point arrtery at it.', 'button');
    await p.see('Connect your SABnzbd.');
    await p.run('history.back()');
    await p.see('What does the downloading?');
    await p.press('Do this later', 'button');
    await p.see('How good should it look?');
    // However far down one question was read, the next one begins with its first words.
    const top = (await p.resting('How good should it look?')).y;
    await p.drag(620, 180);
    const scrolled = (await p.resting('How good should it look?')).y;
    if (scrolled > top - 60) throw new Error(`there was nothing to scroll: ${top} and then ${scrolled}`);
    await p.press('Continue', 'button');
    await p.see('Which subtitles do you like to have?');
    const next = (await p.resting('Which subtitles do you like to have?')).y;
    if (next < top - 40) throw new Error(`the next question begins at ${next}, and this one began at ${top}`);
    await p.press('Dutch', 'checkbox');
    await p.press('Continue with English and Dutch', 'button');
    await p.see('Where do subtitles come from?');
    await p.press('Do this later', 'button');
    await p.see('That’s everything.');
    await p.picture('setup-done');
    await p.press('Open arrtery', 'button');
    // The first day: the count grows by itself, and posters appear.
    await p.see('recognised.');
    const known = async () => Number(((await p.words()).match(/([\d,.]+) of [\d,.]+ recognised/) ?? [])[1]?.replace(/\D/g, '') ?? 0);
    const before = await known();
    await p.until('more to be recognised', async () => (await known()) > before + 100);
    await p.picture('first-day');
    await p.press('Six titles need a word from you. “Harbour Nine”: Two films are called this, and nothing here says which year.', 'link');
    await p.see('Which film is this?');
    await p.press('Harbour Nine 2017 The last harbour pilot has a ship nobody ordered.', 'button');
    await p.see('Which show is this?');
    await p.press('Ask me later', 'button');
    await p.see('slow thndr');
    await p.type('Something else? Look it up', 'moon');
    await p.press('Grandmother Versus the Moon 2024', 'button');
    await p.see('holiday 2019');
    await p.picture('unclear');
    await p.press('Ask me later', 'button');
    await p.see('the boat.mp4');
    await p.press('Ask me later', 'button');
    // A season whose numbers are not those of the list is one question, and one press.
    await p.see('Season 2 of Kitchen for Strangers');
    await p.see('Burnt Sugar');
    await p.picture('season');
    await p.press('Take these 7', 'button');
    // The one that nobody could guess is what is left of it.
    await p.see('Which episode is this?');
    await p.press('Last Orders. Season 2, episode 8. Not here yet', 'button');
    await p.see('Season 1 of Kitchen for Strangers');
    const told = (await p.dev('asked')).filter((a) => a.startsWith('POST /api/titles/24/match'));
    equal(told.length, 2, 'eight videos in two goes');
    await p.press('Home', 'link');
    await p.until('the day to pass', async () => (await p.words()).includes('Salt and Satellites is ready to watch.'), 45000);
    const asked = await p.dev('asked');
    equal(asked.filter((a) => a.startsWith('POST /api/setup')), ['POST /api/setup/owner', ...Array(7).fill('POST /api/setup/step')], 'setup told the server');
  }),

  // Everyday use on a desk, with a mouse, the Back button and news from the server.
  desk: () => visit({ size: [1280, 800] }, async (p) => {
    await p.see('Salt and Satellites is ready to watch.');
    await p.picture('home');
    await p.press('Yes to Moth Season', 'button');
    await p.see('Moth Season is on the list.');
    await p.press('Library', 'link');
    await p.see('301 titles are in your library');
    equal(await p.run('location.hash'), '#/library', 'the address');
    await p.picture('library');
    await p.type('Search for a film or show', 'lantern');
    await p.see('1 title matches “lantern”.');
    await p.see('You have it already.');
    await p.press('The Lantern Keepers On its way', 'link');
    await p.see('A Ship Without Lights');
    await p.picture('title');
    await p.run('history.back()');
    await p.until('the library again', () => p.run(`location.hash === '#/library'`));
    await p.press('Activity', 'link');
    await p.see('Three things are on their way.');
    const count = async () => (await p.dev('asked')).filter((a) => a === 'GET /api/orders').length;
    let before = await count();
    await p.dev('changed', ['orders']);
    await p.until('orders to be fetched again', async () => (await count()) > before);
    before = await count();
    await p.dev('drop');
    await p.until('the line to open again, and everything on screen with it', async () => (await count()) > before);
    before = await count();
    await p.dev('changed', ['orders']);
    await p.until('the new line to work', async () => (await count()) > before);
    // Nothing moves in Settings, so nothing may be drawn there: this page stays open for days.
    await p.press('Settings', 'link');
    await p.see('Everything works.');
    await p.see('Today\'s subtitle downloads are used up. Goes on');
    await p.picture('settings');
    const busy = await p.busy();
    console.log(`  at rest it takes ${(busy * 100).toFixed(1)}% of a processor`);
    if (busy > 0.03) throw new Error('the page works while nothing happens');
  }),

  // Something that is not there yet: found, asked for, a copy chosen by hand, and let go again.
  asking: () => visit({ size: [390, 844], touch: true, dark: true, at: '#/library' }, async (p) => {
    await p.see('301 titles are in your library');
    await p.type('Search for a film or show', 'moth dep');
    await p.see('“moth dep” is not in your library.');
    await p.press('The Moth Department, 2025, Show. Not in your library', 'link');
    await p.see('How much of it?');
    equal(await p.run('location.hash'), '#/find/show/tvmaze:900044', 'the address');
    await p.send('Page.reload');
    await p.press('Season 2', 'radio');
    await p.press('Get season 2', 'button');
    await p.see('The Moth Department is on the list.');
    await p.press('Remove it from the library. It has no files yet', 'link');
    await p.press('Remove it', 'button');
    await p.see('301 titles are in your library');
    await p.run(`location.hash = '#/title/31'`);
    await p.press('Choose a copy myself: Moth Season', 'button');
    await p.see('Filmed in a cinema. You asked arrtery to avoid those.');
    await p.picture('copies');
    await p.press('Take this one: 1080p, 4.6 GB from Example Index', 'button');
    await p.see('Good. That one it is.');
  }),

  // What is going on, with a thumb: something stopped, questions answered, a yes to something smaller, and who watched what.
  'going-on': () => visit({ size: [390, 844], touch: true, at: '#/activity' }, async (p) => {
    await p.see('Three things are on their way.');
    await p.press('Tin Orchard Season 1, episode 3 Checking that it plays', 'button');
    await p.press('Stop: Tin Orchard, season 1, episode 3', 'button');
    await p.see('Two things are on their way.');
    await p.press('Forget it: backup-photos-2019', 'button');
    await p.see('Its files stay where they are.');
    await p.picture('activity');
    await p.press('Home', 'link');
    // The same line stands on both pages.
    await p.see('Salt and Satellites is ready to watch.');
    await p.press('Seven things need a word from you. Everything Maud Buried needs a password.', 'link');
    await p.see('What is the password?');
    await p.type('Password', 'tide 42');
    await p.press('Try it', 'button');
    await p.see('Which episode is this?');
    await p.press('The Long Table. Season 1, episode 7. Not here yet', 'button');
    await p.see('Did you remove these?');
    await p.picture('questions');
    await p.press('No, get them again. arrtery asks for the same ones once more.', 'button');
    await p.see('Did you remove these files?');
    await p.press('Ask me later', 'button');
    await p.see('Is this Moth Season (2026)?');
    await p.press('Yes, that is it. arrtery takes it, and others that are named like it.', 'button');
    await p.see('Go on trying?');
    await p.press('Try the next one now. If that is no better, arrtery asks again after three more.', 'button');
    await p.see('Fetch it all the same?');
    await p.press('No, wait. Allow arrtery to read it, and it goes on by itself. What you pick yourself comes at once.', 'button');
    await p.see('The rest can wait.');
    await p.press('To the front page', 'button');
    await p.press('Did you remove these files? 14 videos vanished from /media/films at once. Did you remove them? Until you say so, arrtery keeps them on its books and fetches nothing in their place.', 'link');
    await p.press('Yes, they are gone. arrtery forgets them, and gets them again only when somebody asks.', 'button');
    await p.see('Nothing left to ask.');
    await p.press('Requests, 2 waiting', 'link');
    await p.press('Smaller or sharper: Moth Season', 'button');
    await p.press('Small', 'radio');
    await p.press('Yes, in 1080p, small to Moth Season', 'button');
    await p.see('Noor asked for something.');
    await p.picture('requests');
    // Who watched what, by an address somebody kept, and a finger on the chart.
    await p.run(`location.hash = '#/watching'`);
    await p.see('50 hours watched in four weeks.');
    await p.press('Hours watched each day', 'slider');
    await p.until('the day under the finger', async () => !(await p.words()).includes('The most was'));
    await p.picture('watching');
    await p.press('Noor', 'radio');
    await p.see('Noor watched 15 hours in four weeks.');
    equal(await p.run('location.hash'), '#/watching/who/3', 'the address');
    await p.press('Further back', 'button');
    await p.run('history.back()');
    await p.see('50 hours watched in four weeks.');
    const asked = (await p.dev('asked')).filter((a) => /^(POST|DELETE)/.test(a));
    equal(asked, ['DELETE /api/orders/o7f39?then=stop', 'POST /api/strays/3-SABnzbd_nzo_g7h8i9', 'POST /api/questions/p41', 'POST /api/questions/e38-f5120', 'POST /api/questions/d3', 'POST /api/questions/n7', 'POST /api/questions/w22', 'POST /api/questions/bfilms', 'POST /api/questions/ffilms', 'POST /api/wants/71'], 'what the server heard');
  }),

  // Changing things on a desk: a key that is wrong and then right, a person who is trusted, another password.
  settings: () => visit({ size: [1280, 800], at: '#/settings' }, async (p) => {
    await p.press('SABnzbd. Fetches what was chosen', 'link');
    await p.type('API key', 'wrong');
    await p.press('Save', 'button');
    await p.see('Copy the API Key, not the NZB Key just below it.');
    // The wrong one is selected by typing over it: the field has the keyboard already.
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: process.platform === 'darwin' ? 4 : 2, commands: ['selectAll'] });
    await p.send('Input.insertText', { text: 'a-good-key' });
    await p.sleep(100);
    await p.press('Save', 'button');
    await p.see('arrtery can talk to SABnzbd.');
    await p.press('Back', 'button');
    await p.press('Who may ask. Always yes to Sam', 'link');
    await p.see('has not asked yet');
    await p.picture('people');
    await p.run('history.back()');
    await p.press('Password. You sign in as Robin', 'link');
    await p.type('The password you have now', 'wrong');
    await p.type('The new one', 'another sentence');
    await p.press('Change it', 'button');
    await p.see('That is not the password you have now.');
    await p.picture('password');
  }),

  // Titles in the letters of the world, which our own font does not have: the browser's fonts draw them.
  letters: () => visit({ size: [390, 1400], touch: true, at: '#/library', language: 'nl-NL' }, async (p) => {
    // Numbers as the reader writes them.
    await p.press('Settings', 'link');
    await p.see('2,1 TB free');
    await p.press('Library', 'link');
    await p.type('Search for a film or show', 'letters');
    for (const words of ['月曜日のない一週間と、その次の日', '달빛 우체국', '紙燈籠守望者', 'Последний трубочист', 'Το νησί', 'حارس المنارة', 'המגדלור']) {
      // Where a line is broken depends on the fonts of this machine.
      const whole = (text) => text.replace(/\s+/g, '');
      await p.until(words, async () => whole(await p.words()).includes(whole(words)));
    }
    await p.picture('letters');
    await p.press('حارس المنارة الأخير وابنته الصغيرة, 2018, Film. Not in your library', 'link');
    await p.see('حارس المنارة الأخير وابنته الصغيرة');
    await p.see('Get this film');
    await p.picture('letters-title');
  }),

  // A phone far from home. The app takes half a minute, and what it will say first is there long before.
  far: () => visit({ size: [390, 844], early: true, first: async (p) => {
    await p.send('Network.enable');
    await p.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 });
  } }, async (p) => {
    const began = Date.now();
    await p.until('the first words', () => p.run(`(() => { const e = document.getElementById('first'); return !!e && getComputedStyle(e).opacity > .5 && e.innerText.includes('Salt and Satellites is ready to watch.'); })()`), 8000);
    const took = Date.now() - began;
    console.log(`  the first words are there after ${took} ms`);
    // A shared machine that builds other things meanwhile gets twice that.
    if (took > (process.env.CI ? 4000 : 2000)) throw new Error('that is too long to look at nothing');
    await p.picture('far');
  }),

  // Without a mouse: in at the top, to a title and back, and always on from where they were.
  keys: () => visit({ size: [1280, 800] }, async (p) => {
    await p.see('Salt and Satellites is ready to watch.');
    equal(await p.run('document.title'), 'arrtery', 'the tab');
    const walk = [];
    for (let i = 0; i < 3; i++) walk.push(await p.tab());
    equal(walk, ['arrtery, home', 'Home', 'Library'], 'the first three stops');
    await p.key('Enter');
    await p.see('301 titles are in your library. 17 more were asked for.');
    await p.until('the library to have the keyboard', async () => (await p.focus()) === '301 titles are in your library. 17 more were asked for.');
    equal(await p.run('document.title'), 'Library · arrtery', 'the tab');
    for (let i = 0; !(await p.focus()).startsWith('The Lantern Keepers'); i++) { if (i > 12) throw new Error('the first title is far away'); await p.tab(); }
    await p.key('Enter');
    await p.until('the title to have the keyboard', async () => (await p.focus()) === 'The Lantern Keepers');
    equal(await p.run('document.title'), 'The Lantern Keepers · arrtery', 'the tab');
    await p.press('None of these. arrtery leaves it alone', 'button');
    await p.see('Then arrtery leaves it alone.');
    await p.run('history.back()');
    await p.until('the card to have the keyboard again', async () => (await p.focus()).startsWith('The Lantern Keepers On its way'));
  }),

  // The line breaks in the middle of the app, on a slow connection: it says what it does, tries again, and opens.
  slow: () => visit({ size: [390, 844], cut: true, first: async (p) => {
    p.expects = true;
    await p.send('Network.enable');
    await p.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 700_000, uploadThroughput: 700_000 });
    p.told = '';
    setTimeout(async () => { for (; !p.told; await sleep(200)) p.told = await p.run(`document.getElementById('why')?.textContent || ''`).catch(() => 'the page was gone'); }, 5200);
  } }, async (p) => {
    equal(/^Fetching the app, about [3-7] MB\. Only the first time\.$/.test(p.told), true, `what a slow start says: ${p.told}`);
    await p.see('Salt and Satellites is ready to watch.');
  }),

  // The server is switched off while the app is open, and on again.
  gone: () => visit({ size: [390, 844], touch: true }, async (p) => {
    p.expects = true;
    await p.see('Salt and Satellites is ready to watch.');
    await p.leave();
    await p.see('arrtery is not answering. This is from');
    await p.see('Salt and Satellites is ready to watch.');
    await p.picture('gone');
    await p.back();
    await p.until('the line about it to go', async () => !(await p.words()).includes('is not answering'), 40000);
  }),

  // A phone at home, before anybody set up https: no GPU, no getCoalescedEvents.
  phone: () => visit({ size: [390, 844], touch: true, host: 'arrtery.test', at: '#/library' }, async (p) => {
    await p.see('Paper Harbour');
    equal(await p.run('isSecureContext'), false, 'a secure page');
    // The first event the page sees is one Rune passed on itself, as happens when a finger lands on a link.
    // Without the workaround in index.html, every drag after it is lost.
    await p.run(`(() => {
      const e = new PointerEvent('pointermove', { pointerId: 9, pointerType: 'mouse', isPrimary: true, button: -1, clientX: 5, clientY: 5 });
      Object.defineProperty(e, 'getCoalescedEvents', { value: () => [e] });
      document.querySelector('canvas[data-rune-canvas]').dispatchEvent(e);
    })()`);
    const top = async () => (await p.where('Paper Harbour')).y;
    const start = await top();
    for (let i = 0; i < 3; i++) {
      const before = await top();
      await p.drag(620, 560);
      const moved = before - (await top());
      if (moved < 30) throw new Error(`drag ${i + 1} moved the page ${moved} points, not about 60`);
    }
    if (start - (await top()) < 120) throw new Error('scrolling by touch stopped');
    await p.picture('phone-plain-http');
    await p.press('Home', 'link');
    await p.see('Salt and Satellites is ready to watch.');
    console.log(`  at rest, drawn without a GPU, it takes ${((await p.busy()) * 100).toFixed(1)}% of a processor`);
  }),
};

if (real) {
  plays.real = () => visit({ size: [390, 844], touch: true }, async (p) => {
    await p.see('Welcome. Let’s make this yours.');
    await p.picture('real-server');
  });

  const told = async (path, body, method = body ? 'POST' : 'GET') => {
    const answer = await fetch(`${world}/world/${path}`, { method, body: body && JSON.stringify(body) });
    if (!answer.ok) throw new Error(`the world says ${await answer.text()}`);
    return answer.json();
  };
  const PASSWORD = 'a sentence nobody knows';
  /** The parts as the server describes them, so that this goes by what is on screen and not by names written here. */
  const part = async (p, id) => {
    const { parts } = await p.run(`fetch('api/parts').then((r) => r.json())`);
    const found = parts.find((it) => it.id === id);
    if (!found) throw new Error(`the server has no ${id}, only ${parts.map((it) => it.id).join(', ')}`);
    return found;
  };
  const choose = async (p, it) => p.press(`${it.id === 'usenet' ? 'arrtery, from ' : ''}${it.name} ${it.about}`.trim(), 'button');
  /** Fills in what a part needs with what the world says it is, and connects. */
  const connect = async (p, it, given) => {
    for (const s of it.settings.filter((s) => s.needed && ['text', 'secret', 'number'].includes(s.input))) {
      if (given[s.key] === undefined) throw new Error(`${it.id} needs ${s.key}, and the world does not say what that is`);
      await p.type(s.label, given[s.key]);
    }
    await p.press('Connect', 'button');
    await p.see(it.role === 'subtitles' ? `Your account at ${it.name} is connected.` : `Your ${it.name} is connected.`);
  };
  /** Signs in as the owner the tests make. */
  const signIn = async (p) => {
    await p.see('Good to see you.');
    await p.type('Name', 'rowan');
    await p.type('Password', 'correct horse battery');
    await p.press('Sign in', 'button');
  };
  const replace = async (p, name, words) => {
    await p.press(name, 'textbox');
    await p.sleep(150);
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: process.platform === 'darwin' ? 4 : 2, commands: ['selectAll'] });
    await p.send('Input.insertText', { text: words });
    await p.sleep(100);
  };
  // Settings on a desk, with a mouse: everything the owner can change, changed.
  plays['change-it-all'] = () => visit({ size: [1280, 800], at: '#/settings' }, async (p) => {
    const { services } = await told('');
    await signIn(p);
    // A second site, with a wrong address first.
    await p.press('Add a site', 'link');
    await choose(p, await part(p, 'newznab'));
    await p.see('Connect your Newznab site.');
    await p.type('API address', services.newznab2.address);
    await p.type('API key', 'not-the-key');
    await p.press('Connect', 'button');
    await p.see('does not accept the key.');
    await replace(p, 'API key', services.newznab2.key);
    await p.press('Connect', 'button');
    await p.see('Your Newznab site is connected.');
    await p.press('Done', 'button');
    // The newer one goes first from now on.
    const [first, second] = (await p.run(`fetch('api/connections').then((r) => r.json())`)).connections.filter((c) => c.role === 'source').map((c) => c.name);
    await p.press(`${second}. arrtery looks here`, 'link');
    await p.press(`Earlier: ${second}`, 'button');
    await p.until('the server to have it so', async () => (await p.run(`fetch('api/connections').then((r) => r.json())`)).connections.find((c) => c.role === 'source').name === second);
    await p.picture('real-order');
    await p.press('Back', 'button');
    // The older one goes.
    await p.press(`${first}. arrtery looks here`, 'link');
    await p.press(`Remove ${first}`, 'button');
    await p.see('looks in the other places');
    await p.sleep(500);
    await p.press(`Remove ${first}`, 'button');
    await p.see(`${first} is removed.`);
    // How good, in which languages, and what else matters.
    await p.press(await named(p, 'Shows. 1080p'), 'link');
    await p.see('How good it should look.');
    await p.press('4K', 'radio'); // the first of the two, which is for shows
    await p.press('Save', 'button');
    await p.see('Saved.');
    await p.press(await named(p, 'Languages. '), 'link');
    await p.press('French', 'checkbox');
    await p.press('Save', 'button');
    await p.see('Saved.');
    await p.press(await named(p, 'More rules. '), 'link');
    await p.type('Never take a copy with these words in its name', 'screener');
    await p.press('Save', 'button');
    await p.see('Saved.');
    // A key for a script, and another password.
    await p.press(await named(p, 'API keys. '), 'link');
    await p.type('What is it for?', 'Doorbell');
    await p.press('Make a key', 'button');
    await p.see('The key for Doorbell.');
    await p.picture('real-key');
    await p.press('I have it', 'button');
    await p.press('Back', 'button');
    await p.press(await named(p, 'Password. '), 'link');
    await p.type('The password you have now', 'correct horse battery');
    await p.type('The new one', 'another sentence entirely');
    await p.press('Change it', 'button');
    await p.see('Your password is changed. Every other browser is signed out. One key for another program still works.');
    // It lies over the button for a few seconds.
    await p.until('the word about it to go', async () => !(await p.words()).includes('Your password is changed'));
    await p.press('Sign out', 'button');
    await p.see('Good to see you.');
  });

  // Somebody has SABnzbd and wants to be rid of it: arrtery fetches by itself from now on. A film is on its way meanwhile. See
  // tests/e2e/test_usenet.py.
  plays['moving-over'] = () => visit({ size: [390, 844], touch: true, at: '#/settings' }, async (p) => {
    const { services } = await told('');
    const news = services.news;
    await signIn(p);
    await p.press('Add a downloader', 'link');
    await p.see('What does the downloading?');
    await p.picture('usenet-1-which');
    const it = await part(p, 'usenet');
    await choose(p, it);
    await p.see('Your account at a news server.');
    await p.picture('usenet-2-form');
    const label = (key) => it.settings.find((s) => s.key === key).label;
    await p.type(label('address'), news.address);
    await p.type(label('name'), news.name);
    await p.type(label('password'), 'not this one');
    await p.drag(560, 160);
    await p.press('More choices', 'button');
    await p.type(label('port'), String(news.port));
    await p.press(await named(p, label('plain'), 'switch'), 'switch');
    await p.press('Connect', 'button');
    // Said under the field that is wrong, and nothing is kept.
    await p.until('it to say that the password is wrong', async () => (await p.focus()) !== '' && !(await p.words()).includes('Asking Usenet') && !(await p.words()).includes('by itself.'));
    // They are at the end of a long form by now, and it is about a field near its beginning.
    await p.shows(`${news.address} does not know this name, or the password is wrong.`);
    await p.picture('usenet-3-wrong');
    await replace(p, label('password'), news.password);
    await p.press('Connect', 'button');
    await p.see('arrtery fetches from Usenet by itself.');
    // It goes last, until somebody says otherwise.
    await p.see('Which one goes first');
    await p.press('Earlier: arrtery, from Usenet', 'button');
    const grabbers = async () => (await p.run(`fetch('api/connections').then((r) => r.json())`)).connections.filter((c) => c.role === 'grabber').map((c) => c.part);
    await p.until('the server to have it so', async () => (await grabbers())[0] === 'usenet');
    await p.picture('usenet-4-first');
    // A second account, for what the first one lacks.
    await p.press('Change it', 'button');
    await p.press('Add another news server', 'button');
    await p.type(label('address'), services.news2.address);
    await p.type(label('name'), services.news2.name);
    await p.type(label('password'), services.news2.password);
    await p.type(label('port'), String(services.news2.port));
    await p.press(await named(p, label('plain'), 'switch'), 'switch');
    await p.press(await named(p, label('reserve'), 'switch'), 'switch');
    await p.press('Connect', 'button');
    await p.see('arrtery can fetch from there.');
    await p.press('Done', 'button');
    // The old one still has something on its way, and says so to whoever takes it away.
    await p.press(await named(p, 'SABnzbd. '), 'link');
    await p.press('Remove SABnzbd', 'button');
    await p.see('One thing is still on its way there.');
    // All of the question, and both answers.
    for (const words of ['Remove SABnzbd?', 'Keep it', 'One thing is still on its way there.']) await p.shows(words);
    await p.picture('usenet-5-wait');
    await p.press('Keep it', 'button');
    await told('sab', { seconds: 1 });
    await p.press('Activity', 'link');
    await p.see('Nothing is on its way right now.');
    await p.press('Settings', 'link');
    await p.press(await named(p, 'SABnzbd. '), 'link');
    await p.press('Remove SABnzbd', 'button');
    await p.until('it to be nothing to wait for', async () => !(await p.words()).includes('still on its way there'));
    await p.sleep(500);
    await p.press('Remove SABnzbd', 'button');
    await p.see('SABnzbd is removed.');
    // And what is asked for now comes without it.
    await p.press('Library', 'link');
    await p.type('Search for a film or show', 'two moons');
    await p.press('Two Moons over Kessel, 2022, Film. Not in your library', 'link');
    await p.press('Get this film', 'button');
    await p.press('Activity', 'link');
    await p.until('how fast it comes', async () => /left, [^]* of [^]* a second/.test(await p.words()), 30000);
    await p.picture('usenet-6-coming');
    await told('news', { seconds: 1 });
    await p.until('it to arrive', async () => /Nothing is on its way right now/.test(await p.words()), 60000);
    await p.press('Home', 'link');
    await p.see('is ready to watch.');
  });

  // The front page while the folders are gone through, and a folder only the owner can name.
  plays['first-day'] = () => visit({ size: [390, 844], touch: true, dark: true }, async (p) => {
    await signIn(p);
    const known = async () => Number((await p.words()).match(/(\d+) of \d+ recognised/)?.[1] ?? -1);
    await p.until('how far it is', async () => (await known()) >= 0);
    const before = await known();
    await p.until('the number to grow by itself', async () => (await known()) > before, 60000);
    await p.picture('real-first-day');
    await p.until('the day to pass', async () => (await known()) < 0, 90000);
    await p.press(await named(p, 'One folder needs a word from you'), 'link');
    await p.see('Which film is this?');
    await p.press(await named(p, 'Harbour Nine 2025'), 'button');
    await p.see('Harbour Nine it is.');
    await p.see('Nothing left to ask.');
  });

  // arrtery took a film for the one that everybody knows. On its page somebody says so, and then what it is.
  plays['something-else'] = () => visit({ size: [390, 844], touch: true }, async (p) => {
    await signIn(p);
    await p.press('Library', 'link');
    await p.see('titles are in your library.');
    await p.press(await named(p, 'The Lodge Keeper'), 'link');
    await p.see('Ready to watch');
    await p.press(await named(p, 'It is something else', 'link'), 'link');
    await p.see('Not The Lodge Keeper (2014)?');
    await p.picture('real-not-it');
    await p.press(await named(p, 'The Lodge Keeper (2014). 1 video'), 'button');
    await p.see('Which film is this?');
    await p.see('You said that “The Lodge Keeper (2014)” is not The Lodge Keeper (2014).');
    await p.see('is not The Lodge Keeper (2014). The Lodge Keeper 2014');
    await p.picture('real-what-then');
    await p.press(await named(p, 'The Lodge Keeper 2014'), 'button');
    await p.see('The Lodge Keeper it is.');
    await p.see('Nothing left to ask.');
  });

  // On a phone, while a friend watches: who that is, and what two others would like.
  plays.company = () => visit({ size: [390, 844], touch: true, dark: true }, async (p) => {
    await signIn(p);
    await p.see('Copperwing');
    await p.see('imke.osei');
    await p.picture('real-company-home');
    await p.press('Requests, 2 waiting', 'link');
    await p.until('both of them', async () => /(imke.osei and teodorv|teodorv and imke.osei) asked for something/.test(await p.words()));
    await p.until('what a film is about', async () => /Film · 2024[^]*About [\d.]+ GB · /.test(await p.words()), 30000);
    await p.picture('real-company-requests');
    await p.press('Yes to Grandmother Versus the Moon', 'button');
    await p.see('imke.osei asked for something.');
    // The other one moves up to where the first was, and what a screen reader is told follows a moment later.
    await sleep(1000);
    await p.press('No to The Moth Department', 'button');
    await p.see('Nobody is waiting for an answer.');
  });

  // ---- arrtery from the first minute on, in three plays with one library: see tests/e2e/test_first_run.py

  /** A picture for each thing a newcomer sees, in order. */
  let page_no = 0;
  const album = async (p, name) => p.picture(`first-run-${String(++page_no).padStart(2, '0')}-${name}`);

  // On a phone, up to the site that is searched. Then the test pulls the plug.
  plays['first-half'] = () => visit({ size: [390, 844], touch: true }, async (p) => {
    const { home, services } = await told('');
    await p.see('Welcome. Let’s make this yours.');
    await album(p, 'welcome');
    await p.type('Your name', 'Robin');
    await p.type('A password', PASSWORD);
    await p.press('Start', 'button');
    await p.see('Where do your shows and films live?');
    // Choosing begins where the collection is, and the second time beside the first.
    await p.press('Choose the folder for shows', 'button');
    await p.see(`You are in ${home}/media`);
    await album(p, 'choosing');
    await p.press('Open tv', 'button');
    await p.press(`Use ${home}/media/tv`, 'button');
    await p.press('Choose the folder for films', 'button');
    await p.press('Open films', 'button');
    await p.see('Gravelmouth');
    await album(p, 'inside-films');
    await p.press(`Use ${home}/media/films`, 'button');
    await p.until('both to be counted', async () => /\d+ videos,.* \d+ videos,/.test((await p.words()).replace(/\s+/g, ' ')) && !(await p.words()).includes('so far'));
    await album(p, 'folders');
    await p.press('Continue', 'button');
    await p.see('What do you watch with?');
    await album(p, 'watch-with');
    const plex = await part(p, 'plex');
    await choose(p, plex);
    await p.press(`Sign in with ${plex.name}`, 'button');
    await p.see(`Waiting for ${plex.name}`);
    await album(p, 'waiting-for-plex');
    // Another page has opened, which is Plex's. Somebody says yes there.
    await p.beside('/at/app.plex.tv/auth', `(() => { const yes = document.querySelector('[data-who="rowan"]'); if (yes) yes.click(); return !!yes; })()`);
    await p.see(`Your ${plex.name} is connected.`);
    await album(p, 'plex');
    await p.press('Continue', 'button');
    await p.see('Where should arrtery look?');
    const site = await part(p, 'newznab');
    await choose(p, site);
    // A wrong key first: it says so in words, and keeps nothing.
    await p.type(site.settings.find((s) => s.key === 'address').label, services.newznab.address);
    const key = site.settings.find((s) => s.key === 'key').label;
    await p.type(key, 'not-the-key');
    await p.press('Connect', 'button');
    await p.until('it to say that the key is wrong', async () => !(await p.words()).includes(`Asking ${site.name}`) && !(await p.words()).includes('is connected'));
    await album(p, 'wrong-key');
    await replace(p, key, services.newznab.key);
    await p.press('Connect', 'button');
    await p.see(`Your ${site.name} is connected.`);
    await p.press('Continue', 'button');
    await p.see('What does the downloading?');
  });

  // After a restart, on a desk this time: signed out, and then right where it was.
  plays['second-half'] = () => visit({ size: [1280, 800], dark: true }, async (p) => {
    page_no = 20;
    const { services } = await told('');
    await p.see('Good to see you.');
    await album(p, 'signed-out');
    await p.type('Name', 'Robin');
    await p.type('Password', PASSWORD);
    await p.press('Sign in', 'button');
    await p.see('What does the downloading?');
    await p.press('Back', 'button');
    await p.see('Your Newznab site is connected.');
    await p.press('Continue', 'button');
    await p.see('What does the downloading?');
    const sab = await part(p, 'sabnzbd');
    await choose(p, sab);
    await album(p, 'sabnzbd');
    await connect(p, sab, services.sabnzbd);
    await album(p, 'connected');
    await p.press('Continue', 'button');
    await p.see('How good should it look?');
    await album(p, 'quality');
    await p.press('Continue', 'button');
    await p.see('Which subtitles do you like to have?');
    await p.press('English', 'checkbox');
    await p.press('Dutch', 'checkbox');
    await p.see('Continue with English and Dutch');
    await album(p, 'languages');
    await p.press('Continue with English and Dutch', 'button');
    await p.see('Where do subtitles come from?');
    const subtitles = await part(p, 'opensubtitles');
    await choose(p, subtitles);
    await connect(p, subtitles, services.opensubtitles);
    await p.press('Continue', 'button');
    await p.see('That’s everything.');
    await album(p, 'done');
    await p.press('Open arrtery', 'button');
    // The library is being recognised, and the number grows by itself.
    const known = async () => Number((await p.words()).match(/(\d+) of \d+ recognised/)?.[1] ?? -1);
    await p.until('how far it is', async () => (await known()) >= 0);
    const before = await known();
    await p.until('the number to grow by itself', async () => (await known()) > before + 5, 60000);
    await album(p, 'first-day');
    // Nobody wants to watch the rest at this pace.
    await told('trouble', undefined, 'DELETE');
    await p.until('all of it to be gone through', async () => (await known()) < 0, 120000);
    await p.see('Four titles need a word from you');
    await album(p, 'home');
  });

  // The same evening on the sofa: what only the owner knows, a look around, something changed, out and in again.
  plays['third-part'] = () => visit({ size: [390, 844], touch: true, dark: true }, async (p) => {
    page_no = 40;
    await p.see('Good to see you.');
    await p.type('Name', 'Robin');
    await p.type('Password', PASSWORD);
    await p.press('Sign in', 'button');
    await p.see('need a word from you');
    await album(p, 'home');
    await p.press(await named(p, 'Four titles need a word from you', 'link'), 'link');
    const asked = [];
    for (let i = 0; i < 3; i++) {
      await p.see('Which film is this?');
      await p.sleep(600);
      const words = await p.words();
      const folder = ['Harbour Nine', 'Holiday 2019', 'untitled folder'].find((n) => words.includes(`/films/${n},`));
      asked.push(folder);
      await album(p, `question-${String(folder).split(' ')[0].toLowerCase()}`);
      if (folder === 'Harbour Nine') await p.press(await named(p, 'Harbour Nine 2017'), 'button');
      else await p.press(`Leave ${folder} alone, it is none of arrtery's business`, 'button');
      await p.until('the next one', async () => !(await p.words()).includes(`/films/${folder},`));
    }
    equal([...asked].sort(), ['Harbour Nine', 'Holiday 2019', 'untitled folder'], 'the questions');
    // One episode does not say which it is, and that is asked in the same place. Putting it off costs nothing.
    await p.see('Which episode is this?');
    await album(p, 'question-kettle');
    await p.press('Ask me later', 'button');
    await p.see('The rest can wait.');
    await album(p, 'all-known');
    // The page of its show leads there as well.
    await p.press('Library', 'link');
    await p.see('titles are in your library.');
    await album(p, 'library');
    await p.type('Search for a film or show', 'kettle');
    await p.press(await named(p, 'Kettle & Co.'), 'link');
    await p.press(await named(p, 'One video needs a word from you', 'link'), 'link');
    await p.see('Which episode is this?');
    await album(p, 'which-episode');
    await p.press('None of these. arrtery leaves it alone', 'button');
    await p.see('Then arrtery leaves it alone.');
    await p.see('Nothing left to ask.');
    // Something changed in Settings.
    await p.press('Settings', 'link');
    await p.see('Everything works.');
    await album(p, 'settings');
    await p.press(await named(p, 'Shows. 1080p'), 'link');
    await p.see('How good it should look.');
    await p.press('Small', 'radio'); // the first of the two, which is for shows
    await album(p, 'change-quality');
    await p.press('Save', 'button');
    await p.see('Saved.');
    await p.press(await named(p, 'About. '), 'link');
    await p.see('TMDB');
    await album(p, 'about');
    await p.press('Back', 'button');
    // Out, and in again.
    await p.press('Sign out', 'button');
    await p.see('Good to see you.');
    await p.type('Name', 'Robin');
    await p.type('Password', PASSWORD);
    await p.press('Sign in', 'button');
    await p.press('Home', 'link');
    await p.until('the front page without a question', async () => /films · \d+ shows/.test(await p.words()) && !(await p.words()).includes('need a word'));
    await album(p, 'in-again');
  });

  // Setup as people have it today: folders chosen the wrong way round, a key for the films, and subtitles that nobody can
  // look for yet. The browser's Back and a reload in the middle of it.
  plays['keyless-setup'] = () => visit({ size: [390, 844], touch: true }, async (p) => {
    const { services } = await told('');
    await signIn(p);
    await p.see('Where do your shows and films live?');
    await p.press('Continue', 'button');
    await p.see('What are your films called?');
    await p.picture('keyless-setup-key');
    await p.run('history.back()');
    await p.see('Where do your shows and films live?');
    await p.press('Continue', 'button');
    const { settings } = await part(p, 'tmdb');
    await p.type(settings.find((s) => s.key === 'key').label, services.tmdb.key);
    await p.press('Connect', 'button');
    await p.see('TMDB knows your key.');
    await p.press('Continue', 'button');
    await p.see('What do you watch with?');
    await p.send('Page.reload');
    await p.see('What do you watch with?');
    for (const next of ['Where should arrtery look?', 'What does the downloading?', 'How good should it look?']) {
      await p.press(next.startsWith('Where') ? 'I don’t have one yet' : 'Do this later', 'button');
      await p.see(next);
    }
    await p.run('history.back()');
    await p.see('What does the downloading?');
    await p.press('Do this later', 'button');
    await p.see('How good should it look?');
    await p.press('Continue', 'button');
    await p.press('English', 'checkbox');
    await p.press('Continue with English', 'button');
    await p.see('That’s everything.');
    await p.see('Subtitles are not looked for yet.');
    // Both folders hold the other kind, and nobody is asked about each thing in them.
    await p.see('Did you swap the folders?');
    await p.picture('keyless-setup-swapped');
    await p.press('Swap the two folders', 'button');
    await p.until('the question to go', async () => !(await p.words()).includes('Did you swap'));
    await p.press('Open arrtery', 'button');
    await p.until('everything to be known', async () => /[1-9]\d* films? · [1-9]\d* shows?/.test(await p.words()), 60000);
    equal(await p.run('location.hash'), '#/', 'the address');
    await p.picture('keyless-setup-done');
  });

  // Something is asked for, turns out to be locked, is opened with a word from the owner, and is there. See
  // tests/e2e/test_evening.py.
  plays.evening = () => visit({ size: [390, 844], touch: true, dark: true, at: '#/library' }, async (p) => {
    await signIn(p);
    await p.type('Search for a film or show', 'slow thunder');
    await p.press('Slow Thunder, 2013, Film. Not in your library', 'link');
    await p.press('Get this film', 'button');
    await p.see('Slow Thunder is on the list.');
    await p.picture('evening-1-asked');
    await p.press('Activity', 'link');
    await p.see('Slow Thunder');
    await p.see('Waiting for you');
    await p.picture('evening-2-locked');
    await p.press('Give the password: Slow Thunder', 'button');
    await p.type('Password', 'tide 42');
    await p.press('Try it', 'button');
    await p.see('Nothing left to ask.');
    await p.press('Activity', 'link');
    await p.until('it to arrive', async () => /Nothing is on its way right now/.test(await p.words()), 60000);
    await p.picture('evening-3-news');
    await p.press('Home', 'link');
    await p.see('Slow Thunder is ready to watch.');
    await p.picture('evening-4-ready');
    await p.press('Open Slow Thunder', 'link');
    await p.see('Slow Thunder (2013) - 1080p.mkv');
    await p.picture('evening-5-title');
  });

  // All of it in one evening, on a phone: a film is asked for, found, fetched and put in its place, though what Usenet has of
  // it is gone for good and a torrent steps in; its subtitles come; somebody watches it; a friend asks for a show; a name
  // could be two films; a show is counted in two ways; and an episode airs and arrives by itself.
  const plays_it = async (title) => {
    for (const end = Date.now() + 60000; Date.now() < end; await sleep(500)) if ((await told('library')).plex.files.some((f) => f.path.includes(title))) return;
    throw new Error(`Plex has not noticed ${title}`);
  };
  plays['one-product'] = () => visit({ size: [390, 844], touch: true, dark: true }, async (p) => {
    await signIn(p);
    await p.see('Your library is here.');
    await p.picture('one-product-01-home');
    await p.press('Library', 'link');
    await p.type('Search for a film or show', 'copperwing');
    await p.see('Everything there is');
    await p.picture('one-product-02-search');
    await p.press('Copperwing, 2025, Film. Not in your library', 'link');
    await p.see('Get this film');
    await p.picture('one-product-03-ask');
    await p.press('Get this film', 'button');
    await p.see('Copperwing is on the list.');
    await p.until('it to be fetched', async () => /Downloading/.test(await p.words()), 30000);
    await p.picture('one-product-04-fetching');
    await p.press('Activity', 'link');
    await p.see('Parts of it are gone for good.');
    await p.picture('one-product-05-another');
    await p.until('it to arrive', async () => /Copperwing is ready to watch\./.test(await p.words()), 60000);
    await p.press('Home', 'link');
    await p.see('Copperwing is ready to watch.');
    await p.picture('one-product-06-ready');
    await p.press('Open Copperwing', 'link');
    await p.see('Copperwing (2025) - 1080p.mkv');
    await p.until('its subtitles', async () => /English\s+Beside it, from arrtery.*Dutch\s+Beside it, from arrtery/s.test(await p.words()), 40000);
    await p.picture('one-product-07-title');
    await plays_it('Copperwing (2025)');

    await told('watching', { who: 'imke', unit: 'copperwing', at: 600, player: 'Living room', product: 'TV App' });
    await p.press('Home', 'link');
    await p.see('imke.osei');
    await p.see('Living room');
    await p.picture('one-product-08-watching');

    await told('watchlist', { who: 'teodor', title: 'eleven-doors-down' });
    await p.press(await named(p, 'Requests, 1 waiting', 'link'), 'link');
    await p.see('teodorv asked for something.');
    await p.until('what it will take', async () => /GB/.test(await p.words()));
    await p.picture('one-product-09-request');
    await p.press(await named(p, 'Yes', 'button'), 'button');
    await p.see('Nobody is waiting for an answer.');

    await p.press('Library', 'link');
    await replace(p, 'Search for a film or show', 'harbour nine');
    await p.press('Harbour Nine, 2025, Film. Not in your library', 'link');
    await p.press('Get this film', 'button');
    await p.press('Home', 'link');
    const ask = await named(p, 'Is this Harbour Nine (2025)?', 'link');
    await p.picture('one-product-10-question');
    await p.press(ask, 'link');
    await p.see('Harbour.Nine.1080p');
    await p.picture('one-product-11-answer');
    await p.press(await named(p, 'Yes', 'button'), 'button');
    await p.see('Nothing left to ask.');
    await p.press('Activity', 'link');
    await p.until('it to arrive', async () => /Harbour Nine is ready to watch\./.test(await p.words()), 60000);

    await told('sab', { seconds: 1 });
    await p.press('Library', 'link');
    await replace(p, 'Search for a film or show', 'orbital');
    await p.press('Orbital Janitors, 2025, Show. Not in your library', 'link');
    await p.press('Get all of it', 'button');
    await p.see('Orbital Janitors is on the list.');
    await p.until('all of it to be here', async () => (await p.run(`fetch('api/titles?words=orbital').then((r) => r.json())`)).titles[0]?.status === 'here', 90000);
    await p.picture('one-product-12-counted');
    await p.press('Activity', 'link');

    await told('clock', { advance: '95m' });
    await p.until('the episode of tonight', async () => /The Tidewater Office, season \d+, episode \d+[^.]* is ready to watch\./.test((await p.words()).replace(/\s+/g, ' ')), 60000);
    await p.picture('one-product-13-aired');
    await p.press('Home', 'link');
    await p.see('The Tidewater Office');
    await p.picture('one-product-14-evening');
    await plays_it('The Tidewater Office');
  });
  // And the morning after, at a desk.
  plays['one-product-desk'] = () => visit({ size: [1280, 800] }, async (p) => {
    await signIn(p);
    await p.see('The Tidewater Office');
    await p.picture('one-product-15-desk-home');
    await p.press('Activity', 'link');
    await p.see('ready to watch.');
    await p.picture('one-product-16-desk-activity');
    await p.press('Library', 'link');
    await p.press(await named(p, 'Eleven Doors Down', 'link'), 'link');
    await p.see('teodorv');
    await p.picture('one-product-17-desk-show');
  });

  // Somebody who knows better than arrtery: a copy chosen by hand, then another one, and then none at all.
  plays['evening-choosing'] = () => visit({ size: [1280, 800] }, async (p) => {
    await signIn(p);
    await p.press('Library', 'link');
    await p.type('Search for a film or show', 'copperwing');
    await p.press('Copperwing, 2025, Film. Not in your library', 'link');
    await p.press('Get this film', 'button');
    await p.press('Choose a copy myself: Copperwing', 'button');
    await p.see('Copies of Copperwing.');
    await p.see('On its way');
    await p.see('These would do');
    await p.see('Not these, and why');
    await p.picture('evening-choosing-1-copies');
    await p.press(await named(p, 'Take this one: 720p', 'button'), 'button');
    await p.see('Good. That one it is.');
    await p.until('the page of the film', () => p.run(`/title\\/\\d+$/.test(location.hash)`));
    await p.press('Activity', 'link');
    await p.press('Copperwing');
    await p.see('Copperwing.2025.720p');
    await p.picture('evening-choosing-2-chosen');
    // Not that one after all. The next one comes by itself, and is not the same.
    await p.press('Try another copy: Copperwing', 'button');
    await p.see('Trying another one.');
    await p.until('the first to go', async () => !(await p.words()).includes('Copperwing.2025.720p'));
    await p.see('One thing is on its way.');
    const { now } = await p.run(`fetch('api/orders').then((r) => r.json())`);
    if (now.length !== 1 || now[0].name.includes('720p')) throw new Error(`the same copy was fetched again: ${JSON.stringify(now)}`);
    // How far it is changes its name every few seconds, and what it is called does not.
    await p.press('Copperwing');
    await p.press('Stop: Copperwing', 'button');
    await p.see('Nothing is on its way right now.');
    await p.press('Library', 'link');
    // The words from before are still in the search. For a moment the film stands among what else there is, too.
    await p.see('You have it already.');
    await p.press(await named(p, 'Copperwing', 'link'), 'link');
    await p.see('You let it go');
    await p.picture('evening-choosing-3-stopped');
  });

  // Somebody downloaded a film without arrtery, and then empties the client while arrtery waits for two others.
  plays['evening-by-hand'] = () => visit({ size: [390, 844], touch: true, at: '#/activity' }, async (p) => {
    const { services } = await told('');
    await signIn(p);
    await p.see('Two things are on their way.');
    await p.see('Found in SABnzbd');
    await p.picture('evening-by-hand-1-stray');
    await p.press('Put it in the library: Marrow & Tin', 'button');
    await p.see('Marrow & Tin goes into your library.');
    await p.press('Home', 'link');
    await p.see('Marrow & Tin is ready to watch.');
    await fetch(`${services.sabnzbd.address}/api?mode=queue&name=delete&value=all&output=json&apikey=${services.sabnzbd.key}`);
    // It is not a word from arrtery's own: three looks in a row have to agree.
    await p.until('it to be asked about', async () => /Did you remove\s+everything\s+from\s+SABnzbd\?/.test(await p.words()), 60000);
    await p.picture('evening-by-hand-2-asked');
    await p.press('Did you remove everything from SABnzbd? Everything arrtery had in SABnzbd is gone at once. Did you remove it? If not, arrtery fetches it again.', 'link');
    await p.see('Did you remove these?');
    await p.see('Copperwing.2025');
    await p.picture('evening-by-hand-3-question');
    await p.press('No, get them again. arrtery asks for the same ones once more.', 'button');
    await p.see('Nothing left to ask.');
    await p.press('Activity', 'link');
    await p.see('Two things are on their way.');
    await p.until('it to be fetched again', async () => /left|Downloading/.test(await p.words()), 60000);
    await p.picture('evening-by-hand-4-again');
  });

  // Two people watch, and two others would like something. The owner is on the sofa with a phone.
  plays['evening-together'] = () => visit({ size: [390, 844], touch: true, dark: true }, async (p) => {
    await signIn(p);
    await p.see('Waiting for your yes');
    await p.see('imke.osei');
    await p.see('Kitchen');
    await p.see('Picture and sound are converted.');
    await p.picture('evening-together-1-home');
    await p.press(await named(p, 'teodorv Copperwing', 'button'), 'button');
    await p.see('Mbit a second');
    await p.picture('evening-together-2-who');
    await p.press('Requests, 2 waiting', 'link');
    await p.see('teodorv and imke.osei asked for something.');
    await p.picture('evening-together-3-requests');
    await p.press('Smaller or sharper: Grandmother Versus the Moon', 'button');
    await p.press('4K', 'radio');
    await p.picture('evening-together-4-sharper');
    await p.press('Yes, in 4K, standard to Grandmother Versus the Moon', 'button');
    await p.see('imke.osei asked for something.');
    await p.press('No to The Moth Department', 'button');
    await p.see('Nobody is waiting for an answer.');
    await p.press('Always yes', 'radio');
    await p.see('is on the list at once.');
    await p.run(`location.hash = '#/watching'`);
    await p.see('in four weeks.');
    await p.see('Slow Thunder');
    await p.see('still watching');
    await p.picture('evening-together-5-watched');
  });

  // Subtitles that came by themselves are wrong: the next ones come, others are chosen by hand, in another language too,
  // and Settings says what one more language would take.
  plays.subtitles = () => visit({ size: [390, 844], touch: true, dark: true }, async (p) => {
    await signIn(p);
    await p.press('Library', 'link');
    await p.press(await named(p, 'Copperwing'), 'link');
    await p.see('Beside it, from arrtery');
    await p.picture('subtitles-1-title');
    await p.press('These are wrong: English', 'button');
    await p.see('They also say what can be heard');
    await p.press('Choose subtitles myself: Copperwing', 'button');
    await p.see('What you have');
    await p.see('You said that they are wrong.');
    await p.see('Subtitles provided by OpenSubtitles.com');
    await p.picture('subtitles-2-choosing');
    await p.press('Another language', 'button');
    await p.press('German', 'radio');
    await p.see('The best ones');
    await p.press(await named(p, 'Take these', 'button'), 'button');
    await p.see('German');
    await p.press(await named(p, 'Which subtitles it should have. ', 'link'), 'link');
    await p.see('Like everything else');
    await p.run('history.back()');
    await p.press('Settings', 'link');
    await p.press(await named(p, 'Languages', 'link'), 'link');
    await p.press('Dutch', 'checkbox');
    await p.until('what it would take', async () => /lack (one|some) of these.*Your account may fetch 20 a day/.test(await p.words()));
    await p.picture('subtitles-3-settings');
    await p.press('Save', 'button');
    await p.see('Saved.');
  });

  // As long as arrtery brings no key for TMDB, films need one of their own. The notice about it leads to where it goes.
  plays.keyless = () => visit({ size: [390, 844], touch: true, dark: true }, async (p) => {
    const { services } = await told('');
    await signIn(p);
    await p.see('Films need a key arrtery cannot look up films');
    await p.picture('keyless-home');
    await p.press(await named(p, 'Films need a key. '), 'link');
    await p.see('TMDB knows names, dates and posters.');
    const { settings } = await part(p, 'tmdb');
    await p.type(settings.find((s) => s.key === 'key').label, services.tmdb.key);
    await p.press('Save', 'button');
    await p.see('arrtery can look things up at TMDB.');
    await p.press('Home', 'link');
    await p.until('the films to be known', async () => /[1-9]\d* films?/.test(await p.words()), 60000);
    await p.picture('keyless-films');
  });
}

/** What is measured is what is on the screen, also just after a line came in above it. Drawn in the very moment between the
    two looks, one of the three may differ. */
if (!real) plays.measured = () => visit({ size: [390, 844], touch: true, dark: true }, async (p) => {
  await p.press('Settings', 'link');
  await p.see('Sign out');
  const wrong = [];
  for (const ms of [80, 130, 180]) {
    const before = await p.resting('Sign out', 'button');
    await p.run(`fetch('/api/connections', { method: 'POST', headers: { 'X-Arrtery': '1' }, body: JSON.stringify({ part: 'webhook', settings: { address: 'http://192.0.2.7/${ms}' } }) })
      .then(() => fetch('/dev/changed', { method: 'POST', body: '["connections"]' })).then(() => 1)`);
    await p.sleep(ms);
    const told = await p.where('Sign out', 'button');
    await p.run(`window.dispatchEvent(new Event('beforeprint'))`);
    const is = await p.where('Sign out', 'button');
    if (told.y !== is.y) wrong.push(`${ms} ms after a line came in above it, it is said to be at ${told.y} and is at ${is.y}`);
    if ((await p.resting('Sign out', 'button')).y < before.y + 20) throw new Error('no line came in above it, so this proves nothing');
  }
  if (wrong.length > 1) throw new Error(wrong.join('. '));
});

const only = args.length ? args : real ? ['real'] : Object.keys(plays);
for (const name of only) {
  console.log(name);
  await plays[name]();
  console.log('  in order');
}
