import { createHash } from 'node:crypto'
import { access } from 'node:fs/promises'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync, gzipSync } from 'node:zlib'
import { analyzeSentence } from '../src/analyzer.ts'
import { ANALYZER_VERSION, GRAMMAR_SCHEMA_VERSION, RULE_REGISTRY_VERSION } from '../src/grammar-model.ts'
import { evaluateRegistry } from '../src/rule-registry.ts'

export const DEFAULT_INDEX_PATH = path.resolve(process.env.GRAMMAR_INDEX_PATH || '.cache/grammar/index.sqlite')
export const STORAGE_ENCODING = 'parser-spans-gzip-block-v1'
const statusCodes = { matched: 'm', possible: 'p', absent: 'a', insufficient_context: 'i' }
const codeStatuses = { m: 'matched', p: 'possible', a: 'absent', i: 'insufficient_context' }
const statusBits = { a: 0, m: 1, p: 2, i: 3 }
const bitStatuses = ['a', 'm', 'p', 'i']
const parserKinds = ['surface', 'heuristic', 'spacy']

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function packRuleStatuses(statuses) {
  const bytes = Buffer.alloc(Math.ceil(statuses.length / 4))
  for (let index = 0; index < statuses.length; index += 1) bytes[index >> 2] |= (statusBits[statuses[index]] ?? 0) << ((index & 3) * 2)
  return bytes.toString('base64')
}

export function unpackRuleStatuses(value, count) {
  const bytes = Buffer.from(value, 'base64')
  let result = ''
  for (let index = 0; index < count; index += 1) result += bitStatuses[(bytes[index >> 2] >> ((index & 3) * 2)) & 3]
  return result
}

export function openWritableIndex(filePath = DEFAULT_INDEX_PATH) {
  const database = new DatabaseSync(filePath)
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS page (slug TEXT PRIMARY KEY, source_hash TEXT NOT NULL, status TEXT NOT NULL, block_count INTEGER NOT NULL, analysis_count INTEGER NOT NULL, diagnostics TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS block (slug TEXT NOT NULL, block_id TEXT NOT NULL, ordinal INTEGER NOT NULL, text_hash TEXT NOT NULL, line_start INTEGER NOT NULL, line_end INTEGER NOT NULL, sentence_count INTEGER NOT NULL, state TEXT NOT NULL, PRIMARY KEY (slug, block_id), FOREIGN KEY (slug) REFERENCES page(slug) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS analysis (slug TEXT NOT NULL, block_id TEXT NOT NULL, sentence_count INTEGER NOT NULL, encoding TEXT NOT NULL, analysis_blob BLOB NOT NULL, PRIMARY KEY (slug, block_id), FOREIGN KEY (slug, block_id) REFERENCES block(slug, block_id) ON DELETE CASCADE);
  `)
  const columns = new Set(database.prepare('PRAGMA table_info(analysis)').all().map((row) => row.name))
  if (!columns.has('analysis_blob')) { database.close(); throw new Error('The existing grammar index uses an incompatible storage layout; move it aside before rebuilding') }
  const set = database.prepare('INSERT INTO metadata(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
  set.run('schemaVersion', String(GRAMMAR_SCHEMA_VERSION))
  set.run('analyzerVersion', ANALYZER_VERSION)
  set.run('registryVersion', RULE_REGISTRY_VERSION)
  set.run('storageEncoding', STORAGE_ENCODING)
  return database
}

export function readMetadata(database) {
  return Object.fromEntries(database.prepare('SELECT key, value FROM metadata').all().map((row) => [row.key, row.value]))
}

export async function inspectGrammarIndex(filePath = DEFAULT_INDEX_PATH) {
  try {
    await access(filePath)
    const database = new DatabaseSync(filePath, { readOnly: true })
    try {
      const metadata = readMetadata(database)
      const coverage = database.prepare('SELECT status, count(*) AS count FROM page GROUP BY status ORDER BY status').all()
      const totals = database.prepare('SELECT count(*) AS pages, coalesce(sum(block_count), 0) AS blocks, coalesce(sum(analysis_count), 0) AS analyses FROM page').get()
      const compatible = Number(metadata.schemaVersion) === GRAMMAR_SCHEMA_VERSION && metadata.analyzerVersion === ANALYZER_VERSION && metadata.registryVersion === RULE_REGISTRY_VERSION && metadata.storageEncoding === STORAGE_ENCODING
      return { available: true, compatible, path: filePath, metadata, coverage: Object.fromEntries(coverage.map((row) => [row.status, Number(row.count)])), totals: { pages: Number(totals.pages), blocks: Number(totals.blocks), analyses: Number(totals.analyses) }, reasonEn: compatible ? 'The local index is compatible.' : 'The local index uses incompatible schema, analyzer, or storage versions.', reasonJa: compatible ? 'ローカルインデックスには互換性があります。' : 'ローカルインデックスのスキーマ、解析器、または格納形式に互換性がありません。' }
    } finally {
      database.close()
    }
  } catch (error) {
    if (error?.code === 'ENOENT') return { available: false, compatible: false, path: filePath, metadata: {}, coverage: {}, totals: { pages: 0, blocks: 0, analyses: 0 }, reasonEn: 'No local grammar index is installed; live fallback analysis is available.', reasonJa: 'ローカル文法インデックスがないため、フォールバック解析を利用できます。' }
    return { available: false, compatible: false, path: filePath, metadata: {}, coverage: {}, totals: { pages: 0, blocks: 0, analyses: 0 }, reasonEn: `The grammar index could not be opened: ${error.message}`, reasonJa: `文法インデックスを開けませんでした: ${error.message}` }
  }
}

export function encodeSentenceAnalysis(sentence) {
  const strings = []
  const stringIndexes = new Map()
  const str = (value) => {
    if (!value) return -1
    if (!stringIndexes.has(value)) { stringIndexes.set(value, strings.length); strings.push(value) }
    return stringIndexes.get(value)
  }
  const tokenIndexes = new Map(sentence.tokens.map((token, index) => [token.id, index]))
  const statuses = sentence.packedRuleStatuses || sentence.ruleEvaluations.map((evaluation) => statusCodes[evaluation.status]).join('')
  return {
    v: 2,
    q: strings,
    s: [sentence.start, sentence.end, parserKinds.indexOf(sentence.parser)],
    t: sentence.parser === 'spacy' ? sentence.tokens.map((token) => [token.start, token.end, str(token.pos), str(token.tag), str(token.dependency), token.headTokenId ? tokenIndexes.get(token.headTokenId) ?? -1 : -1]) : [],
    u: packRuleStatuses(statuses),
  }
}

export function encodeAnalysisBlock(sentences) {
  return gzipSync(Buffer.from(JSON.stringify(sentences.map(encodeSentenceAnalysis))), { level: 6 })
}

export function decodeAnalysisBlock(blob) {
  return JSON.parse(gunzipSync(blob).toString('utf8'))
}

function restoreSentence(encoded, blockText, registry, context) {
  const str = (index) => index >= 0 ? encoded.q[index] : undefined
  const sentenceText = blockText.slice(encoded.s[0], encoded.s[1])
  const parser = parserKinds[encoded.s[2]]
  const parsedTokens = parser === 'spacy' ? encoded.t.map((token, index) => ({ text: sentenceText.slice(token[0], token[1]), idx: token[0], pos: str(token[2]), tag: str(token[3]), dep: str(token[4]), head: token[5] >= 0 ? token[5] : index })) : undefined
  const analyzed = analyzeSentence(sentenceText, { parsedTokens, parser, registry: [] })
  const base = { ...analyzed, start: encoded.s[0], end: encoded.s[1], ruleEvaluations: [] }
  const statuses = unpackRuleStatuses(encoded.u, registry.length)
  const evaluated = evaluateRegistry(base, registry, context)
  const ruleEvaluations = evaluated.map((evaluation, index) => ({ ...evaluation, status: codeStatuses[statuses[index]] || evaluation.status }))
  return { ...base, ruleEvaluations }
}

export function loadIndexedBlock(filePath, slug, block, registry, currentPageHash = '') {
  let database
  try {
    database = new DatabaseSync(filePath, { readOnly: true })
    const metadata = readMetadata(database)
    if (Number(metadata.schemaVersion) !== GRAMMAR_SCHEMA_VERSION || metadata.analyzerVersion !== ANALYZER_VERSION || metadata.registryVersion !== RULE_REGISTRY_VERSION || metadata.storageEncoding !== STORAGE_ENCODING) return { state: 'incompatible', reasonEn: 'The installed grammar index is incompatible.', reasonJa: 'インストール済み文法インデックスには互換性がありません。' }
    const page = database.prepare('SELECT source_hash, status FROM page WHERE slug = ?').get(slug)
    if (!page) return { state: 'missing', reasonEn: 'This page is not present in the installed index.', reasonJa: 'このページはインストール済みインデックスに含まれていません。' }
    const storedBlock = database.prepare('SELECT text_hash, state FROM block WHERE slug = ? AND block_id = ?').get(slug, block.id)
    if (!storedBlock) return { state: 'missing', reasonEn: 'This block is not present in the installed index.', reasonJa: 'このブロックはインストール済みインデックスに含まれていません。' }
    if ((currentPageHash && page.source_hash !== currentPageHash) || storedBlock.text_hash !== sha256(block.text)) return { state: 'stale', reasonEn: 'The local corpus text has changed since this block was indexed.', reasonJa: 'このブロックの索引作成後にローカルコーパス本文が変更されています。' }
    const row = database.prepare('SELECT encoding, analysis_blob FROM analysis WHERE slug = ? AND block_id = ?').get(slug, block.id)
    if (!row || row.encoding !== STORAGE_ENCODING) return { state: 'missing', reasonEn: 'This block has no compatible stored analysis.', reasonJa: 'このブロックには互換性のある解析結果がありません。' }
    const sentences = decodeAnalysisBlock(row.analysis_blob).map((encoded) => restoreSentence(encoded, block.text, registry, { hasBlockContext: true, hasArticleContext: true }))
    return { state: storedBlock.state === 'indexed' ? 'indexed' : storedBlock.state, reasonEn: storedBlock.state === 'indexed' ? 'Loaded from the compatible precomputed grammar index.' : 'The index stores a fallback analysis for this block.', reasonJa: storedBlock.state === 'indexed' ? '互換性のある事前計算済み文法インデックスから読み込みました。' : 'インデックスにはこのブロックのフォールバック解析が保存されています。', metadata, sentences }
  } catch (error) {
    return { state: 'missing', reasonEn: `The grammar index is unavailable: ${error.message}`, reasonJa: `文法インデックスを利用できません: ${error.message}` }
  } finally {
    database?.close()
  }
}
