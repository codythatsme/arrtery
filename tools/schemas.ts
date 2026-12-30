// A schema is immutable once it has shipped in a tagged release.
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve, basename } from 'node:path'
import { execFileSync } from 'node:child_process'
export const ROOT = resolve(import.meta.dirname, '..'),
  FOLDER = 'server/store/released'
export function number(root = ROOT) {
  return (
    Number(
      readFileSync(join(root, 'server/store/upgrade.blood'), 'utf8').match(
        /priv const STEPS: \[str; (\d+)\]/,
      )![1],
    ) + 1
  )
}
function git(cwd: string, ...args: string[]) {
  return execFileSync('git', args, { cwd })
}
export function released(root = ROOT) {
  const out: Record<string, string> = {}
  for (const tag of git(root, 'tag', '--list', 'v[0-9]*', '--sort=v:refname')
    .toString()
    .split(/\s+/)
    .filter(Boolean)) {
    for (const path of git(root, 'ls-tree', '--name-only', tag, FOLDER + '/')
      .toString()
      .split('\n')) {
      if (path.endsWith('.sql')) out[basename(path)] ??= tag
    }
  }
  return out
}
export function wrong(root = ROOT, release = false) {
  const errors: string[] = []
  for (const [name, tag] of Object.entries(released(root))) {
    const file = join(root, FOLDER, name),
      message = `${FOLDER}/${name} was released with ${tag} and `
    if (!existsSync(file)) errors.push(message + 'is gone')
    else if (!readFileSync(file).equals(git(root, 'show', `${tag}:${FOLDER}/${name}`)))
      errors.push(
        message + 'is another one now: leave it, and add a step to STEPS in server/store/upgrade.blood',
      )
  }
  if (release && !existsSync(join(root, FOLDER, number(root) + '.sql')))
    errors.push(`${FOLDER}/${number(root)}.sql is not there: run ./dev freeze, and commit it`)
  return errors
}
if (import.meta.main) {
  const errors = wrong(ROOT, process.argv.includes('--release'))
  console.log(errors.join('\n') || '= schema ' + number())
  if (errors.length) process.exitCode = 1
}
