// Independent PAR2 writer. The server's recovery reader shares no code with it.
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
const md5 = (data: Buffer) => createHash('md5').update(data).digest()
export function uint32(n: number) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n)
  return b
}
function uint64(n: number) {
  const b = Buffer.alloc(8)
  b.writeBigUInt64LE(BigInt(n))
  return b
}
export function packet(id: Buffer, kind: string | Buffer, body: Buffer) {
  const tag = Buffer.alloc(8)
  Buffer.from(kind).copy(tag)
  const rest = Buffer.concat([id, Buffer.from('PAR 2.0\0'), tag, body, Buffer.alloc(-body.length & 3)])
  return Buffer.concat([Buffer.from('PAR2\0PKT'), uint64(32 + rest.length), md5(rest), rest])
}
export const powers = new Uint16Array(65535)
powers[0] = 1
for (let i = 1; i < powers.length; i++) {
  const x = powers[i - 1] << 1
  powers[i] = x & 65536 ? x ^ 0x1100b : x
}
export function constants(n: number) {
  const result: number[] = []
  for (let i = 1; i < 65535 && result.length < n; i++) if (i % 3 && i % 5 && i % 17 && i % 257) result.push(i)
  return result
}
export function recovery_block(blocks: Buffer[], exponent: number) {
  const out = Buffer.alloc(blocks[0].length),
    coefficients = constants(blocks.length)
  const lo = new Uint16Array(256),
    hi = new Uint16Array(256)
  for (const [i, block] of blocks.entries()) {
    const by = (coefficients[i] * exponent) % 65535
    for (let bit = 0; bit < 8; bit++)
      for (let j = 0; j < 1 << bit; j++) {
        lo[j + (1 << bit)] = lo[j] ^ powers[(by + bit) % 65535]
        hi[j + (1 << bit)] = hi[j] ^ powers[(by + bit + 8) % 65535]
      }
    for (let j = 0; j < block.length; j += 2) {
      const word = lo[block[j]] ^ hi[block[j + 1]]
      out[j] ^= word
      out[j + 1] ^= word >> 8
    }
  }
  return out
}
export const size_of_block = (total: number, blocks = 100) => Math.max(4, Math.ceil(total / blocks / 4) * 4)
export function volumes(recovery: number, first = 0) {
  const cut: [number, number][] = []
  for (let n = 1; recovery > 0; n *= 2) {
    n = Math.min(n, recovery)
    cut.push([first, n])
    first += n
    recovery -= n
  }
  return cut
}
type Options = {
  base?: string
  block?: number
  recovery?: number
  first?: number
  cut?: [number, number][]
  creator?: string
}
export function create(
  files: [string, Buffer][],
  {
    base = 'post',
    block = size_of_block(files.reduce((t, [, b]) => t + b.length, 0)),
    recovery = 0,
    first = 0,
    cut = volumes(recovery, first),
    creator = "arrtery's mock server",
  }: Options = {},
) {
  if (block % 4 || block <= 0) throw Error('a block is a multiple of four bytes long')
  const known = files
    .map(([name, data]) => {
      if (!data.length && !name) throw Error('a file without a name')
      const about = Buffer.concat([md5(data.subarray(0, 16384)), uint64(data.length), Buffer.from(name)])
      return { id: md5(about), about, data }
    })
    .sort((a, b) => Buffer.compare(Buffer.from(a.id).reverse(), Buffer.from(b.id).reverse()))
  const main = Buffer.concat([uint64(block), uint32(known.length), ...known.map((f) => f.id)])
  const ours = md5(main),
    packets = [packet(ours, 'Main', main)],
    blocks: Buffer[] = []
  for (const { id, about, data } of known) {
    const sums = [id]
    for (let i = 0; i < data.length; i += block) {
      const b = Buffer.alloc(block)
      data.copy(b, 0, i, i + block)
      blocks.push(b)
      sums.push(md5(b), uint32(crc32(b)))
    }
    packets.push(
      packet(ours, 'FileDesc', Buffer.concat([id, md5(data), about])),
      packet(ours, 'IFSC', Buffer.concat(sums)),
    )
  }
  if (blocks.length > 32768) throw Error('too many blocks')
  packets.push(packet(ours, 'Creator', Buffer.from(creator)))
  const index = Buffer.concat(packets),
    out: Record<string, Buffer> = { [base + '.par2']: index }
  if (!blocks.length) return out
  const wide = Math.max(3, String(Math.max(0, ...cut.map(([a, n]) => a + n))).length)
  for (const [start, n] of cut) {
    const body: Buffer[] = []
    for (let i = 0; i < n; i++)
      body.push(
        packet(ours, 'RecvSlic', Buffer.concat([uint32(start + i), recovery_block(blocks, start + i)])),
        packets[i % packets.length],
      )
    out[`${base}.vol${String(start).padStart(wide, '0')}+${String(n).padStart(2, '0')}.par2`] = Buffer.concat(
      [...body, index],
    )
  }
  return out
}
