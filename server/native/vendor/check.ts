import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const published = '0ec0baba5c3f7d2a1b50193495f90d4336bf218d7d10ee29af0c7dedf16d3156'
const found = createHash('sha3-256')
  .update(readFileSync(new URL('sqlite3.c', import.meta.url)))
  .digest('hex')
if (found !== published) throw Error("vendor/sqlite3.c is not SQLite's: " + found)
console.log("= vendor/sqlite3.c is SQLite's own")
