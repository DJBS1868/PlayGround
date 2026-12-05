import { createServer } from 'node:http'
import { readFileSync, statSync, existsSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'

const root = resolve(process.cwd(), 'dist')
const port = Number(process.env.PORT || 3000)
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon'
}
if (!existsSync(join(root, 'index.html'))) {
  console.error('Missing dist/index.html — run npm run build first.')
  process.exit(1)
}
const server = createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    let path = resolve(root, '.' + decodeURIComponent(url.pathname))
    if (path !== root && !path.startsWith(root + sep)) { res.writeHead(403); res.end('Forbidden'); return }
    if (!existsSync(path) || statSync(path).isDirectory()) path = join(root, 'index.html')
    const body = readFileSync(path)
    res.writeHead(200, {
      'Content-Type': mime[extname(path).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': extname(path) === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff'
    })
    res.end(body)
  } catch (error) {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Not found')
  }
})
server.listen(port, '0.0.0.0', () => console.log(`Harvest Valley serving dist/ on http://0.0.0.0:${port}`))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)))
