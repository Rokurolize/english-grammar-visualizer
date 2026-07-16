import { execFile } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { access, readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { analyzeBlock } from './src/analyzer.ts'
import { ANALYZER_VERSION, GRAMMAR_SCHEMA_VERSION, RULE_REGISTRY_VERSION } from './src/grammar-model.ts'
import { buildRuleRegistry, validateRuleRegistry } from './src/rule-registry.ts'
import { DEFAULT_INDEX_PATH, inspectGrammarIndex, loadIndexedBlock } from './server/grammar-index.mjs'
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
let registryPromise

const getCatalog = () => catalogPromise ||= loadCorpusCatalog(paths)
const getGrammar = () => grammarPromise ||= readFile(paths.grammarPath, 'utf8').then(parseGrammarReference)
const getRegistry = () => registryPromise ||= getGrammar().then((grammar) => {
  const registry = buildRuleRegistry(grammar.entries)
  const validation = validateRuleRegistry(registry)
  if (!validation.valid) throw new Error(`Royal Grammar registry is invalid: ${validation.errors.join('; ')}`)
  return registry
})

async function releaseInformation() {
  try {
    return JSON.parse(await readFile(path.join(projectRoot, 'grammar-index.release.json'), 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    return { error: error.message }
  }
}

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
      const [status, catalog, grammar, index, release] = await Promise.all([materialStatus(paths), getCatalog(), getGrammar(), inspectGrammarIndex(DEFAULT_INDEX_PATH), releaseInformation()])
      return json(response, 200, { status, counts: { ...catalog.counts, grammarEntries: grammar.entries.length, grammarChapters: grammar.chapters.length }, chapters: grammar.chapters, defaultSlug: catalog.bySlug.has('scp-173') ? 'scp-173' : catalog.pages[0]?.slug, alignmentNotice: '段落対応は構造と固有表現による候補です。翻訳の正確性を保証するものではありません。', grammarIndex: { ...index, expected: { schemaVersion: GRAMMAR_SCHEMA_VERSION, analyzerVersion: ANALYZER_VERSION, registryVersion: RULE_REGISTRY_VERSION }, release } })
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
    if (requestUrl.pathname === '/api/grammar/analysis') {
      const slug = requestUrl.searchParams.get('slug') || ''
      const blockId = requestUrl.searchParams.get('blockId') || ''
      if (!blockId) return json(response, 400, { error: 'blockId is required' })
      const [article, registry] = await Promise.all([loadArticle(paths, await getCatalog(), slug), getRegistry()])
      const pair = article.pairs.find((candidate) => candidate.en.id === blockId)
      const block = pair?.en
      if (!block || block.id.includes('missing')) return json(response, 404, { error: 'English block not found' })
      const indexed = loadIndexedBlock(DEFAULT_INDEX_PATH, slug, block, registry, article.sourceHash)
      const hasStoredAnalysis = Array.isArray(indexed.sentences)
      let document = hasStoredAnalysis ? { schemaVersion: GRAMMAR_SCHEMA_VERSION, analyzerVersion: ANALYZER_VERSION, registryVersion: RULE_REGISTRY_VERSION, slug, blockId, sourceHash: article.sourceHash, sourceLength: block.text.length, state: indexed.state, stateReasonEn: indexed.reasonEn, stateReasonJa: indexed.reasonJa, sentences: indexed.sentences } : analyzeBlock(slug, blockId, block.text, article.sourceHash, { registry, hasBlockContext: true, hasArticleContext: true })
      if (pair.status === 'aligned' && pair.ja?.id && !pair.ja.id.includes('missing')) document = { ...document, sentences: document.sentences.map((sentence) => ({ ...sentence, translationRisks: sentence.translationRisks.map((risk) => ({ ...risk, japaneseTargetIds: [pair.ja.id] })) })) }
      return json(response, 200, { document, index: { state: indexed.state, reasonEn: indexed.reasonEn, reasonJa: indexed.reasonJa, metadata: indexed.metadata || null }, fallback: !hasStoredAnalysis })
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
