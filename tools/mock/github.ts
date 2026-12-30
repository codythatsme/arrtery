import * as fs from 'node:fs'
import * as paths from 'node:path'
import { present, countOf, compare, integer, trimChars, isFile } from './fixtures.ts'
import { iso } from './clock.ts'
import { Reply, as_json } from './serve.ts'

// A mock GitHub, for whoever asks whether there is a newer arrtery (https://docs.github.com/en/rest/releases/releases) and
// downloads it.
//
// * Whoever does not say who they are, in User-Agent, gets a 403.
// * The latest release is the newest one that is neither a draft nor a try-out. Where there is none it is a 404.
// * A file of a release is on another host: https://github.com/…/releases/download/<tag>/<file> leads there, by an address that
//   is good for a few minutes. That host sends a part of a file to whoever asks for one with Range.
export class Github {
  declare mock
  declare releases: any[]

  constructor(mock) {
    this.mock = mock
    this.releases = []
  }
  answer(r, refuse) {
    if (!present(r.header('User-Agent'))) {
      return as_json(
        {
          message:
            'Request forbidden by administrative rules. Please make sure your request has a User-Agent header',
        },
        403,
      )
    }
    if (present(refuse)) {
      return as_json(
        {
          message: 'API rate limit exceeded for 192.0.2.1.',
          documentation_url: 'https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting',
        },
        403,
      )
    }
    const bits = trimChars(r.path, '/', 's').split('/')
    if (r.host === 'github.com') {
      return this.download(r, bits)
    }
    if (r.host.startsWith('release-assets.')) {
      return this.send(r, bits)
    }
    if (bits.length < 4 || bits[0] !== 'repos' || bits[3] !== 'releases') {
      return as_json({ message: 'Not Found', status: '404' }, 404)
    }
    const repo = bits.slice(1, 3).join('/')
    let out = [...this.releases]
      .reverse()
      .filter((x) => x.kind !== 'draft')
      .map((x) => this.release(repo, x))
    if (compare(bits.slice(4), ['latest']) === 0) {
      const latest = out.find((x) => !x.prerelease)
      return latest ? as_json(latest) : as_json({ message: 'Not Found', status: '404' }, 404)
    }
    return !present(bits.slice(4)) ? as_json(out) : as_json({ message: 'Not Found', status: '404' }, 404)
  }
  download(r, bits) {
    const there =
      bits.length === 6 &&
      compare(bits.slice(2, 4), ['releases', 'download']) === 0 &&
      this.file(bits[4], bits[5])
    if (!present(there)) {
      return new Reply(404, 'Not Found')
    }
    return new Reply(302, undefined, undefined, [
      [
        'Location',
        `${r.base}/at/release-assets.githubusercontent.com/production/${bits[4]}/${bits[5]}?sp=r&sig=short-lived`,
      ],
    ])
  }
  send(r, bits) {
    const there = bits.length === 3 && r.arg('sig') && this.file(bits[1], bits[2])
    if (!present(there)) {
      return new Reply(404, 'Not Found')
    }
    {
      const f = there
      {
        var body = fs.readFileSync(f)
      }
    }
    const part = new RegExp('^(?:' + 'bytes=(\\d+)-(\\d+)' + ')$', '').exec(r.header('Range') || '')
    if (!present(part)) {
      return new Reply(200, body, 'application/octet-stream', [['Accept-Ranges', 'bytes']])
    }
    const [first, last] = [integer(part[1]), Math.min(integer(part[2]), countOf(body) - 1)]
    if (first > last) {
      return new Reply(416, '', undefined, [['Content-Range', `bytes */${countOf(body)}`]])
    }
    return new Reply(206, body.slice(first, last + 1), 'application/octet-stream', [
      ['Accept-Ranges', 'bytes'],
      ['Content-Range', `bytes ${first}-${last}/${countOf(body)}`],
    ])
  }
  file(tag, name) {
    // Nobody sees the files of a draft.
    const folder =
      [...this.releases]
        .reverse()
        .filter((x) => 'v' + x.version === tag && x.kind !== 'draft')
        .map((x) => x.files)[0] ?? ''
    const there = paths.join(folder, paths.basename(name))
    return folder && isFile(there) ? there : null
  }
  release(repo, x) {
    const tag = 'v' + x.version
    return {
      id: 900000 + tag.length,
      tag_name: tag,
      name: 'arrtery ' + x.version,
      html_url: `https://github.com/${repo}/releases/tag/${tag}`,
      draft: false,
      prerelease: x.kind === 'prerelease',
      created_at: iso(x.at),
      published_at: iso(x.at),
      assets: [],
      body: 'What is new in ' + x.version,
    }
  }
}
