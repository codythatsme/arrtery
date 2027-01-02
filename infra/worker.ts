import * as Cloudflare from '@alchemy.run/cloudflare'
import * as GitHub from '@alchemy.run/github'
import * as Alchemy from 'alchemy'
import * as Output from 'alchemy/Output'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import { repo } from './settings.ts'
import { state } from './state.ts'

// A new Worker serves only a 404 until the first release from main.
export const placeholder = { directory: 'empty', notFoundHandling: '404-page' } as const

const providers = Layer.mergeAll(Cloudflare.providers(), GitHub.providers({ baseUrl: 'github.com' }))
type Requirements = Cloudflare.Providers | GitHub.Providers

// Create a Worker and the one token that can publish it, and leave that token in the Worker's GitHub environment.
// Resource names here and in the stacks identify what is live. Renaming one replaces it.
export const workerStack = (
  settings: { stack: string, name: string },
  resources: {
    environment: Effect.Effect<Pick<GitHub.Environment, 'name'>, never, Requirements>
    worker: Effect.Effect<Pick<Cloudflare.Worker, 'workerId' | 'url'>, never, Requirements>
  },
) => Alchemy.Stack(
  settings.stack,
  { providers, state },
  Effect.gen(function* () {
    const production = yield* resources.environment
    const worker = yield* resources.worker
    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment
    const token = yield* Cloudflare.ApiToken.AccountApiToken('Publisher', {
      name: settings.name + '-production',
      accountId,
      policies: [{
        effect: 'allow',
        permissionGroups: ['Individual Workers Editor'],
        resources: worker.workerId.pipe(Output.map(id => ({
          [`com.cloudflare.api.account.${accountId}`]: {
            [`com.cloudflare.edge.worker.script.${id}`]: '*',
          },
        }))),
      }],
    })

    const target = { owner: repo.owner, repository: repo.repository, environment: production.name }
    yield* GitHub.Variable('Account', { ...target, name: 'CLOUDFLARE_ACCOUNT_ID', value: accountId })
    yield* GitHub.Secret('PublisherSecret', { ...target, name: 'CLOUDFLARE_API_TOKEN', value: token.value })
    return { url: worker.url, environment: production.name }
  }),
)
