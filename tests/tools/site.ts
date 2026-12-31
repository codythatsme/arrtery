// Serve the installer fixtures on loopback.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, basename } from 'node:path'
const [folder, port] = process.argv.slice(2)
createServer(async (req, res) => {
  if (req.url === '/') return res.end('ready')
  try {
    res.end(await readFile(join(folder, basename(req.url!))))
  } catch {
    res.writeHead(404).end()
  }
}).listen(Number(port), '127.0.0.1')
