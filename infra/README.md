# arrtery infrastructure

These [Alchemy](https://alchemy.run) stacks manage the arrtery repository on GitHub and its Workers on Cloudflare. A maintainer runs them locally. Workflows publish new versions with a token that can only change one Worker.

| Stack | Manages |
| --- | --- |
| [github](github.ts) | Merge rules for `main`, required checks, auto-merge, secret scanning, push protection, private vulnerability reporting and the `www-production` environment |
| [website](website.ts) | The `arrtery-www` Worker, `arrtery.app` and the website's publishing token |
| [tvdb](tvdb.ts) | The `arrtery-tvdb` Worker, `tvdb.arrtery.app`, its publishing token and the `tvdb-production` environment |

[settings.ts](settings.ts) has the names, required checks and secrets. Everybody needs a pull request to change `main`, including admins. Force pushes and deletion are blocked. A solo maintainer can merge without a second reviewer.

Run `npm run` at the repository root to list the infrastructure commands. They install their dependencies in `infra/` when needed.

## Plan and apply

Use Node 22.18 or newer. Sign in to GitHub CLI as an administrator of the repository. The Worker stacks also need [Bloodpact](https://github.com/codythatsme/bloodpact) and the [saved state](#state).

```sh
npm run infra:plan
npm run infra:apply -- github
npm run infra:plan -- github
```

`plan` only reads. It compares GitHub's current merge rules and security settings with the policy, and the Workers with their saved state. Read it before you apply, because `apply` doesn't ask again. The last plan should say `no changes`.

- The repository is pinned by its number. Another one with the same name is refused, and so is a private one.
- Stricter rules on `main` stay in place. If a repair would remove one, the plan stops so that you can add it to the policy.
- **Changing or replacing a Worker can put its placeholder online**, a plain 404. Run its publishing workflow on `main` right afterwards. Replacing one also changes what its token can publish.

Only require a check in [settings.ts](settings.ts) once its job runs on every pull request. Otherwise nothing can merge.

## Secrets

`npm run infra:secrets` compares the secrets on GitHub with [settings.ts](settings.ts). It shows names and dates. GitHub never returns values.

| Environment | Secret | Set by |
| --- | --- | --- |
| `www-production` | `CLOUDFLARE_API_TOKEN` | `npm run infra:apply -- website` |
| `tvdb-production` | `CLOUDFLARE_API_TOKEN` | `npm run infra:apply -- tvdb` |
| `tvdb-production` | `TVDB_API_KEY` | `npm run infra:secrets -- set TVDB_API_KEY` |

Only `main` can deploy to these environments. Each Cloudflare token has the Individual Workers Editor permission for one Worker. The TheTVDB key goes from Bloodpact straight to GitHub and is never in the saved state. After replacing it, run the Worker's publishing workflow on `main`.

The Worker stacks ask Bloodpact for the login named `arrtery Cloudflare provisioner`. Its password is an account-owned token that can create other tokens, so never give it to a workflow. It needs two policies.

| Scope | Permissions |
| --- | --- |
| Entire account | Workers Admin, Account API Tokens Write |
| `arrtery.app` only | Zone Read, Workers Routes Write |

If a publishing token may have leaked, revoke it in Cloudflare first.

## State

Alchemy remembers what it manages in `~/.local/state/arrtery-infra`. **The files contain the publishing tokens.** Every checkout on the machine shares them, and only you can read them.

- Back the folder up to encrypted storage after each apply. Never commit it or attach it to a workflow.
- Apply from one machine. To move to another, restore the folder there and remove the old copy.
- The Worker stacks refuse to run without their state. Alchemy would otherwise overwrite the live site and issue a second token. Use `--new` only for a Worker that has never existed.
- Stack and resource names in the code identify what is live. Renaming one replaces it.

Treat `infra/.alchemy/log` as private too.

## Test

`npm run infra:test` checks types and runs every command against simulated services. It needs no account. Use `npm run infra:setup` after changing the lockfile.
