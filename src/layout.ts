import { LAYOUT_VERSION, type SceneModel, type SceneNode, type ScenePosition, type SentenceAnalysis } from './grammar-model'

export type SceneLayers = { phrases: boolean; relations: boolean; operators: boolean; risks: boolean }

const clauseColors = { main: '#3d5a80', coordinated: '#4f6f90', relative: '#7768ae', adverbial: '#4e8b78', content: '#766a9f', participial: '#b1775d', infinitival: '#5c83a8' } as const
const phraseColors = { noun: '#537ca2', verb: '#b96f5c', prepositional: '#4f927d', adjectival: '#9a7e4e', adverbial: '#8171a6' } as const
const operatorColors = { tense: '#d8a951', perfect: '#d08d4f', progressive: '#67a3af', voice: '#b96967', modality: '#9a6cab', negation: '#c75067' } as const

function center(node: SceneNode): ScenePosition {
  return { x: node.position.x, y: node.position.y, z: node.position.z }
}

function sourceX(sentence: SentenceAnalysis, start: number, end: number) {
  const centerOffset = (start + end) / 2
  return (centerOffset - sentence.text.length / 2) * 0.19
}

export function buildSceneModel(sentence: SentenceAnalysis, focusedClauseId = '', layers: SceneLayers = { phrases: true, relations: true, operators: true, risks: true }): SceneModel {
  const overviewOnly = sentence.tokenCount > 45 && !focusedClauseId
  const nodes: SceneNode[] = []
  const addNode = (node: SceneNode) => { if (!nodes.some((candidate) => candidate.id === node.id)) nodes.push(node) }
  for (const clause of sentence.clauses) {
    const width = Math.max(1.2, (clause.end - clause.start) * 0.19)
    addNode({ id: `scene-${clause.id}`, sourceId: clause.id, kind: 'clause', position: { x: sourceX(sentence, clause.start, clause.end), y: clause.depth * 0.26, z: -clause.depth * 2.5 }, size: { x: width, y: 0.28, z: 1.58 }, color: clauseColors[clause.kind], labelEn: clause.labelEn, labelJa: clause.labelJa, visible: true, selectable: true })
  }
  const focusedClause = sentence.clauses.find((clause) => clause.id === focusedClauseId)
  if (layers.phrases && !overviewOnly) {
    for (const phrase of sentence.phrases) {
      if (focusedClause && !(phrase.start >= focusedClause.start && phrase.end <= focusedClause.end)) continue
      const clause = sentence.clauses.find((candidate) => candidate.id === phrase.clauseId) || sentence.clauses[0]
      addNode({ id: `scene-${phrase.id}`, sourceId: phrase.id, kind: 'phrase', position: { x: sourceX(sentence, phrase.start, phrase.end), y: 0.42 + phrase.level * 0.33, z: -(clause?.depth || 0) * 2.5 }, size: { x: Math.max(0.45, (phrase.end - phrase.start) * 0.18), y: 0.2, z: Math.max(0.48, 1.34 - phrase.level * 0.2) }, color: phraseColors[phrase.kind], labelEn: phrase.labelEn, labelJa: phrase.labelJa, visible: true, selectable: true })
    }
  }
  if (!overviewOnly) {
    for (const token of sentence.tokens) {
      if (focusedClause && !(token.start >= focusedClause.start && token.end <= focusedClause.end)) continue
      const clause = sentence.clauses.filter((candidate) => candidate.start <= token.start && candidate.end >= token.end).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0] || sentence.clauses[0]
      addNode({ id: `scene-${token.id}`, sourceId: token.id, kind: 'token', position: { x: sourceX(sentence, token.start, token.end), y: 1.65, z: -(clause?.depth || 0) * 2.5 }, size: { x: Math.max(0.24, (token.end - token.start) * 0.16), y: 0.13, z: 0.28 }, color: '#d8dee9', labelEn: token.text, labelJa: '原文トークン', visible: true, selectable: true })
    }
  }
  if (layers.operators && !overviewOnly) {
    for (const operator of sentence.verbOperators) {
      const target = nodes.find((node) => node.sourceId === operator.targetId)
      const x = target?.position.x ?? sourceX(sentence, operator.start, operator.end)
      const z = target?.position.z ?? 0
      addNode({ id: `scene-${operator.id}`, sourceId: operator.id, kind: 'operator', position: { x, y: 2.1 + operator.order * 0.36, z }, size: { x: 0.62, y: 0.18, z: 0.5 }, color: operatorColors[operator.kind], labelEn: `${operator.labelEn}: ${operator.value}`, labelJa: `${operator.labelJa}: ${operator.value}`, visible: true, selectable: true })
    }
  }
  const nodeBySource = new Map(nodes.map((node) => [node.sourceId, node]))
  const bridges = layers.relations ? sentence.relations.filter((relation) => relation.pedagogical).flatMap((relation) => {
    const source = nodeBySource.get(relation.sourceId)
    const target = nodeBySource.get(relation.targetId)
    return source && target ? [{ id: `scene-${relation.id}`, sourceId: relation.sourceId, targetId: relation.targetId, start: center(source), end: center(target), color: relation.kind === 'scope' ? '#d8a951' : relation.kind === 'subject' ? '#d97f74' : '#8796a9', kind: relation.kind }] : []
  }) : []
  const positions = nodes.flatMap((node) => [node.position])
  const axis = (key: keyof ScenePosition, mode: 'min' | 'max') => positions.length ? Math[mode](...positions.map((position) => position[key])) : 0
  const selected = new Set([focusedClauseId])
  const visibleLabelIds = nodes.filter((node) => selected.has(node.sourceId) || node.kind === 'operator' || node.kind === 'clause').slice(0, 12).map((node) => node.sourceId)
  return { layoutVersion: LAYOUT_VERSION, sentenceId: sentence.id, bounds: { min: { x: axis('x', 'min') - 1, y: axis('y', 'min') - 0.5, z: axis('z', 'min') - 1 }, max: { x: axis('x', 'max') + 1, y: axis('y', 'max') + 0.5, z: axis('z', 'max') + 1 } }, nodes, bridges, overviewOnly, visibleLabelIds }
}
