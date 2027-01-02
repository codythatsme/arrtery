import * as Cloudflare from '@alchemy.run/cloudflare'
import * as GitHub from '@alchemy.run/github'
import { workers } from './settings.ts'
import { placeholder, workerStack } from './worker.ts'

const { name, domain } = workers.website

export default workerStack(workers.website, {
  environment: GitHub.Environment.ref('Production', { stack: 'ArrteryGitHub', stage: 'production' }),
  worker: Cloudflare.Worker('Website', { name, domain, workersDev: false, assets: placeholder }),
})
