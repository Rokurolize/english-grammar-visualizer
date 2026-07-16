import { ANALYZER_VERSION, GRAMMAR_SCHEMA_VERSION, RULE_REGISTRY_VERSION, type Ambiguity, type ClauseKind, type CoordinationGroup, type GrammarClause, type GrammarDocument, type GrammarPhrase, type GrammarRelation, type GrammarToken, type PhraseKind, type RuleRegistryEntry, type SentenceAnalysis, type Span, type TranslationRisk, type VerbOperator } from './grammar-model.ts'
import { evaluateRegistry, evaluateRegistryPacked } from './rule-registry.ts'

export type ParsedTokenInput = { text: string; idx: number; lemma?: string; pos?: string; tag?: string; dep?: string; head?: number; whitespace?: string }
export type AnalyzeOptions = { registry?: RuleRegistryEntry[]; parsedTokens?: ParsedTokenInput[]; hasBlockContext?: boolean; hasArticleContext?: boolean; parser?: 'spacy' | 'heuristic' | 'surface'; compactRules?: boolean }

const wordPattern = /\p{L}+(?:['’]\p{L}+)?|\d+(?:[.,]\d+)*|[^\s]/gu
const auxiliaries = new Set(['am', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had', 'do', 'does', 'did'])
const modals = new Set(['can', 'could', 'may', 'might', 'must', 'shall', 'should', 'will', 'would', 'ought'])
const negations = new Set(['no', 'not', 'never', 'neither', 'nor', 'none', 'cannot', 'hardly', 'scarcely', 'barely', 'seldom', 'rarely'])
const prepositions = new Set(['at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'to', 'under', 'with', 'within', 'without', 'through', 'until', 'behind', 'before', 'after', 'during', 'over', 'between', 'among', 'near'])
const coordinators = new Set(['and', 'but', 'or', 'nor', 'yet'])
const adverbialMarkers = new Set(['if', 'when', 'while', 'because', 'although', 'though', 'unless', 'until', 'since', 'once', 'whereas', 'after', 'before'])
const relativeMarkers = new Set(['who', 'whom', 'whose', 'which', 'where'])
const contentMarkers = new Set(['that', 'whether'])
const pronouns = new Set(['i', 'me', 'you', 'he', 'him', 'she', 'her', 'it', 'we', 'us', 'they', 'them', 'this', 'that', 'these', 'those', 'someone', 'anyone', 'everyone', 'nothing'])
const determiners = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those', 'each', 'every', 'some', 'any', 'no', 'its', 'their', 'his', 'her', 'our', 'your'])
const commonVerbs = new Set(['keep', 'kept', 'maintain', 'move', 'moved', 'enter', 'entered', 'observe', 'observed', 'contain', 'contained', 'report', 'reported', 'require', 'required', 'instruct', 'instructed', 'remain', 'remained', 'become', 'became', 'appear', 'appeared', 'seem', 'seemed', 'make', 'made', 'take', 'took', 'taken', 'give', 'gave', 'given', 'find', 'found', 'know', 'known', 'consider', 'considered', 'alert', 'vacate', 'vacated', 'lock', 'locked', 'relock', 'relocked', 'clean', 'cleaned', 'attack', 'attacked', 'open', 'opened', 'close', 'closed', 'use', 'used', 'allow', 'allowed', 'leave', 'left', 'sound', 'sounded'])

export function stableHash(value: string) {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

function stableId(prefix: string, span: Span, salt = '') {
  return `${prefix}-${span.start}-${span.end}-${stableHash(salt)}`
}

function lower(token: GrammarToken) {
  return token.text.toLocaleLowerCase()
}

function isPunctuation(token: GrammarToken) {
  return /^[^\p{L}\p{N}]+$/u.test(token.text)
}

function isVerb(token: GrammarToken) {
  const value = lower(token)
  return token.pos === 'VERB' || token.pos === 'AUX' || /^(?:VB|MD)/.test(token.tag || '') || auxiliaries.has(value) || modals.has(value) || commonVerbs.has(value) || /^[a-z].*(?:ed|en|ing)$/.test(token.text)
}

function isFiniteVerb(token: GrammarToken) {
  return token.pos === 'AUX' || /^(?:VBD|VBP|VBZ|MD)$/.test(token.tag || '') || auxiliaries.has(lower(token)) || modals.has(lower(token)) || commonVerbs.has(lower(token))
}

function isNounLike(token: GrammarToken) {
  return token.pos === 'NOUN' || token.pos === 'PROPN' || token.pos === 'PRON' || /^(?:NN|PRP)/.test(token.tag || '') || pronouns.has(lower(token)) || (/^[\p{L}]/u.test(token.text) && !isVerb(token))
}

export function tokenizeWithOffsets(text: string, parsedTokens?: ParsedTokenInput[]): GrammarToken[] {
  if (parsedTokens?.length && parsedTokens.every((token) => token.idx >= 0 && text.slice(token.idx, token.idx + token.text.length) === token.text)) {
    const provisional = parsedTokens.map((token, index) => {
      const span = { start: token.idx, end: token.idx + token.text.length }
      const nextStart = parsedTokens[index + 1]?.idx ?? text.length
      return { id: stableId('tok', span, token.text), text: token.text, index, ...span, whitespaceAfter: text.slice(span.end, nextStart), lemma: token.lemma, pos: token.pos, tag: token.tag, dependency: token.dep }
    })
    return provisional.map((token, index) => ({ ...token, headTokenId: parsedTokens[index].head === undefined || parsedTokens[index].head === index ? undefined : provisional[parsedTokens[index].head!]?.id }))
  }
  const matches = Array.from(text.matchAll(wordPattern))
  return matches.map((match, index) => {
    const start = match.index
    const end = start + match[0].length
    const nextStart = matches[index + 1]?.index ?? text.length
    return { id: stableId('tok', { start, end }, match[0]), text: match[0], index, start, end, whitespaceAfter: text.slice(end, nextStart) }
  })
}

export function reconstructTokens(tokens: GrammarToken[]) {
  return tokens.map((token) => token.text + token.whitespaceAfter).join('')
}

export function sentenceSpans(text: string): Span[] {
  try {
    return Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text), (segment) => {
      const leading = segment.segment.match(/^\s*/)?.[0].length || 0
      const trailing = segment.segment.match(/\s*$/)?.[0].length || 0
      return { start: segment.index + leading, end: segment.index + segment.segment.length - trailing }
    }).filter((span) => span.end > span.start)
  } catch {
    return Array.from(text.matchAll(/[^.!?]+[.!?]+|[^.!?]+$/g), (match) => ({ start: match.index + (match[0].match(/^\s*/)?.[0].length || 0), end: match.index + match[0].length - (match[0].match(/\s*$/)?.[0].length || 0) })).filter((span) => span.end > span.start)
  }
}

function nextBoundary(tokens: GrammarToken[], startIndex: number, fallback: number) {
  const boundary = tokens.find((token, index) => index > startIndex && /[,;:.!?]/.test(token.text))
  return boundary?.start ?? fallback
}

function previousNoun(tokens: GrammarToken[], index: number) {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) if (isNounLike(tokens[cursor]) && !determiners.has(lower(tokens[cursor]))) return tokens[cursor]
  return undefined
}

function makeClause(tokens: GrammarToken[], kind: ClauseKind, start: number, end: number, marker?: GrammarToken): GrammarClause | undefined {
  const members = tokens.filter((token) => token.start >= start && token.end <= end && !/^\s*$/.test(token.text))
  if (!members.length) return undefined
  const predicate = members.find(isFiniteVerb) || members.find(isVerb)
  const subject = predicate ? members.slice(0, members.indexOf(predicate)).find((token) => isNounLike(token) && !determiners.has(lower(token))) : undefined
  const labels: Record<ClauseKind, [string, string]> = {
    main: ['Main clause', '主節'], coordinated: ['Coordinated clause', '等位節'], relative: ['Relative clause', '関係詞節'], adverbial: ['Adverbial clause', '副詞節'], content: ['Content clause', '内容節'], participial: ['Participial clause', '分詞節'], infinitival: ['Infinitival clause', '不定詞節'],
  }
  const span = { start: members[0].start, end: members[members.length - 1].end }
  return { id: stableId('clause', span, kind), kind, depth: 0, ...span, tokenIds: members.map((token) => token.id), predicateTokenId: predicate?.id, subjectTokenId: subject?.id, markerTokenId: marker?.id, labelEn: labels[kind][0], labelJa: labels[kind][1] }
}

function buildClauses(text: string, tokens: GrammarToken[]) {
  if (!tokens.length) return []
  const clauses: GrammarClause[] = []
  const main = makeClause(tokens, 'main', tokens[0].start, tokens[tokens.length - 1].end)
  if (main) clauses.push(main)
  const seen = new Set<string>()
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const value = lower(token)
    let kind: ClauseKind | undefined
    let start = token.start
    let end = nextBoundary(tokens, index, text.length)
    if (relativeMarkers.has(value) || (value === 'that' && Boolean(previousNoun(tokens, index)))) kind = 'relative'
    else if (adverbialMarkers.has(value)) kind = 'adverbial'
    else if (contentMarkers.has(value)) kind = 'content'
    else if (value === 'to' && tokens[index + 1] && isVerb(tokens[index + 1])) kind = 'infinitival'
    else if ((token.tag === 'VBG' || token.tag === 'VBN' || /(?:ing|ed|en)$/i.test(value)) && (index === 0 || /[,;]/.test(tokens[index - 1].text) || (isNounLike(tokens[index - 1]) && !auxiliaries.has(lower(tokens[index - 1]))))) kind = 'participial'
    else if (coordinators.has(value)) {
      const after = tokens.slice(index + 1, Math.min(tokens.length, index + 12))
      if (after.some(isFiniteVerb) || (tokens[index + 1] && isVerb(tokens[index + 1]) && tokens.slice(0, index).some(isFiniteVerb))) {
        kind = 'coordinated'
        start = tokens[index + 1]?.start ?? token.end
        end = nextBoundary(tokens, index + 1, text.length)
      }
    }
    if (!kind || end <= start) continue
    const candidate = makeClause(tokens, kind, start, end, token)
    if (!candidate || candidate.tokenIds.length < (kind === 'infinitival' || kind === 'adverbial' ? 2 : 3)) continue
    const key = `${candidate.kind}:${candidate.start}:${candidate.end}`
    if (!seen.has(key)) { clauses.push(candidate); seen.add(key) }
  }
  clauses.sort((a, b) => a.start - b.start || b.end - a.end || a.kind.localeCompare(b.kind))
  for (const clause of clauses) {
    if (clause.kind === 'main') continue
    const parents = clauses.filter((candidate) => candidate.id !== clause.id && candidate.start <= clause.start && candidate.end >= clause.end && (candidate.end - candidate.start) > (clause.end - clause.start)).sort((a, b) => (a.end - a.start) - (b.end - b.start))
    clause.parentId = parents[0]?.id || main?.id
    let depth = 1
    let parent = clauses.find((candidate) => candidate.id === clause.parentId)
    const visited = new Set<string>()
    while (parent?.parentId && !visited.has(parent.id)) { visited.add(parent.id); depth += 1; parent = clauses.find((candidate) => candidate.id === parent!.parentId) }
    clause.depth = kindDepth(clause.kind, depth)
    if ((clause.kind === 'participial' || clause.kind === 'infinitival' || clause.kind === 'coordinated') && !clause.subjectTokenId) clause.implicitSubjectTargetId = previousNoun(tokens, tokens.findIndex((token) => token.start >= clause.start))?.id || main?.subjectTokenId
  }
  return clauses
}

function kindDepth(kind: ClauseKind, depth: number) {
  return kind === 'coordinated' ? 0 : depth
}

function phraseLabel(kind: PhraseKind): [string, string] {
  return ({ noun: ['Noun phrase', '名詞句'], verb: ['Verb phrase', '動詞句'], prepositional: ['Prepositional phrase', '前置詞句'], adjectival: ['Adjective phrase', '形容詞句'], adverbial: ['Adverb phrase', '副詞句'] } as Record<PhraseKind, [string, string]>)[kind]
}

function phraseFrom(tokens: GrammarToken[], kind: PhraseKind, clauseId: string, level: number): GrammarPhrase | undefined {
  if (!tokens.length) return undefined
  const span = { start: tokens[0].start, end: tokens[tokens.length - 1].end }
  const label = phraseLabel(kind)
  const head = kind === 'verb' ? [...tokens].reverse().find(isVerb) : kind === 'prepositional' ? tokens[0] : [...tokens].reverse().find(isNounLike)
  return { id: stableId('phrase', span, kind), kind, clauseId, level, ...span, tokenIds: tokens.map((token) => token.id), headTokenId: head?.id, labelEn: label[0], labelJa: label[1] }
}

function ownerClause(clauses: GrammarClause[], start: number, end: number) {
  return clauses.filter((clause) => clause.start <= start && clause.end >= end).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0] || clauses[0]
}

function buildPhrases(tokens: GrammarToken[], clauses: GrammarClause[]) {
  const phrases: GrammarPhrase[] = []
  const add = (kind: PhraseKind, members: GrammarToken[], level: number) => {
    const clause = members[0] && ownerClause(clauses, members[0].start, members[members.length - 1].end)
    const phrase = clause && phraseFrom(members, kind, clause.id, level)
    if (phrase && !phrases.some((candidate) => candidate.id === phrase.id)) phrases.push(phrase)
  }
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const value = lower(token)
    if (isVerb(token) || modals.has(value) || negations.has(value)) {
      const members = [token]
      let cursor = index + 1
      while (cursor < tokens.length && members.length < 7 && (isVerb(tokens[cursor]) || modals.has(lower(tokens[cursor])) || auxiliaries.has(lower(tokens[cursor])) || negations.has(lower(tokens[cursor])) || lower(tokens[cursor]) === 'to')) { members.push(tokens[cursor]); cursor += 1 }
      add('verb', members, 2)
      index = Math.max(index, cursor - 1)
      continue
    }
    if (prepositions.has(value)) {
      const members = [token]
      let cursor = index + 1
      while (cursor < tokens.length && members.length < 9 && !isPunctuation(tokens[cursor]) && !coordinators.has(lower(tokens[cursor])) && !prepositions.has(lower(tokens[cursor]))) { members.push(tokens[cursor]); cursor += 1 }
      add('prepositional', members, 2)
      continue
    }
    if (isNounLike(token) || determiners.has(value)) {
      const members = [token]
      let cursor = index + 1
      while (cursor < tokens.length && members.length < 9 && !isPunctuation(tokens[cursor]) && !isVerb(tokens[cursor]) && !prepositions.has(lower(tokens[cursor])) && !coordinators.has(lower(tokens[cursor]))) { members.push(tokens[cursor]); cursor += 1 }
      if (members.some(isNounLike)) add('noun', members, 1)
      index = Math.max(index, cursor - 1)
    }
  }
  for (const token of tokens) {
    if (token.pos === 'ADJ' || /(?:ous|ive|able|ible|al|ful|less)$/i.test(token.text)) add('adjectival', [token], 3)
    if (token.pos === 'ADV' || /ly$/i.test(token.text)) add('adverbial', [token], 3)
  }
  return phrases.sort((a, b) => a.start - b.start || a.level - b.level || a.end - b.end)
}

function buildRelations(tokens: GrammarToken[], clauses: GrammarClause[], phrases: GrammarPhrase[]) {
  const relations: GrammarRelation[] = []
  const add = (kind: GrammarRelation['kind'], sourceId: string | undefined, targetId: string | undefined, labels: [string, string], evidence?: Span, pedagogical = true) => {
    if (!sourceId || !targetId || sourceId === targetId) return
    const id = `rel-${kind}-${stableHash(`${sourceId}:${targetId}`)}`
    if (!relations.some((relation) => relation.id === id)) relations.push({ id, kind, sourceId, targetId, evidence, labelEn: labels[0], labelJa: labels[1], pedagogical })
  }
  for (const clause of clauses) {
    add('subject', clause.subjectTokenId, clause.predicateTokenId, ['Subject of predicate', '述語の主語'])
    add('embedding', clause.id, clause.parentId, ['Embedded in clause', '節への埋め込み'], { start: clause.start, end: clause.end })
    if (clause.implicitSubjectTargetId) add('subject', clause.implicitSubjectTargetId, clause.id, ['Implicit subject', '意味上の主語'], { start: clause.start, end: clause.end })
  }
  for (const token of tokens) {
    if (!token.headTokenId) continue
    const dependency = token.dependency || ''
    if (!/subj|obj|neg|aux|acl|relcl/.test(dependency)) continue
    const kind = /subj/.test(dependency) ? 'subject' : /obj/.test(dependency) ? 'object' : /(?:amod|advmod|nmod|acl)/.test(dependency) ? 'modifier' : /(?:prep|pobj)/.test(dependency) ? 'attachment' : 'complement'
    add(kind, token.id, token.headTokenId, [dependency || 'Dependency', `依存関係: ${dependency}`], { start: token.start, end: token.end })
  }
  return relations
}

function buildCoordination(tokens: GrammarToken[], clauses: GrammarClause[], phrases: GrammarPhrase[]): CoordinationGroup[] {
  return tokens.filter((token) => coordinators.has(lower(token))).flatMap((token) => {
    const leftClause = [...clauses].reverse().find((clause) => clause.end <= token.start) || clauses[0]
    const rightClause = clauses.find((clause) => clause.start > token.end && clause.kind === 'coordinated')
    const leftPhrase = [...phrases].reverse().find((phrase) => phrase.end <= token.start)
    const rightPhrase = phrases.find((phrase) => phrase.start >= token.end && phrase.kind === leftPhrase?.kind)
    const members = rightClause && leftClause ? [leftClause.id, rightClause.id] : leftPhrase && rightPhrase ? [leftPhrase.id, rightPhrase.id] : []
    return members.length === 2 ? [{ id: stableId('coord', { start: token.start, end: token.end }, token.text), conjunctionTokenId: token.id, memberIds: members, sharedTargetId: rightClause && !rightClause.subjectTokenId ? leftClause?.subjectTokenId : leftPhrase?.id, depthBand: rightClause?.depth || 0 }] : []
  })
}

function buildOperators(tokens: GrammarToken[], phrases: GrammarPhrase[], clauses: GrammarClause[], coordinationGroups: CoordinationGroup[]) {
  const operators: VerbOperator[] = []
  const verbPhrases = phrases.filter((phrase) => phrase.kind === 'verb')
  const labels: Record<VerbOperator['kind'], [string, string]> = { tense: ['Tense', '時制'], perfect: ['Perfect aspect', '完了相'], progressive: ['Progressive aspect', '進行相'], voice: ['Passive voice', '受動態'], modality: ['Modality', '法性'], negation: ['Negation', '否定'] }
  const add = (kind: VerbOperator['kind'], value: string, evidence: GrammarToken[], targetId: string, scope: Span) => {
    const span = { start: evidence[0].start, end: evidence[evidence.length - 1].end }
    operators.push({ id: stableId('operator', span, `${kind}:${value}`), kind, value, tokenIds: evidence.map((token) => token.id), targetId, scope, order: operators.filter((operator) => operator.targetId === targetId).length, ...span, labelEn: labels[kind][0], labelJa: labels[kind][1] })
  }
  for (const phrase of verbPhrases) {
    const members = phrase.tokenIds.map((id) => tokens.find((token) => token.id === id)).filter(Boolean) as GrammarToken[]
    const scopeClause = clauses.find((clause) => clause.id === phrase.clauseId) || clauses[0]
    const scope = scopeClause ? { start: scopeClause.start, end: scopeClause.end } : { start: phrase.start, end: phrase.end }
    const modal = members.find((token) => modals.has(lower(token)))
    const negative = members.find((token) => negations.has(lower(token)) || /n't$/i.test(token.text))
    const finite = members.find((token) => auxiliaries.has(lower(token)) || modals.has(lower(token)) || /^(?:VBD|VBP|VBZ)/.test(token.tag || ''))
    if (modal) add('modality', lower(modal), [modal], phrase.id, scope)
    if (finite) add('tense', /(?:was|were|had|did)$/i.test(finite.text) || finite.tag === 'VBD' ? 'past' : 'present-or-modal', [finite], phrase.id, scope)
    if (members.some((token) => ['has', 'have', 'had'].includes(lower(token))) && members.some((token) => token.tag === 'VBN' || /(?:ed|en)$/i.test(token.text))) add('perfect', 'perfect', members.filter((token) => ['has', 'have', 'had'].includes(lower(token)) || token.tag === 'VBN'), phrase.id, scope)
    if (members.some((token) => auxiliaries.has(lower(token))) && members.some((token) => token.tag === 'VBG' || /ing$/i.test(token.text))) add('progressive', 'progressive', members.filter((token) => auxiliaries.has(lower(token)) || token.tag === 'VBG'), phrase.id, scope)
    if (members.some((token) => ['am', 'is', 'are', 'was', 'were', 'be', 'been', 'being'].includes(lower(token))) && members.some((token) => token.tag === 'VBN' || /(?:ed|en)$/i.test(token.text))) add('voice', 'passive', members.filter((token) => ['am', 'is', 'are', 'was', 'were', 'be', 'been', 'being'].includes(lower(token)) || token.tag === 'VBN'), phrase.id, scope)
    if (negative) add('negation', lower(negative), [negative], phrase.id, scope)
  }
  for (const group of coordinationGroups) {
    const leftPhrase = phrases.find((phrase) => phrase.id === group.memberIds[0] && phrase.kind === 'verb')
    const rightPhrase = phrases.find((phrase) => phrase.id === group.memberIds[1] && phrase.kind === 'verb')
    if (!leftPhrase || !rightPhrase) continue
    const rightHasOperator = operators.some((operator) => operator.targetId === rightPhrase.id && operator.kind !== 'negation')
    if (rightHasOperator) continue
    const rightClause = clauses.find((clause) => clause.id === rightPhrase.clauseId)
    for (const source of operators.filter((operator) => operator.targetId === leftPhrase.id && ['tense', 'voice', 'modality', 'perfect', 'progressive'].includes(operator.kind))) {
      operators.push({ ...source, id: `${source.id}-shared-${stableHash(rightPhrase.id)}`, targetId: rightPhrase.id, scope: rightClause ? { start: rightClause.start, end: rightClause.end } : { start: rightPhrase.start, end: rightPhrase.end }, order: operators.filter((operator) => operator.targetId === rightPhrase.id).length, labelEn: `${source.labelEn} (shared)`, labelJa: `${source.labelJa}（共有）` })
    }
  }
  return operators
}

function buildAmbiguities(tokens: GrammarToken[], phrases: GrammarPhrase[]) {
  const ambiguities: Ambiguity[] = []
  for (const token of tokens) {
    if (pronouns.has(lower(token)) && !['i', 'me', 'you', 'we', 'us'].includes(lower(token))) {
      const candidates = tokens.filter((candidate) => candidate.end <= token.start && isNounLike(candidate) && !pronouns.has(lower(candidate))).slice(-2)
      if (candidates.length !== 1) ambiguities.push({ id: stableId('ambiguity', token, 'pronoun'), kind: 'pronoun_reference', evidence: { start: token.start, end: token.end }, targetIds: candidates.map((candidate) => candidate.id), alternatives: candidates.length ? candidates.map((candidate) => ({ targetId: candidate.id, labelEn: candidate.text, labelJa: `先行詞候補: ${candidate.text}` })) : [{ labelEn: 'Antecedent outside this sentence', labelJa: '先行詞は文外' }], noteEn: 'The antecedent is not uniquely determined by this sentence.', noteJa: 'この文だけでは先行詞を一意に確定できません。' })
    }
  }
  for (const phrase of phrases.filter((candidate) => candidate.kind === 'prepositional')) {
    const candidates = phrases.filter((candidate) => candidate.end <= phrase.start && ['noun', 'verb'].includes(candidate.kind)).slice(-2)
    if (candidates.length > 1) ambiguities.push({ id: stableId('ambiguity', phrase, 'attachment'), kind: 'preposition_attachment', evidence: { start: phrase.start, end: phrase.end }, targetIds: candidates.map((candidate) => candidate.id), alternatives: candidates.map((candidate) => ({ targetId: candidate.id, labelEn: `Attach to ${candidate.labelEn.toLocaleLowerCase()}`, labelJa: `${candidate.labelJa}に係る` })), noteEn: 'Surface order permits more than one attachment.', noteJa: '表層語順だけでは複数の係り先が考えられます。' })
  }
  return ambiguities
}

function buildTranslationRisks(tokens: GrammarToken[], clauses: GrammarClause[], operators: VerbOperator[], ambiguities: Ambiguity[]): TranslationRisk[] {
  const risks: TranslationRisk[] = []
  for (const operator of operators) {
    if (operator.kind === 'negation') risks.push({ id: `risk-${operator.id}`, kind: 'negation_scope', evidence: { start: operator.start, end: operator.end }, sourceTargetIds: [operator.id, operator.targetId], japaneseTargetIds: [], labelEn: 'Review negative scope', labelJa: '否定の作用域を確認' })
    if (operator.kind === 'modality') risks.push({ id: `risk-${operator.id}`, kind: 'modal_force', evidence: { start: operator.start, end: operator.end }, sourceTargetIds: [operator.id, operator.targetId], japaneseTargetIds: [], labelEn: 'Preserve modal force', labelJa: '法性の強さを保持' })
  }
  for (const clause of clauses.filter((candidate) => candidate.implicitSubjectTargetId)) risks.push({ id: `risk-${clause.id}`, kind: 'implicit_subject', evidence: { start: clause.start, end: clause.end }, sourceTargetIds: [clause.id, clause.implicitSubjectTargetId!], japaneseTargetIds: [], labelEn: 'Confirm the implicit subject', labelJa: '意味上の主語を確認' })
  for (const ambiguity of ambiguities) risks.push({ id: `risk-${ambiguity.id}`, kind: ambiguity.kind === 'pronoun_reference' ? 'reference' : 'attachment', evidence: ambiguity.evidence, sourceTargetIds: ambiguity.targetIds, japaneseTargetIds: [], labelEn: ambiguity.kind === 'pronoun_reference' ? 'Review reference' : 'Review attachment', labelJa: ambiguity.kind === 'pronoun_reference' ? '照応関係を確認' : '係り先を確認' })
  return risks
}

export function analyzeSentence(text: string, options: AnalyzeOptions = {}): SentenceAnalysis {
  const tokens = tokenizeWithOffsets(text, options.parsedTokens)
  const clauses = buildClauses(text, tokens)
  const phrases = buildPhrases(tokens, clauses)
  const relations = buildRelations(tokens, clauses, phrases)
  const coordinationGroups = buildCoordination(tokens, clauses, phrases)
  for (const group of coordinationGroups) if (group.memberIds.length === 2) relations.push({ id: `rel-coordination-${stableHash(group.id)}`, kind: 'coordination', sourceId: group.memberIds[0], targetId: group.memberIds[1], evidence: tokens.find((token) => token.id === group.conjunctionTokenId), labelEn: 'Coordinated with', labelJa: '等位関係', pedagogical: true })
  const verbOperators = buildOperators(tokens, phrases, clauses, coordinationGroups)
  const ambiguities = buildAmbiguities(tokens, phrases)
  const translationRisks = buildTranslationRisks(tokens, clauses, verbOperators, ambiguities)
  const parser = options.parsedTokens?.length ? 'spacy' : options.parser || (tokens.some((token) => isVerb(token)) ? 'heuristic' : 'surface')
  const base: Omit<SentenceAnalysis, 'ruleEvaluations'> = { id: stableId('sentence', { start: 0, end: text.length }, text), start: 0, end: text.length, text, tokenCount: tokens.length, tokens, clauses, phrases, relations, coordinationGroups, verbOperators, ambiguities, translationRisks, parser, confidence: parser === 'spacy' ? 0.9 : parser === 'heuristic' ? 0.62 : 0.35 }
  const result = { ...base, ruleEvaluations: options.registry && !options.compactRules ? evaluateRegistry(base, options.registry, options) : [] }
  if (options.registry && options.compactRules) return Object.assign(result, { packedRuleStatuses: evaluateRegistryPacked(base, options.registry, options) })
  return result
}

export function analyzeBlock(slug: string, blockId: string, text: string, sourceHash: string, options: Omit<AnalyzeOptions, 'parsedTokens'> & { parsedSentences?: ParsedTokenInput[][] } = {}): GrammarDocument {
  const spans = sentenceSpans(text)
  const sentences = spans.map((span, index) => {
    const analysis = analyzeSentence(text.slice(span.start, span.end), { ...options, parsedTokens: options.parsedSentences?.[index] })
    return { ...analysis, start: span.start, end: span.end }
  })
  const state = !text.trim() ? 'no_readable_text' : sentences.some((sentence) => sentence.parser === 'spacy') ? 'indexed' : sentences.some((sentence) => sentence.parser === 'heuristic') ? 'heuristic' : 'surface'
  return { schemaVersion: GRAMMAR_SCHEMA_VERSION, analyzerVersion: ANALYZER_VERSION, registryVersion: RULE_REGISTRY_VERSION, slug, blockId, sourceHash, sourceLength: text.length, state, stateReasonEn: state === 'indexed' ? 'Loaded from the compatible precomputed grammar index.' : state === 'no_readable_text' ? 'This block has no readable English text.' : 'A compatible precomputed result was unavailable; deterministic local analysis is shown.', stateReasonJa: state === 'indexed' ? '互換性のある事前計算済み文法インデックスから読み込みました。' : state === 'no_readable_text' ? 'このブロックには読み取り可能な英語本文がありません。' : '互換性のある事前計算結果がないため、決定的なローカル分析を表示しています。', sentences }
}
