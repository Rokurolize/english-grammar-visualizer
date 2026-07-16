import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { analyzeSentence, sentenceSpans } from '../src/analyzer.ts'
import { ANALYZER_VERSION, GRAMMAR_SCHEMA_VERSION, RULE_REGISTRY_VERSION } from '../src/grammar-model.ts'
import { buildRuleRegistry, validateRuleRegistry } from '../src/rule-registry.ts'
import { encodeAnalysisBlock, openWritableIndex, sha256, STORAGE_ENCODING } from '../server/grammar-index.mjs'
import { loadCorpusCatalog, parseGrammarReference, parseWikidotBlocks, resolveMaterials } from '../server/materials.mjs'

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

function parseArgs(argv) {
  const options = { index: path.join(projectRoot, '.cache/grammar/index.sqlite'), limit: Infinity, slug: '', surfaceOnly: false, force: false }
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index]
    if (value === '--index') options.index = path.resolve(argv[++index])
    else if (value === '--limit') options.limit = Math.max(1, Number(argv[++index]))
    else if (value === '--slug') options.slug = argv[++index]
    else if (value === '--surface-only') options.surfaceOnly = true
    else if (value === '--force') options.force = true
    else throw new Error(`Unknown argument: ${value}`)
  }
  return options
}

class SpacyClient {
  constructor(child, info) {
    this.child = child
    this.info = info
    this.serial = 0
    this.pending = new Map()
  }

  static async create() {
    const python = process.env.GRAMMAR_PYTHON || path.join(projectRoot, '.cache/grammar/venv/bin/python')
    const child = spawn(python, [path.join(projectRoot, 'scripts/spacy_worker.py')], { stdio: ['pipe', 'pipe', 'inherit'] })
    const lines = readline.createInterface({ input: child.stdout })
    const ready = await new Promise((resolve, reject) => {
      const onExit = (code) => reject(new Error(`spaCy worker exited before startup with code ${code}`))
      child.once('exit', onExit)
      lines.once('line', (line) => {
        child.off('exit', onExit)
        const info = JSON.parse(line)
        if (!info.ready) reject(new Error(info.error || 'spaCy worker startup failed'))
        else resolve(info)
      })
      child.once('error', reject)
    })
    const client = new SpacyClient(child, ready)
    lines.on('line', (line) => {
      const message = JSON.parse(line)
      const pending = client.pending.get(message.id)
      if (!pending) return
      client.pending.delete(message.id)
      if (message.error) pending.reject(new Error(message.error))
      else pending.resolve(message.results)
    })
    child.on('exit', (code) => {
      for (const pending of client.pending.values()) pending.reject(new Error(`spaCy worker exited with code ${code}`))
      client.pending.clear()
    })
    return client
  }

  parse(items) {
    const id = ++this.serial
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.child.stdin.write(`${JSON.stringify({ id, items })}\n`, (error) => {
        if (error) { this.pending.delete(id); reject(error) }
      })
    })
  }

  close() {
    this.child.stdin.end()
  }
}

function setMetadata(database, key, value) {
  database.prepare('INSERT INTO metadata(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value))
}

function writePage(database, page, sourceHash, blocks, documents, pageStatus, diagnostics) {
  database.exec('BEGIN IMMEDIATE')
  try {
    database.prepare('DELETE FROM page WHERE slug = ?').run(page.slug)
    database.prepare('INSERT INTO page(slug, source_hash, status, block_count, analysis_count, diagnostics, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(page.slug, sourceHash, pageStatus, blocks.length, documents.reduce((total, document) => total + document.sentences.length, 0), JSON.stringify(diagnostics), new Date().toISOString())
    const insertBlock = database.prepare('INSERT INTO block(slug, block_id, ordinal, text_hash, line_start, line_end, sentence_count, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    const insertAnalysis = database.prepare('INSERT INTO analysis(slug, block_id, sentence_count, encoding, analysis_blob) VALUES (?, ?, ?, ?, ?)')
    for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
      const block = blocks[blockIndex]
      const document = documents[blockIndex]
      insertBlock.run(page.slug, block.id, blockIndex, sha256(block.text), block.lineStart, block.lineEnd, document.sentences.length, document.state)
      if (document.sentences.length) insertAnalysis.run(page.slug, block.id, document.sentences.length, STORAGE_ENCODING, encodeAnalysisBlock(document.sentences))
    }
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  await mkdir(path.dirname(options.index), { recursive: true })
  const paths = resolveMaterials()
  const [catalog, referenceRaw] = await Promise.all([loadCorpusCatalog(paths), readFile(paths.grammarPath, 'utf8')])
  const reference = parseGrammarReference(referenceRaw)
  const registry = buildRuleRegistry(reference.entries)
  const validation = validateRuleRegistry(registry)
  if (!validation.valid) throw new Error(`Royal Grammar registry is invalid:\n${validation.errors.join('\n')}`)
  const database = openWritableIndex(options.index)
  let spacy
  if (!options.surfaceOnly) spacy = await SpacyClient.create()
  setMetadata(database, 'schemaVersion', GRAMMAR_SCHEMA_VERSION)
  setMetadata(database, 'analyzerVersion', ANALYZER_VERSION)
  setMetadata(database, 'registryVersion', RULE_REGISTRY_VERSION)
  setMetadata(database, 'registryCount', registry.length)
  setMetadata(database, 'cleanerVersion', 'wikidot-reader-cleaner-1')
  setMetadata(database, 'parser', spacy ? 'spacy' : 'surface')
  setMetadata(database, 'spacyVersion', spacy?.info.spacy || 'unavailable')
  setMetadata(database, 'modelVersion', spacy?.info.model || 'unavailable')
  setMetadata(database, 'corpusPageCount', catalog.pages.length)
  setMetadata(database, 'buildComplete', 'false')
  const selected = catalog.pages.filter((page) => !options.slug || page.slug === options.slug).slice(0, options.limit)
  if (options.slug && !selected.length) throw new Error(`Unknown corpus slug: ${options.slug}`)
  let processed = 0
  let skipped = 0
  let fallback = 0
  const snapshot = createHash('sha256')
  try {
    for (const page of selected) {
      const sourcePath = path.join(paths.enPages, page.slug, 'source.wikidot.txt')
      let raw = ''
      try { raw = await readFile(sourcePath, 'utf8') } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
      const sourceHash = sha256(raw)
      snapshot.update(`${page.slug}\0${sourceHash}\n`)
      const existing = database.prepare('SELECT source_hash, status FROM page WHERE slug = ?').get(page.slug)
      if (!options.force && existing?.source_hash === sourceHash && ['indexed', 'heuristic', 'surface', 'no_readable_text'].includes(existing.status)) { skipped += 1; continue }
      const blocks = raw ? parseWikidotBlocks(raw, 'en') : []
      if (!blocks.length) {
        writePage(database, page, sourceHash, [], [], 'no_readable_text', { reason: raw ? 'cleaner-returned-no-blocks' : 'source-file-missing' })
        processed += 1
        continue
      }
      const requests = blocks.flatMap((block, blockIndex) => sentenceSpans(block.text).map((span, sentenceIndex) => ({ id: `${blockIndex}:${sentenceIndex}`, text: block.text.slice(span.start, span.end) })))
      let parsed = new Map()
      let parser = options.surfaceOnly ? 'surface' : 'spacy'
      let diagnostic = ''
      if (spacy && requests.length) {
        try { parsed = new Map((await spacy.parse(requests)).map((result) => [result.id, result.tokens])) } catch (error) { parser = 'heuristic'; diagnostic = error.message; fallback += 1 }
      }
      const documents = blocks.map((block, blockIndex) => {
        const spans = sentenceSpans(block.text)
        const sentences = spans.map((span, sentenceIndex) => {
          const sentence = analyzeSentence(block.text.slice(span.start, span.end), { registry, parsedTokens: parsed.get(`${blockIndex}:${sentenceIndex}`), hasBlockContext: true, hasArticleContext: true, parser, compactRules: true })
          return { ...sentence, start: span.start, end: span.end }
        })
        const state = parser === 'spacy' ? 'indexed' : sentences.some((sentence) => sentence.parser === 'heuristic') ? 'heuristic' : 'surface'
        return { state, sentences }
      })
      const pageStatus = documents.some((document) => document.state === 'indexed') ? 'indexed' : documents.some((document) => document.state === 'heuristic') ? 'heuristic' : 'surface'
      writePage(database, page, sourceHash, blocks, documents, pageStatus, diagnostic ? { parserError: diagnostic } : {})
      processed += 1
      if ((processed + skipped) % 100 === 0) console.log(JSON.stringify({ progress: processed + skipped, selected: selected.length, processed, skipped, fallback }))
    }
    const fullBuild = selected.length === catalog.pages.length
    if (fullBuild) {
      const hashes = database.prepare('SELECT slug, source_hash FROM page ORDER BY slug').all()
      const finalSnapshot = createHash('sha256')
      for (const row of hashes) finalSnapshot.update(`${row.slug}\0${row.source_hash}\n`)
      setMetadata(database, 'corpusSnapshot', finalSnapshot.digest('hex'))
      setMetadata(database, 'buildComplete', hashes.length === catalog.pages.length ? 'true' : 'false')
    } else {
      setMetadata(database, 'partialSelection', selected.length)
      setMetadata(database, 'selectionSnapshot', snapshot.digest('hex'))
    }
    setMetadata(database, 'builtAt', new Date().toISOString())
    console.log(JSON.stringify({ complete: true, index: options.index, selected: selected.length, processed, skipped, fallback, parser: spacy ? spacy.info : 'surface' }, null, 2))
  } finally {
    spacy?.close()
    database.close()
  }
}

main().catch((error) => {
  console.error(error.stack || error.message)
  process.exitCode = 1
})
