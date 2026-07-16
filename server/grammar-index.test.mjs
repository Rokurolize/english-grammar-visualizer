import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { analyzeSentence } from '../src/analyzer.ts'
import { buildRuleRegistry } from '../src/rule-registry.ts'
import { decodeAnalysisBlock, encodeAnalysisBlock, encodeSentenceAnalysis, inspectGrammarIndex, loadIndexedBlock, openWritableIndex, sha256, STORAGE_ENCODING, unpackRuleStatuses } from './grammar-index.mjs'

const registry = buildRuleRegistry(Array.from({ length: 395 }, (_, index) => ({ id: `§${index + 1}`, title: `§${index + 1} 文法項目`, titleEn: `§${index + 1} Grammar entry`, chapterId: String(Math.min(24, Math.floor(index * 24 / 395) + 1)) })))

test('stores normalized spans without corpus prose and reconstructs tokens from local source', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'clause-index-test-'))
  const filePath = path.join(directory, 'index.sqlite')
  const block = { id: 'en-1', text: 'The object must not be moved.', lineStart: 1, lineEnd: 1 }
  try {
    const database = openWritableIndex(filePath)
    const parsedTokens = [
      { text: 'The', idx: 0, pos: 'DET', tag: 'DT', dep: 'det', head: 1 },
      { text: 'object', idx: 4, pos: 'NOUN', tag: 'NN', dep: 'nsubjpass', head: 5 },
      { text: 'must', idx: 11, pos: 'AUX', tag: 'MD', dep: 'aux', head: 5 },
      { text: 'not', idx: 16, pos: 'PART', tag: 'RB', dep: 'neg', head: 5 },
      { text: 'be', idx: 20, pos: 'AUX', tag: 'VB', dep: 'auxpass', head: 5 },
      { text: 'moved', idx: 23, pos: 'VERB', tag: 'VBN', dep: 'ROOT', head: 5 },
      { text: '.', idx: 28, pos: 'PUNCT', tag: '.', dep: 'punct', head: 5 },
    ]
    const analysis = analyzeSentence(block.text, { registry, parsedTokens, hasBlockContext: true, hasArticleContext: true })
    database.prepare('INSERT INTO metadata(key, value) VALUES (?, ?)').run('registryCount', '395')
    database.prepare('INSERT INTO page(slug, source_hash, status, block_count, analysis_count, diagnostics, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('example', 'page-hash', 'indexed', 1, 1, '{}', new Date().toISOString())
    database.prepare('INSERT INTO block(slug, block_id, ordinal, text_hash, line_start, line_end, sentence_count, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('example', block.id, 0, sha256(block.text), 1, 1, 1, 'indexed')
    const encoded = encodeSentenceAnalysis(analysis)
    const blob = encodeAnalysisBlock([analysis])
    database.prepare('INSERT INTO analysis(slug, block_id, sentence_count, encoding, analysis_blob) VALUES (?, ?, ?, ?, ?)').run('example', block.id, 1, STORAGE_ENCODING, blob)
    const stored = JSON.stringify(decodeAnalysisBlock(database.prepare('SELECT analysis_blob FROM analysis').get().analysis_blob))
    assert.equal(stored.includes('"whitespaceAfter"'), false)
    assert.equal(stored.includes('"text":'), false)
    assert.equal(unpackRuleStatuses(encoded.u, 395).length, 395)
    assert.ok(blob.length < Buffer.byteLength(JSON.stringify(analysis)))
    database.close()
    const result = loadIndexedBlock(filePath, 'example', block, registry, 'page-hash')
    assert.equal(result.state, 'indexed')
    assert.equal(result.sentences[0].text, block.text)
    assert.equal(result.sentences[0].tokens.map((token) => token.text + token.whitespaceAfter).join(''), block.text)
    assert.equal(result.sentences[0].ruleEvaluations.length, 395)
    assert.equal(result.sentences[0].parser, 'spacy')
    assert.deepEqual(result.sentences[0].tokens.map((token) => token.dependency), analysis.tokens.map((token) => token.dependency))
    assert.deepEqual(result.sentences[0].clauses.map((clause) => clause.id), analysis.clauses.map((clause) => clause.id))
    assert.deepEqual(result.sentences[0].phrases.map((phrase) => phrase.id), analysis.phrases.map((phrase) => phrase.id))
    assert.deepEqual(result.sentences[0].verbOperators.map((operator) => operator.id), analysis.verbOperators.map((operator) => operator.id))
    const inspection = await inspectGrammarIndex(filePath)
    assert.equal(inspection.compatible, true)
    assert.equal(inspection.totals.pages, 1)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('reports changed source as stale rather than serving mismatched spans', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'clause-index-stale-'))
  const filePath = path.join(directory, 'index.sqlite')
  try {
    const database = openWritableIndex(filePath)
    database.prepare('INSERT INTO page(slug, source_hash, status, block_count, analysis_count, diagnostics, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('example', 'old-page', 'surface', 1, 0, '{}', new Date().toISOString())
    database.prepare('INSERT INTO block(slug, block_id, ordinal, text_hash, line_start, line_end, sentence_count, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('example', 'en-1', 0, sha256('Old text.'), 1, 1, 0, 'surface')
    database.close()
    const result = loadIndexedBlock(filePath, 'example', { id: 'en-1', text: 'Changed text.' }, registry, 'new-page')
    assert.equal(result.state, 'stale')
    assert.match(result.reasonEn, /changed/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
