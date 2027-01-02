import { homedir } from 'node:os'
import { join } from 'node:path'

// Pinned by number. A renamed or replaced repository must never receive these settings.
export const repo = { owner: 'codythatsme', repository: 'arrtery', repositoryId: 1508691313 }

// GitHub Actions jobs that every pull request reports.
export const checks = ['linux (ubuntu-24.04)', 'linux (ubuntu-24.04-arm)', 'Check website']

export const cloudflareAccount = 'f1ee45cf1a7adbd421b1541588d23216'

// The login in Bloodpact with the administrative Cloudflare token.
export const provisioner = 'arrtery Cloudflare provisioner'

// Each Worker has its own stack, publishing token and GitHub environment.
export const workers = {
  website: { stack: 'ArrteryWebsite', name: 'arrtery-www', domain: 'arrtery.app', environment: 'www-production' },
  tvdb: { stack: 'ArrteryTvdb', name: 'arrtery-tvdb', domain: 'tvdb.arrtery.app', environment: 'tvdb-production' },
}

// Every secret the workflows may use. A stack sets its own. `npm run infra:secrets -- set` sends the others from Bloodpact.
export const secrets: Record<string, Record<string, { stack: string } | { title: string, field: string }>> = {
  'www-production': { CLOUDFLARE_API_TOKEN: { stack: 'website' } },
  'tvdb-production': {
    CLOUDFLARE_API_TOKEN: { stack: 'tvdb' },
    TVDB_API_KEY: { title: 'thetvdb.com API Key', field: 'credential' },
  },
}

// Alchemy's record of what it manages, with the publishing tokens. Every checkout on this machine shares it.
export const stateDirectory = join(homedir(), '.local/state/arrtery-infra')
