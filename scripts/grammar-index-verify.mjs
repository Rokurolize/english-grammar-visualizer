import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { ANALYZER_VERSION, GRAMMAR_SCHEMA_VERSION, RULE_REGISTRY_VERSION } from '../src/grammar-model.ts'
import { buildRuleRegistry, validateRuleRegistry } from '../src/rule-registry.ts'
import { decodeAnalysisBlock, readMetadata, sha256, STORAGE_ENCODING, unpackRuleStatuses } from '../server/grammar-index.mjs'
import { loadCorpusCatalog, parseGrammarReference, resolveMaterials } from '../server/materials.mjs'

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

function parseArgs(argv) {
  const options = { index: path.join(projectRoot, '.cache/grammar/index.sqlite'), allowPartial: false, auditCorpus: false }
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--index') options.index = path.resolve(argv[++index])
    else if (argv[index] === '--allow-partial') options.allowPartial = true
    else if (argv[index] === '--audit-corpus') options.auditCorpus = true
    else throw new Error(`Unknown argument: ${argv[index]}`)
  }
  return options
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const paths = resolveMaterials()
  const [catalog, grammarRaw] = await Promise.all([loadCorpusCatalog(paths), readFile(paths.grammarPath, 'utf8')])
  const registry = buildRuleRegistry(parseGrammarReference(grammarRaw).entries)
  const registryValidation = validateRuleRegistry(registry)
  if (!registryValidation.valid) throw new Error(registryValidation.errors.join('\n'))
  const database = new DatabaseSync(options.index, { readOnly: true })
  try {
    const metadata = readMetadata(database)
    const errors = []
    if (Number(metadata.schemaVersion) !== GRAMMAR_SCHEMA_VERSION) errors.push(`schema version ${metadata.schemaVersion} is incompatible with ${GRAMMAR_SCHEMA_VERSION}`)
    if (metadata.analyzerVersion !== ANALYZER_VERSION) errors.push(`analyzer version ${metadata.analyzerVersion} is incompatible with ${ANALYZER_VERSION}`)
    if (metadata.registryVersion !== RULE_REGISTRY_VERSION) errors.push(`registry version ${metadata.registryVersion} is incompatible with ${RULE_REGISTRY_VERSION}`)
    if (metadata.storageEncoding !== STORAGE_ENCODING) errors.push(`storage encoding ${metadata.storageEncoding} is incompatible with ${STORAGE_ENCODING}`)
    if (Number(metadata.registryCount) !== 395) errors.push(`registry count is ${metadata.registryCount}, expected 395`)
    const integrity = database.prepare('PRAGMA integrity_check').all()
    if (integrity.some((row) => row.integrity_check !== 'ok')) errors.push(`SQLite integrity check failed: ${JSON.stringify(integrity)}`)
    const foreignKeys = database.prepare('PRAGMA foreign_key_check').all()
    if (foreignKeys.length) errors.push(`${foreignKeys.length} foreign key violations found`)
    const totals = database.prepare('SELECT count(*) AS pages, coalesce(sum(block_count), 0) AS blocks, coalesce(sum(analysis_count), 0) AS analyses FROM page').get()
    const coverageRows = database.prepare('SELECT status, count(*) AS count FROM page GROUP BY status ORDER BY status').all()
    const allowed = new Set(['indexed', 'heuristic', 'surface', 'no_readable_text'])
    for (const row of coverageRows) if (!allowed.has(row.status)) errors.push(`unsupported page state ${row.status}`)
    let decodedSentences = 0
    let invalidRuleSets = 0
    let leakedText = 0
    let invalidBlocks = 0
    for (const row of database.prepare('SELECT sentence_count, encoding, analysis_blob FROM analysis').iterate()) {
      if (row.encoding !== STORAGE_ENCODING) { invalidBlocks += 1; continue }
      const packed = decodeAnalysisBlock(row.analysis_blob)
      if (packed.length !== Number(row.sentence_count)) invalidBlocks += 1
      decodedSentences += packed.length
      for (const sentence of packed) {
        if (unpackRuleStatuses(sentence.u || '', 395).length !== 395 || Buffer.from(sentence.u || '', 'base64').length !== Math.ceil(395 / 4)) invalidRuleSets += 1
        const serialized = JSON.stringify(sentence)
        if (serialized.includes('"whitespaceAfter"') || serialized.includes('"text":')) leakedText += 1
      }
    }
    if (invalidBlocks) errors.push(`${invalidBlocks} analysis blocks use an invalid encoding or sentence count`)
    if (decodedSentences !== Number(totals.analyses)) errors.push(`decoded sentence total ${decodedSentences} does not match page total ${totals.analyses}`)
    if (invalidRuleSets) errors.push(`${invalidRuleSets} sentence analyses do not contain 395 rule evaluations`)
    if (leakedText) errors.push(`${leakedText} analyses contain reconstructable source text fields`)
    const indexedSlugs = new Set(database.prepare('SELECT slug FROM page').all().map((row) => row.slug))
    const missingPages = catalog.pages.filter((page) => !indexedSlugs.has(page.slug))
    if (!options.allowPartial && (metadata.buildComplete !== 'true' || missingPages.length || Number(totals.pages) !== catalog.pages.length)) errors.push(`full coverage failed: ${missingPages.length} of ${catalog.pages.length} catalog pages are missing`)
    let changed = []
    if (options.auditCorpus) {
      const storedHashes = new Map(database.prepare('SELECT slug, source_hash FROM page').all().map((row) => [row.slug, row.source_hash]))
      for (const page of catalog.pages) {
        if (!storedHashes.has(page.slug)) continue
        let raw = ''
        try { raw = await readFile(path.join(paths.enPages, page.slug, 'source.wikidot.txt'), 'utf8') } catch (error) { if (error.code !== 'ENOENT') throw error }
        if (sha256(raw) !== storedHashes.get(page.slug)) changed.push(page.slug)
      }
      if (changed.length) errors.push(`${changed.length} corpus pages are stale: ${changed.slice(0, 12).join(', ')}`)
    }
    if (errors.length) throw new Error(`Grammar index verification failed:\n${errors.join('\n')}`)
    console.log(JSON.stringify({ valid: true, index: options.index, schemaVersion: Number(metadata.schemaVersion), corpusSnapshot: metadata.corpusSnapshot || metadata.selectionSnapshot || '', buildComplete: metadata.buildComplete === 'true', totals: { pages: Number(totals.pages), blocks: Number(totals.blocks), analyses: Number(totals.analyses) }, coverage: Object.fromEntries(coverageRows.map((row) => [row.status, Number(row.count)])), registryEntries: registry.length, stalePages: changed.length }, null, 2))
  } finally {
    database.close()
  }
}

main().catch((error) => {
  console.error(error.stack || error.message)
  process.exitCode = 1
})
