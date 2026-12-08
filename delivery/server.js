import http from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { openLibrary } from '../catalog/library.js'
import { normalizeDraft } from '../edition/document.js'

const media = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
}

async function staticFiles(root) {
  const entries = new Map()
  entries.set('/', join(root, 'index.html'))
  entries.set('/index.html', join(root, 'index.html'))
  for (const group of ['catalog', 'desk', 'edition', 'delivery', 'evidence', 'release']) {
    const directory = join(root, group)
    for (const item of await readdir(directory, { withFileTypes: true })) {
      if (!item.isFile() || !['.js', '.css'].includes(extname(item.name))) continue
      if (['server.js', 'library.js'].includes(item.name)) continue
      entries.set('/' + group + '/' + item.name, join(directory, item.name))
    }
  }
  return entries
}

function answer(req, res, status, bytes, mediaType, extra = {}) {
  if (res.destroyed || res.writableEnded) return
  res.writeHead(status, {
    'Content-Type': mediaType,
    'Content-Length': bytes.length,
    'Cache-Control': 'no-store',
    ...extra,
  })
  res.end(req.method === 'HEAD' ? undefined : bytes)
}

function json(req, res, status, object) {
  answer(req, res, status, Buffer.from(JSON.stringify(object)), 'application/json; charset=utf-8')
}

async function serveFont(req, res, url, library, id) {
  const file = library.file(id)
  if (!file) return json(req, res, 404, { error: 'Volume not found' })
  const delay = Number(url.searchParams.get('delay') ?? 0)
  if (!Number.isInteger(delay) || delay < 0 || delay > 900) {
    return json(req, res, 400, { error: 'Delivery delay outside range' })
  }
  const etag = '"' + file.digest + '"'
  const headers = {
    'Cache-Control': 'private, max-age=0, must-revalidate',
    'ETag': etag,
    'Server-Timing': 'hold;dur=' + delay,
  }
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers)
    res.end()
    return
  }
  if (delay) await new Promise(resolve => setTimeout(resolve, delay))
  answer(req, res, 200, file.bytes, 'font/ttf', headers)
}

export async function createDeskServer(root = fileURLToPath(new URL('../', import.meta.url))) {
  const files = await staticFiles(root)
  const library = await openLibrary(root)
  const stored = JSON.parse(await readFile(join(root, 'assets', 'editions.json'), 'utf8'))
  const editions = stored.map(normalizeDraft)
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return json(req, res, 405, { error: 'Use GET or HEAD' })
      }
      const url = new URL(req.url, 'http://127.0.0.1')
      if (url.pathname === '/api/catalog') return json(req, res, 200, library.catalog())
      if (url.pathname === '/api/editions') return json(req, res, 200, editions)
      const glyph = /^\/api\/glyph\/([a-z]+)\/(\d{1,7})$/.exec(url.pathname)
      if (glyph) {
        const item = library.specimen(glyph[1], Number(glyph[2]))
        return json(req, res, item ? 200 : 404, item ?? { error: 'Unmapped character' })
      }
      const font = /^\/fonts\/([a-z]+)\.ttf$/.exec(url.pathname)
      if (font) return await serveFont(req, res, url, library, font[1])
      const path = files.get(url.pathname)
      if (!path) return json(req, res, 404, { error: 'Page not found' })
      const bytes = await readFile(path)
      answer(req, res, 200, bytes, media[extname(path)])
    } catch (error) {
      json(req, res, 500, { error: error.message })
    }
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2]
  const server = await createDeskServer(root)
  const port = Number(process.env.PORT || 4174)
  server.listen(port, '127.0.0.1', () => {
    console.log('FontWindow listening on http://127.0.0.1:' + server.address().port)
  })
}
