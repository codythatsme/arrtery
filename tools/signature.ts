// The signing key stays with OpenSSL, which handles prompting for the password.
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { verify } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const head = Buffer.from('302a300506032b6570032100', 'hex')
export function releaseKey() {
  return readFileSync(join(import.meta.dirname, '../server/app/updates.blood'), 'utf8').match(
    /^priv const RELEASE_KEY: str = "([0-9a-f]*)"$/m,
  )![1]
}
function openssl(...args: string[]) {
  return execFileSync('openssl', args, { stdio: ['inherit', 'pipe', 'inherit'] })
}
export function publicKey(key: string) {
  const whole = openssl('pkey', '-in', key, '-pubout', '-outform', 'DER')
  if (whole.length !== 44 || !whole.subarray(0, head.length).equals(head))
    throw Error(key + ' is no Ed25519 key')
  return whole.subarray(head.length).toString('hex')
}
export function main(args: string[], key = releaseKey()) {
  const [action, file, sums] = args
  if (action === 'public' && args.length === 2) console.log(publicKey(file))
  else if (action === 'sign' && args.length === 3) {
    openssl('pkeyutl', '-sign', '-inkey', file, '-rawin', '-in', sums, '-out', sums + '.sig')
    main(['check', sums], key)
  } else if (action === 'check' && args.length === 2) {
    if (!key) return console.log('RELEASE_KEY is empty: releases are not signed')
    const signature = file + '.sig'
    const pub = {
      key: Buffer.concat([head, Buffer.from(key, 'hex')]),
      format: 'der' as const,
      type: 'spki' as const,
    }
    if (!existsSync(signature) || !verify(null, readFileSync(file), pub, readFileSync(signature)))
      throw Error(
        signature +
          ' is not there, or not made with the key that RELEASE_KEY names. Every update to this release would be refused',
      )
    console.log(signature + ' is good')
  } else throw Error('Usage: node tools/signature.ts public KEY | sign KEY SHA256SUMS | check SHA256SUMS')
}
if (import.meta.main) main(process.argv.slice(2))
