import { access, readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'

const MISSING_JA = '日本語訳はコーパスに収録されていません。'
const MISSING_EN = '対応する英語原文を特定できません。'

const CHAPTER_TITLES_EN = ['Sentences', 'Nouns', 'Articles', 'Pronouns', 'Interrogatives', 'Adjectives', 'Adverbs', 'Comparison', 'Verbs', 'Tense and aspect', 'Modal verbs', 'Infinitives', 'Participles', 'Gerunds', 'Mood and conditionals', 'Voice', 'Conjunctions', 'Relatives', 'Prepositions', 'Agreement', 'Sequence of tense and reported speech', 'Negation', 'Inversion, omission and emphasis', 'Sentence transformation']

const GRAMMAR_TERM_EN = [
  ['主部と述部', 'subject and predicate'], ['述語動詞', 'predicate verbs'], ['主語', 'subjects'], ['目的語', 'objects'], ['補語', 'complements'], ['文の要素', 'sentence elements'], ['文型', 'sentence patterns'], ['品詞', 'parts of speech'], ['句と節', 'phrases and clauses'], ['名詞句', 'noun phrases'], ['形容詞句', 'adjective phrases'], ['副詞句', 'adverbial phrases'], ['名詞節', 'noun clauses'], ['形容詞節', 'adjective clauses'], ['副詞節', 'adverbial clauses'], ['疑問文', 'questions'], ['命令文', 'imperatives'], ['感嘆文', 'exclamatives'], ['単文', 'simple sentences'], ['重文', 'compound sentences'], ['複文', 'complex sentences'], ['可算名詞', 'countable nouns'], ['不可算名詞', 'uncountable nouns'], ['集合名詞', 'collective nouns'], ['固有名詞', 'proper nouns'], ['物質名詞', 'material nouns'], ['抽象名詞', 'abstract nouns'], ['単数', 'singular'], ['複数', 'plural'], ['所有格', 'possessive case'], ['目的格', 'objective case'], ['同格', 'apposition'], ['冠詞', 'articles'], ['代名詞', 'pronouns'], ['再帰代名詞', 'reflexive pronouns'], ['疑問詞', 'interrogatives'], ['間接疑問', 'indirect questions'], ['形容詞', 'adjectives'], ['副詞', 'adverbs'], ['比較', 'comparison'], ['動詞', 'verbs'], ['句動詞', 'phrasal verbs'], ['完了形', 'perfect aspect'], ['進行形', 'progressive aspect'], ['時制', 'tense'], ['助動詞', 'modal verbs'], ['不定詞', 'infinitives'], ['分詞構文', 'participial clauses'], ['分詞', 'participles'], ['動名詞', 'gerunds'], ['条件文', 'conditionals'], ['仮定法', 'subjunctive mood'], ['法', 'mood'], ['能動態', 'active voice'], ['受動態', 'passive voice'], ['接続詞', 'conjunctions'], ['関係代名詞', 'relative pronouns'], ['関係副詞', 'relative adverbs'], ['関係詞', 'relatives'], ['前置詞', 'prepositions'], ['一致', 'agreement'], ['話法', 'reported speech'], ['否定', 'negation'], ['倒置', 'inversion'], ['省略', 'omission'], ['強調', 'emphasis'], ['挿入', 'parenthesis'], ['文の転換', 'sentence transformation'], ['文', 'sentences'], ['名詞', 'nouns'],
]

function bilingualGrammarMetadata(id, title, chapterId) {
  const core = title.replace(/^§\d+\s*/, '')
  const parenthetical = core.match(/[（(]([A-Za-z][A-Za-z\s/&,+-]{2,})[）)]?/)?.[1]?.trim()
  const matchedTerm = GRAMMAR_TERM_EN.find(([ja]) => core.includes(ja))?.[1]
  const topic = parenthetical || matchedTerm || `${CHAPTER_TITLES_EN[Number(chapterId) - 1] || 'Grammar'} reference topic`
  const titleEn = `${id} ${topic.charAt(0).toUpperCase()}${topic.slice(1)}`
  const summaryEn = `This reference entry explains ${topic.toLocaleLowerCase()}. Use it to identify the English structure and compare how its meaning and scope should be represented in Japanese.`
  return { titleEn, summaryEn }
}

export function resolveMaterials(root = process.env.SCP_TRANSLATION_ROOT) {
  const materialRoot = path.resolve(root || path.join(process.cwd(), '..', 'scp-wiki-translation'))
  return {
    root: materialRoot,
    queryScript: process.env.CORPUS_QUERY_PATH || path.join(materialRoot, 'scripts', 'corpus_query.py'),
    grammarPath: process.env.ROYAL_GRAMMAR_PATH || path.join(materialRoot, 'resources', 'royal_grammar_cleaned.txt'),
    enIndex: path.join(materialRoot, 'corpus', 'en', 'index.json'),
    jpIndex: path.join(materialRoot, 'corpus', 'jp', 'index.json'),
    enPages: path.join(materialRoot, 'corpus', 'en', 'pages'),
    jpPages: path.join(materialRoot, 'corpus', 'jp', 'pages'),
  }
}

export async function materialStatus(paths) {
  const checks = await Promise.all(Object.entries({ queryScript: paths.queryScript, grammar: paths.grammarPath, englishCorpus: paths.enIndex, japaneseCorpus: paths.jpIndex }).map(async ([key, value]) => {
    try {
      await access(value)
      return [key, true]
    } catch {
      return [key, false]
    }
  }))
  return Object.fromEntries(checks)
}

async function readDirectoriesOptional(directory) {
  try {
    return await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

export async function loadCorpusCatalog(paths) {
  const [enRaw, enDirectories, jpDirectories] = await Promise.all([readFile(paths.enIndex, 'utf8'), readdir(paths.enPages, { withFileTypes: true }), readDirectoriesOptional(paths.jpPages)])
  const enIndex = JSON.parse(enRaw)
  const metadataBySlug = new Map()
  for (const entity of Object.values(enIndex.entities || {})) {
    if (!entity || typeof entity.current_fullname !== 'string') continue
    metadataBySlug.set(entity.current_fullname, entity)
    for (const alias of entity.aliases?.fullnames || []) if (!metadataBySlug.has(alias)) metadataBySlug.set(alias, entity)
  }
  const jpSlugs = new Set(jpDirectories.filter((entry) => entry.isDirectory()).map((entry) => entry.name))
  const pages = enDirectories.filter((entry) => entry.isDirectory()).map((entry) => {
    const entity = metadataBySlug.get(entry.name)
    return {
      slug: entry.name,
      title: entity?.current_fullname === entry.name ? entity.current_title || entry.name : entry.name,
      tags: Array.isArray(entity?.latest_tags) ? entity.latest_tags : [],
      updatedAt: entity?.latest_updated_at || '',
      hasJapanese: jpSlugs.has(entry.name),
    }
  }).sort((a, b) => a.slug.localeCompare(b.slug))
  return {
    pages,
    bySlug: new Map(pages.map((page) => [page.slug, page])),
    counts: { english: pages.length, japanese: jpSlugs.size, paired: pages.filter((page) => page.hasJapanese).length },
  }
}

export function searchCatalog(catalog, query, limit = 30, translatedOnly = false) {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const scored = []
  for (const page of catalog.pages) {
    if (translatedOnly && !page.hasJapanese) continue
    const slug = page.slug.toLocaleLowerCase()
    const title = page.title.toLocaleLowerCase()
    const tags = page.tags.join(' ').toLocaleLowerCase()
    if (terms.length && !terms.every((term) => slug.includes(term) || title.includes(term) || tags.includes(term))) continue
    let score = page.hasJapanese ? 1 : 0
    for (const term of terms) {
      if (slug === term) score += 20
      else if (slug.startsWith(term)) score += 8
      else if (slug.includes(term)) score += 4
      if (title === term) score += 16
      else if (title.startsWith(term)) score += 7
      else if (title.includes(term)) score += 3
      if (page.tags.some((tag) => tag.toLocaleLowerCase() === term)) score += 2
    }
    scored.push({ ...page, score })
  }
  return scored.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug)).slice(0, Math.max(1, Math.min(limit, 100)))
}

export function parseGrammarReference(raw) {
  const chapters = []
  const entries = []
  let chapter = null
  let section = ''
  let current = null

  const flush = () => {
    if (!current) return
    current.summary = current.body.join(' ').replace(/\s+/g, ' ').trim().slice(0, 700)
    delete current.body
    Object.assign(current, bilingualGrammarMetadata(current.id, current.title, current.chapterId))
    entries.push(current)
    current = null
  }

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.startsWith('CHAPTER|')) {
      flush()
      chapter = line.slice(8).trim()
      chapters.push({ id: String(chapters.length + 1), title: chapter, titleEn: CHAPTER_TITLES_EN[chapters.length] || 'Grammar' })
      section = ''
    } else if (line.startsWith('SECTION|')) {
      flush()
      section = line.slice(8).trim()
    } else if (line.startsWith('ENTRY|')) {
      flush()
      const title = line.slice(6).trim()
      const id = title.match(/^§\d+/)?.[0] || `§${entries.length + 1}`
      current = { id, title, chapter: chapter || '', chapterId: String(chapters.length), section, body: [] }
    } else if (current && line && !/^(IMAGE_OCR|QA|NOTATION|META)\|/.test(line)) {
      current.body.push(line.replace(/^[^|]+\|/, ''))
    }
  }
  flush()
  return { chapters, entries }
}

export function searchGrammar(reference, query = '', chapterId = '', limit = 50, offset = 0) {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const filtered = reference.entries.filter((entry) => {
    if (chapterId && entry.chapterId !== chapterId) return false
    const haystack = `${entry.id} ${entry.title} ${entry.titleEn} ${entry.chapter} ${entry.section} ${entry.summary} ${entry.summaryEn}`.toLocaleLowerCase()
    return terms.every((term) => haystack.includes(term))
  })
  const start = Math.max(0, offset)
  return { total: filtered.length, entries: filtered.slice(start, start + Math.max(1, Math.min(limit, 100))) }
}

function inlineWikidot(text) {
  return text
    .replace(/\[\[(?:span|div|size|color|collapsible[^\]]*)[^\]]*\]\]/gi, '')
    .replace(/\[\[\/(?:span|div|size|color|collapsible)\]\]/gi, '')
    .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, '$2')
    .replace(/\[\[\[([^\]]+)\]\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1')
    .replace(/\[https?:\/\/[^\]]+\]/g, '')
    .replace(/\[\[(?:\*?user|image|footnote)[^\]]*\]\]/gi, '')
    .replace(/\[\[\/footnote\]\]/gi, '')
    .replace(/\{\{([^}]+)\}\}/g, '$1')
    .replace(/\*\*|\/\/|__|##|@@|\^\^/g, '')
    .replace(/(?:^|\s)--(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseWikidotBlocks(raw, language = 'en') {
  const blocks = []
  let buffer = []
  let startLine = 1
  let skipDepth = 0
  let skipInclude = false
  let skipCredit = false

  const flush = (endLine) => {
    if (!buffer.length) return
    const rawText = buffer.join(' ')
    const text = inlineWikidot(rawText)
    const syntaxCount = (text.match(/[\[\]{}|=]/g) || []).length
    if (text.length >= 2 && syntaxCount / text.length < 0.18 && /[A-Za-z\u3040-\u30ff\u3400-\u9fff]/.test(text)) {
      const heading = /^\+{1,6}\s/.test(rawText) || /^\*\*[^*]{2,80}:?\*\*/.test(rawText.trim())
      blocks.push({ id: `${language}-${blocks.length + 1}`, text: text.replace(/^\+{1,6}\s*/, ''), type: heading ? 'heading' : 'paragraph', lineStart: startLine, lineEnd: endLine })
    }
    buffer = []
  }

  const lines = raw.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index]
    const line = rawLine.trim()
    if (language === 'ja' && /^\[\[include\s+credit:start/i.test(line)) {
      flush(index)
      skipCredit = true
      continue
    }
    if (skipCredit) {
      if (/^\[\[include\s+credit:end/i.test(line)) skipCredit = false
      continue
    }
    if (language === 'ja' && index > lines.length * 0.45 && /製作者に関する情報|ライセンス情報/.test(line)) {
      flush(index)
      skipCredit = true
      continue
    }
    if (skipInclude) {
      if (/\]\]\s*$/.test(line)) skipInclude = false
      continue
    }
    if (/^\[\[include\b/i.test(line)) {
      flush(index)
      if (!/\]\]\s*$/.test(line)) skipInclude = true
      continue
    }
    if (/^\[\[(module css|code|html)/i.test(line)) {
      flush(index)
      skipDepth += 1
      continue
    }
    if (skipDepth) {
      if (/^\[\[\/(module|code|html)\]\]/i.test(line)) skipDepth -= 1
      continue
    }
    if (!line) {
      flush(index)
      continue
    }
    if (/^\[\[(?:include|module|iftags|\/iftags|>\]?|<\]?|=\]?|\/=|footnoteblock|table|row|cell|\/table|\/row|\/cell|div|\/div|collapsible|\/collapsible)[^\]]*\]\]?$/i.test(line) || /^\|\w+=/.test(line) || /^<<\s*\[\[\[/.test(line) || /^@import\b/.test(line)) {
      flush(index)
      continue
    }
    if (/^[.#][\w-]+\s*\{|^(body|html|:root)\s*\{|^[\w-]+:\s*[^;]+;?$/.test(line)) continue
    if (!buffer.length) startLine = index + 1
    buffer.push(line)
  }
  flush(lines.length)
  return blocks.slice(0, 500)
}

function semanticLabel(text, language) {
  const normalized = text.toLocaleLowerCase()
  const labels = language === 'ja' ? [
    ['item', /アイテム番号|項目番号/], ['class', /オブジェクトクラス/], ['procedures', /特別収容プロトコル|特別収容手順/], ['description', /説明/], ['addendum', /補遺|追記/], ['incident', /インシデント|事件/], ['interview', /インタビュー|面談/],
  ] : [
    ['item', /item\s*(?:#|number)/], ['class', /object class/], ['procedures', /special containment procedures/], ['description', /description/], ['addendum', /addendum|appendix/], ['incident', /incident/], ['interview', /interview/],
  ]
  return labels.find(([, pattern]) => pattern.test(normalized))?.[0] || ''
}

function anchors(text) {
  return new Set((text.match(/(?:SCP|Site|Area|MTF)-?[A-Z0-9-]+|\d+(?:[.,]\d+)?/gi) || []).map((value) => value.toLocaleLowerCase().replace(/,/g, '')))
}

function alignmentScore(en, ja) {
  let score = en.type === ja.type ? 1.2 : -0.4
  const enLabel = semanticLabel(en.text, 'en')
  const jaLabel = semanticLabel(ja.text, 'ja')
  if (enLabel && enLabel === jaLabel) score += 7
  else if (enLabel || jaLabel) score -= 2
  const enAnchors = anchors(en.text)
  const jaAnchors = anchors(ja.text)
  for (const anchor of enAnchors) if (jaAnchors.has(anchor)) score += 2.5
  const expectedJaLength = Math.max(1, en.text.length * 0.72)
  const ratio = ja.text.length / expectedJaLength
  score += Math.max(-1.5, 1.2 - Math.abs(Math.log(Math.max(0.05, ratio))))
  return score
}

export function alignBlocks(enBlocks, jaBlocks) {
  if (!jaBlocks.length) return enBlocks.map((en, index) => ({ id: `pair-${index + 1}`, en, ja: { id: `ja-missing-${index}`, text: MISSING_JA, type: en.type, lineStart: 0, lineEnd: 0 }, status: 'missing-ja', confidence: 0 }))
  const rows = enBlocks.length + 1
  const cols = jaBlocks.length + 1
  const dp = Array.from({ length: rows }, () => new Float64Array(cols))
  const move = Array.from({ length: rows }, () => new Uint8Array(cols))
  const gap = -1.15
  for (let i = 1; i < rows; i += 1) { dp[i][0] = i * gap; move[i][0] = 2 }
  for (let j = 1; j < cols; j += 1) { dp[0][j] = j * gap; move[0][j] = 3 }
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const matched = dp[i - 1][j - 1] + alignmentScore(enBlocks[i - 1], jaBlocks[j - 1])
      const skipEn = dp[i - 1][j] + gap
      const skipJa = dp[i][j - 1] + gap
      if (matched >= skipEn && matched >= skipJa) { dp[i][j] = matched; move[i][j] = 1 }
      else if (skipEn >= skipJa) { dp[i][j] = skipEn; move[i][j] = 2 }
      else { dp[i][j] = skipJa; move[i][j] = 3 }
    }
  }
  const reversed = []
  let i = enBlocks.length
  let j = jaBlocks.length
  while (i || j) {
    const direction = move[i][j]
    if (direction === 1) {
      const score = alignmentScore(enBlocks[i - 1], jaBlocks[j - 1])
      reversed.push({ en: enBlocks[i - 1], ja: jaBlocks[j - 1], status: score >= 4 ? 'aligned' : 'review', confidence: Math.max(0.2, Math.min(0.98, (score + 2) / 8)) })
      i -= 1
      j -= 1
    } else if (direction === 2) {
      const en = enBlocks[i - 1]
      reversed.push({ en, ja: { id: `ja-missing-${i}`, text: MISSING_JA, type: en.type, lineStart: 0, lineEnd: 0 }, status: 'missing-ja', confidence: 0 })
      i -= 1
    } else {
      const ja = jaBlocks[j - 1]
      reversed.push({ en: { id: `en-missing-${j}`, text: MISSING_EN, type: ja.type, lineStart: 0, lineEnd: 0 }, ja, status: 'unmatched-ja', confidence: 0 })
      j -= 1
    }
  }
  return reversed.reverse().map((pair, index) => ({ id: `pair-${index + 1}`, ...pair }))
}

function safeSlug(slug) {
  return typeof slug === 'string' && slug.length <= 180 && !slug.includes('..') && !/[\\/\0]/.test(slug) && /^[\p{L}\p{N}_.:+-]+$/u.test(slug)
}

async function readOptional(filePath) {
  try {
    return await readFile(filePath, { encoding: 'utf8', flag: 'r' })
  } catch (error) {
    if (error?.code === 'ENOENT') return ''
    throw error
  }
}

export async function loadArticle(paths, catalog, slug) {
  if (!safeSlug(slug)) throw Object.assign(new Error('Invalid article slug'), { statusCode: 400 })
  const meta = catalog.bySlug.get(slug)
  if (!meta) throw Object.assign(new Error('Article not found in the English corpus'), { statusCode: 404 })
  const [enRaw, jaRaw] = await Promise.all([readOptional(path.join(paths.enPages, slug, 'source.wikidot.txt')), readOptional(path.join(paths.jpPages, slug, 'source.wikidot.txt'))])
  if (!enRaw) throw Object.assign(new Error('English source file is unavailable'), { statusCode: 404 })
  const enBlocks = parseWikidotBlocks(enRaw, 'en')
  const jaBlocks = jaRaw ? parseWikidotBlocks(jaRaw, 'ja') : []
  const pairs = alignBlocks(enBlocks, jaBlocks)
  const aligned = pairs.filter((pair) => pair.status === 'aligned').length
  return { ...meta, sourceHash: createHash('sha256').update(enRaw).digest('hex'), hasJapanese: Boolean(jaRaw), blocks: { english: enBlocks.length, japanese: jaBlocks.length }, alignment: { aligned, total: pairs.length, method: 'structure-and-anchor-dp', reviewRequired: true }, pairs }
}

export function parseTextSearchTsv(stdout, catalog) {
  const lines = stdout.trim().split(/\r?\n/).filter(Boolean)
  if (lines.length < 2) return []
  const headers = lines[0].split('\t')
  return lines.slice(1).map((line) => {
    const values = line.split('\t')
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index] || '']))
    const meta = catalog.bySlug.get(row.slug)
    return { slug: row.slug, title: meta?.title || row.slug, tags: meta?.tags || [], hasJapanese: meta?.hasJapanese || false, lineNo: Number(row.line_no || 0), context: inlineWikidot(row.context || ''), score: 1 }
  })
}
