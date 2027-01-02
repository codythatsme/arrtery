import * as GitHub from '@alchemy.run/github'
import * as Alchemy from 'alchemy'
import * as Effect from 'effect/Effect'
import { githubProviders, publicRepository } from './repository.ts'
import { checks, repo, workers } from './settings.ts'
import { state } from './state.ts'

export default Alchemy.Stack(
  'ArrteryGitHub',
  { providers: githubProviders, state },
  Effect.gen(function* () {
    yield* publicRepository(repo, checks)
    const production = yield* GitHub.Environment('Production', {
      owner: repo.owner,
      repository: repo.repository,
      name: workers.website.environment,
      deploymentBranchPolicy: { customBranchPolicies: ['main'] },
    })
    return { environment: production.htmlUrl }
  }),
)
