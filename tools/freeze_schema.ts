// Dump the populated database as SQL, then verify the dump by loading and writing it again.
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ROOT, FOLDER, number, released } from './schemas.ts'
function tables(db: DatabaseSync) {
  return db
    .prepare(
      "SELECT name,sql FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all() as { name: string; sql: string }[]
}
const identifier = (name: string) => '"' + name.replaceAll('"', '""') + '"'
export function written(db: DatabaseSync, folder: string) {
  const lines = ['application_id', 'user_version'].map(
    (name) => `PRAGMA ${name} = ${db.prepare('PRAGMA ' + name).get()![name]};`,
  )
  for (const { name, sql } of tables(db)) {
    const table = identifier(name)
    lines.push(sql + ';')
    const values = db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((row) => 'quote(' + identifier(String(row.name)) + ')')
    for (const row of db.prepare(`SELECT ${values.join("||','||")} AS vals FROM ${table}`).iterate())
      lines.push(`INSERT INTO ${table} VALUES(${row.vals});`)
  }
  for (const { sql } of db
    .prepare(
      "SELECT sql FROM sqlite_schema WHERE type IN ('index','trigger','view') AND sql IS NOT NULL ORDER BY rowid",
    )
    .iterate())
    lines.push(sql + ';')
  return lines.join('\n').replaceAll(folder, '/srv/arrtery') + '\n'
}
if (import.meta.main) {
  const [path, folder] = process.argv.slice(2),
    name = number() + '.sql',
    since = released()[name]
  if (since) throw Error(`The schema ${number()} was released with ${since} and stays as it is.`)
  const db = new DatabaseSync(path, { readOnly: true })
  if (db.prepare('PRAGMA user_version').get()!.user_version !== number())
    throw Error('The database does not have the expected schema number')
  const all = tables(db),
    empty = all.filter(({ name }) => !db.prepare('SELECT 1 FROM ' + identifier(name) + ' LIMIT 1').get())
  if (empty.length * 2 >= all.length)
    throw Error('Too many empty tables: ' + empty.map((t) => t.name).join(', '))
  const text = written(db, folder)
  db.close()
  const again = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false })
  again.exec(text)
  if (written(again, folder) !== text) throw Error('Reading the schema back changed it')
  again.close()
  mkdirSync(join(ROOT, FOLDER), { recursive: true })
  writeFileSync(join(ROOT, FOLDER, name), text)
  console.log(`= ${FOLDER}/${name}, ${Math.floor(text.length / 1000)} KB`)
}
