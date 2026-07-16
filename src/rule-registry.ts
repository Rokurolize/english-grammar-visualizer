import type { DetectorScope, RuleEvaluation, RuleRegistryEntry, SentenceAnalysis } from './grammar-model.ts'

export type ReferenceEntryInput = { id: string; title: string; titleEn: string; chapterId: string; summary?: string; summaryEn?: string }

type ChapterDetector = {
  family: string
  scope: DetectorScope
  possible: string[]
  strong: string[]
  lens: RuleRegistryEntry['visualization']['lens']
  target: RuleRegistryEntry['visualization']['target']
  color: string
  positive: string
  negative: string
  uncertainty: string
  contextDependent?: boolean
}

const chapterDetectors: ChapterDetector[] = [
  { family: 'clause', scope: 'sentence', possible: ['\\b(?:that|whether|because|although|while|when|and|but|or)\\b', '[.!?]$'], strong: ['\\b(?:subject|predicate|clause|sentence|object|complement)\\b'], lens: 'structure', target: 'clause', color: '#9d8cff', positive: 'The operator opened the door.', negative: 'Silence.', uncertainty: '[REDACTED]', contextDependent: true },
  { family: 'noun', scope: 'sentence', possible: ["\\b[A-Za-z]+(?:s|es|'s)\\b"], strong: ['\\b(?:noun|plural|singular|possession|apposition)\\b'], lens: 'reference', target: 'phrase', color: '#62a9d8', positive: "The researchers' notes remain.", negative: 'Run quickly.', uncertainty: 'Data.', contextDependent: true },
  { family: 'article', scope: 'block', possible: ['\\b(?:a|an|the)\\b'], strong: ['\\b(?:a|an|the)\\b'], lens: 'reference', target: 'token', color: '#e2b86b', positive: 'A door opened; the door closed.', negative: 'Doors opened.', uncertainty: 'The object arrived.', contextDependent: true },
  { family: 'pronoun', scope: 'block', possible: ['\\b(?:I|you|he|she|it|we|they|this|that|these|those)\\b'], strong: ['\\b(?:pronoun|antecedent|reflexive|demonstrative)\\b'], lens: 'reference', target: 'relation', color: '#9d8cff', positive: 'Mara saw the device and moved it.', negative: 'Mara moved the device.', uncertainty: 'It moved.', contextDependent: true },
  { family: 'interrogative', scope: 'sentence', possible: ['\\?$|^(?:who|what|which|when|where|why|how)\\b'], strong: ['\\b(?:who|what|which|when|where|why|how|whether)\\b'], lens: 'structure', target: 'clause', color: '#e88773', positive: 'Where did it go?', negative: 'It went away.', uncertainty: 'Whether it moved.', contextDependent: true },
  { family: 'adjective', scope: 'sentence', possible: ['\\b\\w+(?:ous|ive|able|ible|al|ful|less)\\b'], strong: ['\\b(?:adjective|attributive|predicative)\\b'], lens: 'modifier', target: 'phrase', color: '#72b58b', positive: 'The dangerous device remained active.', negative: 'The device moved.', uncertainty: 'The responsible staff.', contextDependent: true },
  { family: 'adverb', scope: 'sentence', possible: ['\\b\\w+ly\\b', '\\b(?:only|even|still|already|never|always)\\b'], strong: ['\\b(?:adverb|only|even|still|already)\\b'], lens: 'scope', target: 'relation', color: '#72b58b', positive: 'Only Mara carefully opened it.', negative: 'Mara opened it.', uncertainty: 'Only then.', contextDependent: true },
  { family: 'comparison', scope: 'sentence', possible: ['\\b(?:more|less|most|least|than|as)\\b', '\\b\\w+(?:er|est)\\b'], strong: ['\\b(?:more|less|most|least|than|comparison|comparative|superlative)\\b'], lens: 'scope', target: 'phrase', color: '#e2b86b', positive: 'It is larger than the first specimen.', negative: 'It is large.', uncertainty: 'A better result.', contextDependent: true },
  { family: 'verb', scope: 'sentence', possible: ['\\b(?:be|have|do|make|take|keep|remain|become|appear|seem|report|require|contain|move)\\w*\\b'], strong: ['\\b(?:verb|transitive|intransitive|complement|phrasal)\\b'], lens: 'structure', target: 'phrase', color: '#e88773', positive: 'The chamber contains the object.', negative: 'The sealed chamber.', uncertainty: 'Containment required.', contextDependent: true },
  { family: 'tense', scope: 'sentence', possible: ['\\b(?:has|have|had|am|is|are|was|were|did)\\b', '\\b\\w+(?:ed|ing)\\b'], strong: ['\\b(?:has|have|had|am|is|are|was|were|did|will)\\b'], lens: 'time', target: 'operator', color: '#e2b86b', positive: 'It has been moving.', negative: 'To move.', uncertainty: 'Moving rapidly.', contextDependent: true },
  { family: 'modal', scope: 'sentence', possible: ['\\b(?:can|could|may|might|must|shall|should|will|would|ought)\\b'], strong: ['\\b(?:can|could|may|might|must|shall|should|will|would|ought)\\b'], lens: 'scope', target: 'operator', color: '#db6f86', positive: 'Personnel must leave.', negative: 'Personnel leave.', uncertainty: 'The instruction to leave.', contextDependent: true },
  { family: 'infinitive', scope: 'sentence', possible: ['\\bto\\s+[a-z]+\\b'], strong: ['\\bto\\s+(?:be|have|do|[a-z]+)\\b'], lens: 'structure', target: 'clause', color: '#62a9d8', positive: 'The team tried to leave.', negative: 'The team left.', uncertainty: 'A route to safety.', contextDependent: true },
  { family: 'participle', scope: 'sentence', possible: ['\\b(?:being|having|given|following|including|based|assigned|located|reported)\\b', '\\b\\w+ing\\b'], strong: ['(?:^|,)\\s*(?:having|being|\\w+ing|\\w+ed)\\b'], lens: 'structure', target: 'clause', color: '#72b58b', positive: 'Alarmed by the sound, the team left.', negative: 'The team left.', uncertainty: 'The alarming device.', contextDependent: true },
  { family: 'gerund', scope: 'sentence', possible: ['\\b\\w+ing\\b'], strong: ['\\b(?:by|without|before|after|of|for)\\s+\\w+ing\\b'], lens: 'structure', target: 'phrase', color: '#62a9d8', positive: 'Moving the object is forbidden.', negative: 'The object moved.', uncertainty: 'The moving object.', contextDependent: true },
  { family: 'mood', scope: 'sentence', possible: ['\\b(?:if|wish|were|would|should)\\b'], strong: ['\\bif\\b', '\\b(?:wish|were|would have)\\b'], lens: 'scope', target: 'clause', color: '#9d8cff', positive: 'If it moved, the alarm would sound.', negative: 'It moved and the alarm sounded.', uncertainty: 'Should movement occur.', contextDependent: true },
  { family: 'voice', scope: 'sentence', possible: ['\\b(?:is|are|was|were|be|been|being)\\s+\\w+(?:ed|en)\\b'], strong: ['\\b(?:is|are|was|were|be|been|being)\\s+(?:\\w+ed|known|kept|found|made|seen|taken|given)\\b'], lens: 'structure', target: 'operator', color: '#e88773', positive: 'The object was moved by staff.', negative: 'Staff moved the object.', uncertainty: 'The moved object.', contextDependent: true },
  { family: 'conjunction', scope: 'sentence', possible: ['\\b(?:and|but|or|nor|because|although|while|unless|until|since)\\b'], strong: ['\\b(?:and|but|or|nor|because|although|while|unless|until|since)\\b'], lens: 'relation', target: 'relation', color: '#72b58b', positive: 'It moved because the door opened.', negative: 'It moved.', uncertainty: 'After the alarm.', contextDependent: true },
  { family: 'relative', scope: 'sentence', possible: ['\\b(?:who|whom|whose|which|that|where|when)\\b'], strong: ['[, ]\\b(?:who|whom|whose|which|that)\\b'], lens: 'structure', target: 'clause', color: '#9d8cff', positive: 'The object that moved is secured.', negative: 'The object moved.', uncertainty: 'That object moved.', contextDependent: true },
  { family: 'preposition', scope: 'sentence', possible: ['\\b(?:at|by|for|from|in|into|of|on|to|under|with|within|without|through|behind|before|after)\\b'], strong: ['\\b(?:at|by|for|from|in|into|of|on|to|under|with|within|without|through|behind|before|after)\\b'], lens: 'relation', target: 'phrase', color: '#62a9d8', positive: 'The device in the chamber moved.', negative: 'The device moved.', uncertainty: 'Staff observed it with cameras.', contextDependent: true },
  { family: 'agreement', scope: 'sentence', possible: ['\\b(?:each|every|either|neither|one of|a number of|the number of|is|are|has|have)\\b'], strong: ['\\b(?:each|every|either|neither|one of|a number of|the number of)\\b'], lens: 'relation', target: 'relation', color: '#e88773', positive: 'Each chamber is sealed.', negative: 'The chambers remained sealed.', uncertainty: 'A number of chambers are sealed.', contextDependent: true },
  { family: 'reported', scope: 'block', possible: ['\\b(?:said|reported|stated|claimed|asked|told|informed|according to)\\b'], strong: ['\\b(?:said|reported|stated|claimed|asked|told|informed)\\b'], lens: 'time', target: 'clause', color: '#e2b86b', positive: 'Mara said that it had moved.', negative: 'It had moved.', uncertainty: 'According to Mara, it moved.', contextDependent: true },
  { family: 'negation', scope: 'sentence', possible: ["\\b(?:no|not|never|neither|none|cannot|without|hardly|barely)\\b|n't\\b"], strong: ["\\b(?:no|not|never|neither|none|cannot|without|hardly|barely)\\b|n't\\b"], lens: 'scope', target: 'operator', color: '#db6f86', positive: 'The object must not move.', negative: 'The object must move.', uncertainty: 'Not all chambers opened.', contextDependent: true },
  { family: 'information', scope: 'sentence', possible: ['^(?:never|rarely|seldom|only|not until|should|had|were)\\b', '\\b(?:do|does|did)\\s+[a-z]+\\b'], strong: ['^(?:never|rarely|seldom|only|not until)\\b'], lens: 'information', target: 'clause', color: '#9d8cff', positive: 'Never has the object moved so quickly.', negative: 'The object moved quickly.', uncertainty: 'Only the object.', contextDependent: true },
  { family: 'transformation', scope: 'article', possible: ['\\b(?:due to|because of|resulted? in|resulted? from|the fact that)\\b', '\\b\\w+(?:tion|ment|ance|ence)\\b'], strong: ['\\b(?:due to|because of|resulted? in|resulted? from|the fact that)\\b'], lens: 'information', target: 'clause', color: '#62a9d8', positive: 'Movement resulted in containment failure.', negative: 'The object moved.', uncertainty: 'Movement of the object.', contextDependent: true },
]

function conciseTopic(entry: ReferenceEntryInput) {
  return entry.title.replace(/^§\d+\s*/, '').replace(/[（(][^)）]*[)）]/g, '').trim() || `grammar entry ${entry.id}`
}

function englishTopic(entry: ReferenceEntryInput, detector: ChapterDetector) {
  return entry.titleEn.replace(/^§\d+\s*/, '').replace(/ reference topic$/i, '').trim() || detector.family
}

function entryStrongPatterns(entry: ReferenceEntryInput) {
  const title = entry.title
  const lexical: Array<[RegExp, string]> = [
    [/can, could/i, '\\b(?:can|could)\\b'], [/may, might/i, '\\b(?:may|might)\\b'], [/\bmust\b/i, '\\bmust\\b'], [/have to/i, '\\bhave\\s+to\\b'], [/ought to/i, '\\bought\\s+to\\b'], [/used to/i, '\\bused\\s+to\\b'], [/\bwill\b/i, '\\bwill\\b'], [/\bwould\b/i, '\\bwould\\b'], [/\bshall\b/i, '\\bshall\\b'], [/\bshould\b/i, '\\bshould\\b'], [/\bneed\b/i, '\\bneed\\b'], [/\bdare\b/i, '\\bdare\\b'],
    [/who の用法/i, '\\bwho(?:m|se)?\\b'], [/which の用法/i, '\\bwhich\\b'], [/what の用法/i, '\\bwhat\\b'], [/this \[these\], that \[those\]/i, '\\b(?:this|these|that|those)\\b'], [/some と any/i, '\\b(?:some|any)\\b'], [/all と both/i, '\\b(?:all|both)\\b'], [/each と every/i, '\\b(?:each|every)\\b'], [/either と neither/i, '\\b(?:either|neither)\\b'], [/no と none/i, '\\b(?:no|none)\\b'], [/other と another/i, '\\b(?:other|another)\\b'], [/many と much/i, '\\b(?:many|much)\\b'], [/\(a\) few と \(a\) little/i, '\\b(?:a\\s+)?(?:few|little)\\b'],
    [/現在完了/i, '\\b(?:has|have)\\s+(?:been\\s+)?\\w+(?:ed|en)\\b'], [/過去完了/i, '\\bhad\\s+(?:been\\s+)?\\w+(?:ed|en)\\b'], [/未来完了/i, '\\bwill\\s+have\\s+(?:been\\s+)?\\w+(?:ed|en)\\b'], [/現在進行形/i, '\\b(?:am|is|are)\\s+\\w+ing\\b'], [/過去進行形/i, '\\b(?:was|were)\\s+\\w+ing\\b'], [/未来進行形/i, '\\bwill\\s+be\\s+\\w+ing\\b'], [/完了進行形/i, '\\b(?:has|have|had)\\s+been\\s+\\w+ing\\b'],
    [/二重否定/i, "(?:\\b(?:no|not|never|none)\\b|n't\\b).+(?:\\b(?:no|not|never|none)\\b|n't\\b)"], [/付加疑問/i, ",\\s*(?:is|are|was|were|do|does|did|has|have|can|will|would|should)(?:n't)?\\s+\\w+\\?$"], [/感嘆文/i, '^(?:what|how)\\b.+!$'],
  ]
  const lexicalMatch = lexical.find(([marker]) => marker.test(title))
  if (lexicalMatch) return [lexicalMatch[1]]
  const namedPreposition = title.match(/^§\d+\s+(at|by|for|from|in|of|on|to|with)$/i)?.[1]
  if (namedPreposition) return [`\\b${namedPreposition}\\b`]
  if (/不定冠詞/.test(title)) return ['\\b(?:a|an)\\b']
  if (/定冠詞/.test(title) && !/不定冠詞/.test(title)) return ['\\bthe\\b']
  if (/人称代名詞/.test(title)) return ['\\b(?:I|me|you|he|him|she|her|it|we|us|they|them)\\b']
  if (/再帰代名詞/.test(title)) return ['\\b(?:myself|yourself|yourselves|himself|herself|itself|ourselves|themselves)\\b']
  if (/所有格/.test(title)) return ["\\b(?:my|your|his|her|its|our|their|\\w+['’]s)\\b"]
  if (/疑問/.test(title)) return ['\\?$|^(?:who|what|which|when|where|why|how)\\b']
  if (/比較級/.test(title)) return ['\\b(?:more|less|than)\\b|\\b\\w+er\\b']
  if (/最上級/.test(title)) return ['\\b(?:most|least)\\b|\\b\\w+est\\b']
  if (/受動態/.test(title)) return ['\\b(?:am|is|are|was|were|be|been|being)\\s+(?:\\w+ed|\\w+en|known|kept|found|made|seen|taken|given)\\b']
  if (/否定/.test(title)) return ["\\b(?:no|not|never|neither|none|cannot|without|hardly|barely)\\b|n't\\b"]
  if (/関係代名詞/.test(title)) return ['[, ]\\b(?:who|whom|whose|which|that)\\b']
  if (/関係副詞/.test(title)) return ['\\b(?:where|when|why)\\b']
  if (/分詞構文/.test(title)) return ['(?:^|,)\\s*(?:having|being|\\w+ing|\\w+ed)\\b']
  if (/to 不定詞|不定詞/.test(title)) return ['\\bto\\s+(?:be|have|do|[a-z]+)\\b']
  if (/条件文|if /.test(title)) return ['\\bif\\b']
  return []
}

export function buildRuleRegistry(entries: ReferenceEntryInput[]): RuleRegistryEntry[] {
  return entries.map((entry, index) => {
    const detector = chapterDetectors[Math.max(0, Math.min(23, Number(entry.chapterId) - 1))]
    const topicJa = conciseTopic(entry)
    const topicEn = englishTopic(entry, detector)
    return {
      id: `royal-${String(index + 1).padStart(3, '0')}`,
      referenceId: entry.id,
      ordinal: index + 1,
      chapterId: entry.chapterId,
      titleEn: entry.titleEn,
      titleJa: entry.title,
      explanationEn: `${topicEn} is evaluated against explicit English evidence. Context-dependent distinctions remain uncertain when the sentence, block, or article does not establish them.`,
      explanationJa: `「${topicJa}」を英語側の明示的な根拠に照らして判定します。文・段落・記事だけでは確定できない区別は、不確実なまま示します。`,
      detectorScope: detector.scope,
      detector: { evaluator: 'royal-surface-v1', family: detector.family, strongPatterns: entryStrongPatterns(entry), possiblePatterns: detector.possible, contextDependent: Boolean(detector.contextDependent) },
      visualization: { lens: detector.lens, target: detector.target, color: detector.color },
      fixtures: { positive: detector.positive, negative: detector.negative, uncertainty: detector.uncertainty },
    }
  })
}

export function validateRuleRegistry(registry: RuleRegistryEntry[], expectedCount = 395) {
  const errors: string[] = []
  if (registry.length !== expectedCount) errors.push(`expected ${expectedCount} entries, received ${registry.length}`)
  const ids = new Set<string>()
  for (const entry of registry) {
    if (ids.has(entry.id)) errors.push(`duplicate rule ID ${entry.id}`)
    ids.add(entry.id)
    if (!entry.referenceId || !entry.titleEn || !entry.titleJa || !entry.explanationEn || !entry.explanationJa) errors.push(`${entry.id} has incomplete bilingual metadata`)
    if (!entry.detector.evaluator || !entry.detector.family || !entry.detector.possiblePatterns.length) errors.push(`${entry.id} has no detector specification`)
    if (!entry.visualization.lens || !entry.visualization.target) errors.push(`${entry.id} has no visualization metadata`)
    if (!entry.fixtures.positive || !entry.fixtures.negative || !entry.fixtures.uncertainty) errors.push(`${entry.id} has incomplete fixtures`)
  }
  return { valid: errors.length === 0, errors }
}

function firstPatternMatch(text: string, patterns: string[]) {
  for (const source of patterns) {
    const match = new RegExp(source, 'iu').exec(text)
    if (match?.index !== undefined) return { start: match.index, end: match.index + match[0].length, text: match[0] }
  }
  return undefined
}

export function evaluateRegistry(analysis: Omit<SentenceAnalysis, 'ruleEvaluations'>, registry: RuleRegistryEntry[], context: { hasBlockContext?: boolean; hasArticleContext?: boolean } = {}): RuleEvaluation[] {
  const matchCache = new Map<string, ReturnType<typeof firstPatternMatch>>()
  const cachedMatch = (patterns: string[]) => {
    const key = patterns.join('\u0000')
    if (!matchCache.has(key)) matchCache.set(key, firstPatternMatch(analysis.text, patterns))
    return matchCache.get(key)
  }
  return registry.map((rule) => {
    const strong = cachedMatch(rule.detector.strongPatterns)
    const possible = strong || cachedMatch(rule.detector.possiblePatterns)
    const contextMissing = (rule.detectorScope === 'block' && !context.hasBlockContext) || (rule.detectorScope === 'article' && !context.hasArticleContext)
    const fragment = analysis.tokens.length < 2 || (!analysis.phrases.some((phrase) => phrase.kind === 'verb') && !/[.!?]$/.test(analysis.text))
    const status = strong ? 'matched' : possible ? 'possible' : contextMissing || fragment ? 'insufficient_context' : 'absent'
    const evidence = possible ? [{ start: possible.start, end: possible.end, tokenIds: analysis.tokens.filter((token) => token.start < possible.end && token.end > possible.start).map((token) => token.id), targetIds: analysis.clauses.slice(0, 1).map((clause) => clause.id), noteEn: `English evidence for the ${rule.detector.family} detector.`, noteJa: `${rule.detector.family} 検出器が参照した英語側の根拠です。` }] : []
    return { ruleId: rule.id, referenceId: rule.referenceId, status, confidence: strong ? 0.86 : possible ? 0.58 : status === 'absent' ? 0.76 : 0.2, evidence, targetIds: evidence.flatMap((item) => item.targetIds), noteEn: status === 'matched' ? 'Direct surface evidence matched this detector.' : status === 'possible' ? 'Related evidence exists, but the rule-specific distinction is not established.' : status === 'absent' ? 'No supporting evidence was found in the available scope.' : 'The available context cannot support a reliable decision.', noteJa: status === 'matched' ? 'この検出器に直接対応する表層上の根拠があります。' : status === 'possible' ? '関連する根拠はありますが、この規則固有の区別までは確定できません。' : status === 'absent' ? '利用可能な範囲に裏付けとなる根拠は見つかりませんでした。' : '利用可能な文脈だけでは信頼できる判定ができません。' }
  })
}

export function evaluateRegistryPacked(analysis: Omit<SentenceAnalysis, 'ruleEvaluations'>, registry: RuleRegistryEntry[], context: { hasBlockContext?: boolean; hasArticleContext?: boolean } = {}) {
  const matchCache = new Map<string, boolean>()
  const matches = (patterns: string[]) => {
    const key = patterns.join('\u0000')
    if (!matchCache.has(key)) matchCache.set(key, patterns.length > 0 && Boolean(firstPatternMatch(analysis.text, patterns)))
    return matchCache.get(key) || false
  }
  const fragment = analysis.tokens.length < 2 || (!analysis.phrases.some((phrase) => phrase.kind === 'verb') && !/[.!?]$/.test(analysis.text))
  return registry.map((rule) => {
    const contextMissing = (rule.detectorScope === 'block' && !context.hasBlockContext) || (rule.detectorScope === 'article' && !context.hasArticleContext)
    if (matches(rule.detector.strongPatterns)) return 'm'
    if (matches(rule.detector.possiblePatterns)) return 'p'
    if (contextMissing || fragment) return 'i'
    return 'a'
  }).join('')
}
