export const GRAMMAR_SCHEMA_VERSION = 1
export const ANALYZER_VERSION = 'clause-terrace-1.0.0'
export const RULE_REGISTRY_VERSION = 'royal-grammar-395-v1'
export const LAYOUT_VERSION = 'clause-terrace-layout-1'

export type AnalysisState = 'indexed' | 'heuristic' | 'surface' | 'no_readable_text' | 'missing' | 'stale' | 'incompatible'
export type EvaluationStatus = 'matched' | 'possible' | 'absent' | 'insufficient_context'
export type DetectorScope = 'sentence' | 'block' | 'article'
export type Span = { start: number; end: number }

export type GrammarToken = Span & {
  id: string
  text: string
  index: number
  whitespaceAfter: string
  lemma?: string
  pos?: string
  tag?: string
  dependency?: string
  headTokenId?: string
}

export type ClauseKind = 'main' | 'coordinated' | 'relative' | 'adverbial' | 'content' | 'participial' | 'infinitival'

export type GrammarClause = Span & {
  id: string
  kind: ClauseKind
  parentId?: string
  depth: number
  tokenIds: string[]
  predicateTokenId?: string
  subjectTokenId?: string
  implicitSubjectTargetId?: string
  markerTokenId?: string
  labelEn: string
  labelJa: string
}

export type PhraseKind = 'noun' | 'verb' | 'prepositional' | 'adjectival' | 'adverbial'

export type GrammarPhrase = Span & {
  id: string
  kind: PhraseKind
  clauseId: string
  parentId?: string
  level: number
  tokenIds: string[]
  headTokenId?: string
  labelEn: string
  labelJa: string
}

export type GrammarRelation = {
  id: string
  kind: 'subject' | 'object' | 'modifier' | 'complement' | 'coordination' | 'scope' | 'attachment' | 'embedding'
  sourceId: string
  targetId: string
  evidence?: Span
  labelEn: string
  labelJa: string
  pedagogical: boolean
}

export type CoordinationGroup = {
  id: string
  conjunctionTokenId: string
  memberIds: string[]
  sharedTargetId?: string
  depthBand: number
}

export type VerbOperator = Span & {
  id: string
  kind: 'tense' | 'perfect' | 'progressive' | 'voice' | 'modality' | 'negation'
  value: string
  tokenIds: string[]
  targetId: string
  scope: Span
  order: number
  labelEn: string
  labelJa: string
}

export type RuleEvidence = Span & { tokenIds: string[]; targetIds: string[]; noteEn: string; noteJa: string }

export type RuleEvaluation = {
  ruleId: string
  referenceId: string
  status: EvaluationStatus
  confidence: number
  evidence: RuleEvidence[]
  targetIds: string[]
  noteEn: string
  noteJa: string
}

export type Ambiguity = {
  id: string
  kind: 'pronoun_reference' | 'preposition_attachment' | 'clause_boundary' | 'modifier_scope'
  evidence: Span
  targetIds: string[]
  alternatives: Array<{ targetId?: string; labelEn: string; labelJa: string }>
  noteEn: string
  noteJa: string
}

export type TranslationRisk = {
  id: string
  kind: 'negation_scope' | 'modal_force' | 'implicit_subject' | 'reference' | 'attachment'
  evidence: Span
  sourceTargetIds: string[]
  japaneseTargetIds: string[]
  labelEn: string
  labelJa: string
}

export type SentenceAnalysis = Span & {
  id: string
  text: string
  tokenCount: number
  tokens: GrammarToken[]
  clauses: GrammarClause[]
  phrases: GrammarPhrase[]
  relations: GrammarRelation[]
  coordinationGroups: CoordinationGroup[]
  verbOperators: VerbOperator[]
  ambiguities: Ambiguity[]
  translationRisks: TranslationRisk[]
  ruleEvaluations: RuleEvaluation[]
  parser: 'spacy' | 'heuristic' | 'surface'
  confidence: number
}

export type GrammarDocument = {
  schemaVersion: number
  analyzerVersion: string
  registryVersion: string
  slug: string
  blockId: string
  sourceHash: string
  sourceLength: number
  state: AnalysisState
  stateReasonEn: string
  stateReasonJa: string
  sentences: SentenceAnalysis[]
}

export type RuleRegistryEntry = {
  id: string
  referenceId: string
  ordinal: number
  chapterId: string
  titleEn: string
  titleJa: string
  explanationEn: string
  explanationJa: string
  detectorScope: DetectorScope
  detector: { evaluator: 'royal-surface-v1'; family: string; strongPatterns: string[]; possiblePatterns: string[]; contextDependent: boolean }
  visualization: { lens: 'structure' | 'reference' | 'modifier' | 'time' | 'scope' | 'relation' | 'information'; target: 'token' | 'phrase' | 'clause' | 'operator' | 'relation'; color: string }
  fixtures: { positive: string; negative: string; uncertainty: string }
}

export type ScenePosition = { x: number; y: number; z: number }
export type SceneNode = {
  id: string
  sourceId: string
  kind: 'clause' | 'phrase' | 'token' | 'operator'
  position: ScenePosition
  size: ScenePosition
  color: string
  labelEn: string
  labelJa: string
  visible: boolean
  selectable: boolean
}

export type SceneBridge = { id: string; sourceId: string; targetId: string; start: ScenePosition; end: ScenePosition; color: string; kind: GrammarRelation['kind'] }

export type SceneModel = {
  layoutVersion: string
  sentenceId: string
  bounds: { min: ScenePosition; max: ScenePosition }
  nodes: SceneNode[]
  bridges: SceneBridge[]
  overviewOnly: boolean
  visibleLabelIds: string[]
}
