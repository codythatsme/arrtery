import * as Cloudflare from '@alchemy.run/cloudflare'
import * as GitHub from '@alchemy.run/github'
import { repo, workers } from './settings.ts'
import { placeholder, workerStack } from './worker.ts'

const { name, domain, environment } = workers.tvdb

export default workerStack(workers.tvdb, {
  // A separate environment, so that its credentials cannot publish the website.
  environment: GitHub.Environment('Production', {
    owner: repo.owner,
    repository: repo.repository,
    name: environment,
    deploymentBranchPolicy: { customBranchPolicies: ['main'] },
  }),
  worker: Cloudflare.Worker('Catalogue', {
    name,
    domain,
    workersDev: false,
    // The address of a request has the search in it. Releases inherit these settings from the parent Worker.
    observability: { enabled: false, logs: { enabled: false, invocationLogs: false } },
    assets: placeholder,
  }),
})
