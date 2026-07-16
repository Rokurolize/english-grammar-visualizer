import assert from 'node:assert/strict'
import test from 'node:test'
import { alignBlocks, parseGrammarReference, parseTextSearchTsv, parseWikidotBlocks } from './materials.mjs'

test('parses every structured grammar entry without copying metadata into summaries', () => {
  const reference = parseGrammarReference('CHAPTER|第１章 文\nSECTION|第１節 文の構成\nENTRY|§1 文\n本文です。\nENTRY|§2 主語\n説明です。')
  assert.equal(reference.chapters.length, 1)
  assert.equal(reference.entries.length, 2)
  assert.equal(reference.entries[1].section, '第１節 文の構成')
})

test('turns reader facing Wikidot source into clean blocks', () => {
  const blocks = parseWikidotBlocks('[[module Rate]]\n\n**Item #:** SCP-173\n\n[[div class="x"]]\nThe object cannot move.\n[[/div]]\n\n[[include :scp:license\n|author=x\n]]', 'en')
  assert.deepEqual(blocks.map((block) => block.text), ['Item #: SCP-173', 'The object cannot move.'])
})

test('excludes Japanese credit regions from reader blocks', () => {
  const blocks = parseWikidotBlocks('[[include credit:start]]\n**訳者:** example\n[[include credit:end]]\n\n**説明:** 本文です。\n\n**__製作者に関する情報__**\nライセンス情報です。', 'ja')
  assert.deepEqual(blocks.map((block) => block.text), ['説明: 本文です。'])
})

test('aligns bilingual anchors and preserves untranslated English blocks', () => {
  const en = parseWikidotBlocks('**Item #:** SCP-173\n\n**Description:** The object cannot move.\n\nUnpaired note.', 'en')
  const ja = parseWikidotBlocks('**アイテム番号:** SCP-173\n\n**説明:** オブジェクトは動けません。', 'ja')
  const pairs = alignBlocks(en, ja)
  assert.equal(pairs[0].status, 'aligned')
  assert.ok(pairs.some((pair) => pair.status === 'missing-ja'))
})

test('parses corpus_query TSV rows', () => {
  const catalog = { bySlug: new Map([['scp-173', { title: 'SCP-173', tags: ['scp'], hasJapanese: true }]]) }
  const rows = parseTextSearchTsv('branch\tslug\tline_no\tcontext\nen\tscp-173\t12\t**Object:** test', catalog)
  assert.equal(rows[0].context, 'Object: test')
  assert.equal(rows[0].hasJapanese, true)
})
