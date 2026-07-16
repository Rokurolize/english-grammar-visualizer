import { describe, expect, it } from 'vitest'
import { analyzeBlock, analyzeSentence, reconstructTokens, tokenizeWithOffsets } from './analyzer'
import { buildSceneModel } from './layout'
import { buildRuleRegistry, evaluateRegistry, validateRuleRegistry, type ReferenceEntryInput } from './rule-registry'

function registryEntries(): ReferenceEntryInput[] {
  return Array.from({ length: 395 }, (_, index) => ({ id: `§${index + 1}`, title: `§${index + 1} 文法項目 ${index + 1}`, titleEn: `§${index + 1} Grammar entry ${index + 1}`, chapterId: String(Math.min(24, Math.floor(index * 24 / 395) + 1)) }))
}

const registry = buildRuleRegistry(registryEntries())

describe('normalized grammar analysis', () => {
  it('preserves exact UTF-16 offsets and source reconstruction', () => {
    const source = "A 🧪 device can't move."
    const tokens = tokenizeWithOffsets(source)
    expect(tokens.find((token) => token.text === 'device')?.start).toBe(source.indexOf('device'))
    expect(tokens.find((token) => token.text === "can't")?.end).toBe(source.indexOf("can't") + 5)
    expect(reconstructTokens(tokens)).toBe(source)
    for (const token of tokens) expect(source.slice(token.start, token.end)).toBe(token.text)
  })

  it('uses stable IDs and maintains graph integrity', () => {
    const source = 'The object that the team observed might have been moved into the chamber.'
    const first = analyzeSentence(source, { registry })
    const second = analyzeSentence(source, { registry })
    expect(first.tokens.map((token) => token.id)).toEqual(second.tokens.map((token) => token.id))
    expect(first.clauses.map((clause) => clause.id)).toEqual(second.clauses.map((clause) => clause.id))
    const ids = new Set([...first.tokens, ...first.clauses, ...first.phrases, ...first.verbOperators].map((item) => item.id))
    for (const relation of first.relations) {
      expect(ids.has(relation.sourceId)).toBe(true)
      expect(ids.has(relation.targetId)).toBe(true)
    }
    for (const phrase of first.phrases) for (const tokenId of phrase.tokenIds) expect(ids.has(tokenId)).toBe(true)
  })

  it('models clause nesting, coordination, operators, and ambiguities', () => {
    const source = 'The device, which staff found in the chamber, might not have been moved, but it was inspected with cameras.'
    const analysis = analyzeSentence(source, { registry })
    expect(analysis.clauses.some((clause) => clause.kind === 'relative' && clause.depth > 0)).toBe(true)
    expect(analysis.clauses.some((clause) => clause.kind === 'coordinated')).toBe(true)
    expect(new Set(analysis.verbOperators.map((operator) => operator.kind))).toEqual(expect.objectContaining(new Set(['modality', 'negation', 'perfect', 'voice'])))
    expect(analysis.ambiguities.some((ambiguity) => ambiguity.kind === 'pronoun_reference')).toBe(true)
    expect(analysis.ambiguities.some((ambiguity) => ambiguity.kind === 'preposition_attachment')).toBe(true)
  })

  it('represents shared auxiliaries across coordinated passive predicates', () => {
    const analysis = analyzeSentence('The chamber was opened and inspected.', { registry })
    const verbGroup = analysis.coordinationGroups.find((group) => group.memberIds.every((id) => analysis.phrases.some((phrase) => phrase.id === id && phrase.kind === 'verb')))
    expect(verbGroup).toBeDefined()
    const right = verbGroup?.memberIds[1]
    expect(analysis.verbOperators.some((operator) => operator.targetId === right && operator.kind === 'voice' && operator.labelEn.includes('shared'))).toBe(true)
  })

  it('keeps the SCP-1732 containment sentence readable', () => {
    const source = 'All primary historical documents and secondhand histories describing the reign of SCP-1732 are to be suppressed, and replaced when possible with edited versions describing SCP-1732 as a non-anomalous human being.'
    const analysis = analyzeSentence(source, { registry })
    expect(analysis.phrases.filter((phrase) => phrase.kind === 'noun').length).toBeGreaterThanOrEqual(3)
    expect(analysis.clauses.filter((clause) => clause.kind === 'participial').length).toBeGreaterThanOrEqual(2)
    expect(analysis.clauses.some((clause) => clause.kind === 'coordinated' && source.slice(clause.start, clause.end).startsWith('replaced'))).toBe(true)
    expect(analysis.clauses.some((clause) => clause.kind === 'adverbial' && source.slice(clause.start, clause.end).startsWith('when possible'))).toBe(true)
    expect(analysis.phrases.some((phrase) => phrase.kind === 'prepositional')).toBe(true)
  })

  it('marks fragments and redactions as context-limited without inventing structure', () => {
    const document = analyzeBlock('example', 'en-1', '[REDACTED]', 'hash', { registry })
    expect(document.state).toBe('surface')
    expect(document.sentences[0].ruleEvaluations.some((evaluation) => evaluation.status === 'insufficient_context')).toBe(true)
  })

  it('creates deterministic bounded layouts for long sentences within the budget', () => {
    const source = Array.from({ length: 100 }, (_, index) => index % 11 === 10 ? 'and' : `token${index}`).join(' ') + '.'
    const analysis = analyzeSentence(source, { registry })
    const started = performance.now()
    const first = buildSceneModel(analysis)
    const elapsed = performance.now() - started
    const second = buildSceneModel(analysis)
    expect(first).toEqual(second)
    expect(first.overviewOnly).toBe(true)
    expect(first.visibleLabelIds.length).toBeLessThanOrEqual(12)
    expect(elapsed).toBeLessThan(50)
  })
})

describe('Royal Grammar registry', () => {
  it('validates exactly 395 bilingual evaluator entries with complete fixtures', () => {
    const validation = validateRuleRegistry(registry)
    expect(validation).toEqual({ valid: true, errors: [] })
    expect(registry).toHaveLength(395)
    for (const rule of registry) {
      expect(rule.explanationEn.length).toBeGreaterThan(20)
      expect(rule.explanationJa.length).toBeGreaterThan(20)
      expect(rule.detector.evaluator).toBe('royal-surface-v1')
      expect(rule.visualization.lens).toBeTruthy()
      expect(Object.values(rule.fixtures).every(Boolean)).toBe(true)
    }
  })

  it('returns a four-state evaluation for every entry with exact evidence offsets', () => {
    const base = analyzeSentence('The object must not be moved.', { registry: [] })
    const { ruleEvaluations: _ignored, ...withoutRules } = base
    const evaluations = evaluateRegistry(withoutRules, registry)
    expect(evaluations).toHaveLength(395)
    expect(evaluations.every((evaluation) => ['matched', 'possible', 'absent', 'insufficient_context'].includes(evaluation.status))).toBe(true)
    for (const evaluation of evaluations) for (const evidence of evaluation.evidence) expect(base.text.slice(evidence.start, evidence.end).length).toBeGreaterThan(0)
  })
})
