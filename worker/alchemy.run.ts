import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Alchemy from 'alchemy'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import { compatibilityDate, script } from './release.ts'

const commit = process.env.GITHUB_SHA
if (!commit) throw new Error('Set GITHUB_SHA to the commit to publish')

export default Alchemy.Stack(
  'arrtery-tvdb',
  // Each release adds one immutable version. The private infrastructure stack
  // owns the parent Worker, domain, and credentials across releases. Keeping
  // state in memory also keeps the TheTVDB key out of any state file.
  { providers: Cloudflare.providers(), state: Alchemy.inMemoryState() },
  Effect.gen(function* () {
    const release = yield* Cloudflare.Worker('Release', {
      version: { parent: 'arrtery-tvdb', traffic: 100, tag: commit },
      script,
      compatibility: { date: compatibilityDate },
      // Honour Cache-Control in front of the Worker. Each version starts with an empty cache.
      cache: { enabled: true },
      env: {
        TVDB_API_KEY: Config.Redacted('TVDB_API_KEY'),
        RELEASE: commit,
        // Cloudflare counts separately in each location, and approximately. One server asks for at most
        // 95 a minute. Leave room for a few behind one address.
        PER_CLIENT: Cloudflare.RateLimit('PER_CLIENT', { namespaceId: 474701, simple: { limit: 240, period: 60 } }),
        PER_LOCATION: Cloudflare.RateLimit('PER_LOCATION', { namespaceId: 474702, simple: { limit: 600, period: 60 } }),
      },
    })
    return { version: release.versionId, deployment: release.deploymentId }
  }),
)
