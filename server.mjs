import { execFile } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { access, readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { loadArticle, loadCorpusCatalog, materialStatus, parseGrammarReference, parseTextSearchTsv, resolveMaterials, searchCatalog, searchGrammar } from './server/materials.mjs'

const execFileAsync = promisify(execFile)
const projectRoot = path.dirname(fileURLToPath(import.meta.url))
try {
  process.loadEnvFile?.(path.join(projectRoot, '.env'))
} catch (error) {
  if (error?.code !== 'ENOENT') console.warn(`Could not load .env: ${error.message}`)
}
const paths = resolveMaterials()
const production = process.argv.includes('--production')
const port = Number(process.env.PORT || 5173)
const host = process.env.HOST || '127.0.0.1'
const leasePath = '/home/roku/.local/bin/roku-resource-lease'
let catalogPromise
let grammarPromise

const getCatalog = () => catalogPromise ||= loadCorpusCatalog(paths)
const getGrammar = () => grammarPromise ||= readFile(paths.grammarPath, 'utf8').then(parseGrammarReference)

function json(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(payload))
}

function numberParam(value, fallback, max) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(0, Math.min(parsed, max)) : fallback
}

async function exactTextSearch(query, limit, catalog) {
  const command = ['python3', paths.queryScript, 'text-search', query, '--branch', 'en', '--limit', String(limit), '--context', '0']
  let executable = command[0]
  let args = command.slice(1)
  try {
    await access(leasePath)
    executable = leasePath
    args = ['run', '--timeout', '90', '--label', 'grammar-corpus-query', 'background', '--', ...command]
  } catch {
    // The repository also works away from the shared build host.
  }
  const { stdout } = await execFileAsync(executable, args, { cwd: paths.root, timeout: 120_000, maxBuffer: 5 * 1024 * 1024 })
  return parseTextSearchTsv(stdout, catalog)
}

async function handleApi(request, response, requestUrl) {
  try {
    if (requestUrl.pathname === '/api/config') {
      const [status, catalog, grammar] = await Promise.all([materialStatus(paths), getCatalog(), getGrammar()])
      return json(response, 200, { status, counts: { ...catalog.counts, grammarEntries: grammar.entries.length, grammarChapters: grammar.chapters.length }, chapters: grammar.chapters, defaultSlug: catalog.bySlug.has('scp-173') ? 'scp-173' : catalog.pages[0]?.slug, alignmentNotice: '段落対応は構造と固有表現による候補です。翻訳の正確性を保証するものではありません。' })
    }
    if (requestUrl.pathname === '/api/corpus/search') {
      const catalog = await getCatalog()
      const query = (requestUrl.searchParams.get('q') || '').slice(0, 200)
      const limit = numberParam(requestUrl.searchParams.get('limit'), 30, 100)
      const translatedOnly = requestUrl.searchParams.get('translated') === 'true'
      const scope = requestUrl.searchParams.get('scope') || 'articles'
      const results = scope === 'text' && query.trim() ? await exactTextSearch(query, limit, catalog) : searchCatalog(catalog, query, limit, translatedOnly)
      return json(response, 200, { query, scope, results })
    }
    if (requestUrl.pathname === '/api/corpus/article') {
      const slug = requestUrl.searchParams.get('slug') || ''
      const article = await loadArticle(paths, await getCatalog(), slug)
      return json(response, 200, article)
    }
    if (requestUrl.pathname === '/api/grammar') {
      const reference = await getGrammar()
      const query = (requestUrl.searchParams.get('q') || '').slice(0, 200)
      const chapter = requestUrl.searchParams.get('chapter') || ''
      const limit = numberParam(requestUrl.searchParams.get('limit'), 50, 100)
      const offset = numberParam(requestUrl.searchParams.get('offset'), 0, 1000)
      return json(response, 200, { query, chapter, ...searchGrammar(reference, query, chapter, limit, offset) })
    }
    return json(response, 404, { error: 'API endpoint not found' })
  } catch (error) {
    console.error(error)
    return json(response, error.statusCode || 500, { error: error.message || 'Unexpected server error' })
  }
}

const mimeTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }

async function serveProduction(request, response, pathname) {
  const dist = path.join(projectRoot, 'dist')
  const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '')
  const candidate = path.resolve(dist, requested)
  const filePath = candidate.startsWith(dist) ? candidate : path.join(dist, 'index.html')
  let resolved = filePath
  try {
    if (!(await stat(resolved)).isFile()) resolved = path.join(dist, 'index.html')
  } catch {
    resolved = path.join(dist, 'index.html')
  }
  response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(resolved)] || 'application/octet-stream' })
  createReadStream(resolved).pipe(response)
}

const vite = production ? null : await createViteServer({ root: projectRoot, server: { middlewareMode: true }, appType: 'spa' })
const server = createServer(async (request, response) => {
  const requestUrl = new URL(request.url || '/', `http://${request.headers.host || `${host}:${port}`}`)
  if (requestUrl.pathname.startsWith('/api/')) return handleApi(request, response, requestUrl)
  if (vite) return vite.middlewares(request, response, () => json(response, 404, { error: 'Not found' }))
  return serveProduction(request, response, requestUrl.pathname)
})

server.listen(port, host, () => {
  console.log(`Clause corpus reader: http://${host}:${port}`)
  console.log(`Materials: ${paths.root}`)
})
