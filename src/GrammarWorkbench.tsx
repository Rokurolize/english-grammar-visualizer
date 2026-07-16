import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { GrammarDocument, RuleEvaluation, SentenceAnalysis } from './grammar-model'
import { buildSceneModel, type SceneLayers } from './layout'
import type { CameraCommand } from './GrammarScene'

const GrammarScene = lazy(() => import('./GrammarScene'))

type TextBlock = { id: string; text: string; type: 'heading' | 'paragraph'; lineStart: number; lineEnd: number }
type ParallelPair = { id: string; en: TextBlock; ja: TextBlock; status: 'aligned' | 'review' | 'missing-ja' | 'unmatched-ja'; confidence: number }
type AnalysisResponse = { document: GrammarDocument; index: { state: string; reasonEn: string; reasonJa: string }; fallback: boolean }
type GrammarEntry = { id: string; title: string; titleEn: string; summary: string; summaryEn: string }

function Bi({ en, ja, inline = false }: { en: string; ja: string; inline?: boolean }) {
  return <span className={`bi-label ${inline ? 'inline' : ''}`}><span>{en}</span><small lang="ja">{ja}</small></span>
}

export function supportsWebGL2() {
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2')
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(context)
  } catch {
    return false
  }
}

function statusCopy(status: RuleEvaluation['status']) {
  return ({ matched: ['Matched', '一致'], possible: ['Possible', '可能性'], absent: ['Absent', '該当なし'], insufficient_context: ['Needs context', '文脈不足'] } as const)[status]
}

function AnalysisOutline({ sentence, selectedId, onSelect, label = 'Grammar structure outline / 文法構造アウトライン' }: { sentence: SentenceAnalysis; selectedId: string; onSelect: (id: string) => void; label?: string }) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const items = [
    ...sentence.clauses.map((item) => ({ id: item.id, depth: item.depth, en: item.labelEn, ja: item.labelJa, detail: sentence.text.slice(item.start, item.end) })),
    ...sentence.phrases.map((item) => ({ id: item.id, depth: item.level + 1, en: item.labelEn, ja: item.labelJa, detail: sentence.text.slice(item.start, item.end) })),
    ...sentence.verbOperators.map((item) => ({ id: item.id, depth: 3, en: `${item.labelEn}: ${item.value}`, ja: item.labelJa, detail: sentence.text.slice(item.start, item.end) })),
  ]
  const move = (index: number, delta: number) => buttons.current[Math.max(0, Math.min(items.length - 1, index + delta))]?.focus()
  return <div className="structure-outline" role="tree" aria-label={label}>{items.map((item, index) => <button ref={(element) => { buttons.current[index] = element }} type="button" role="treeitem" aria-level={Math.min(6, item.depth + 1)} aria-selected={selectedId === item.id} className={selectedId === item.id ? 'active' : ''} style={{ paddingInlineStart: `${12 + item.depth * 13}px` }} key={item.id} onClick={() => onSelect(item.id)} onKeyDown={(event) => { if (event.key === 'ArrowDown') { event.preventDefault(); move(index, 1) } else if (event.key === 'ArrowUp') { event.preventDefault(); move(index, -1) } else if (event.key === 'Home') { event.preventDefault(); move(index, -items.length) } else if (event.key === 'End') { event.preventDefault(); move(index, items.length) } }}><span>{item.en}<small lang="ja">{item.ja}</small></span><em>{item.detail}</em></button>)}</div>
}

function SentenceText({ sentence, selectedId, onSelect }: { sentence: SentenceAnalysis; selectedId: string; onSelect: (id: string) => void }) {
  return <p className="complete-sentence" lang="en">{sentence.tokens.map((token) => <button type="button" key={token.id} className={selectedId === token.id ? 'active' : ''} onClick={() => onSelect(token.id)}>{token.text}{token.whitespaceAfter}</button>)}</p>
}

export default function GrammarWorkbench({ slug, pair, hasJapanese }: { slug: string; pair: ParallelPair; hasJapanese: boolean }) {
  const [response, setResponse] = useState<AnalysisResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sentenceIndex, setSentenceIndex] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [focusedClauseId, setFocusedClauseId] = useState('')
  const [layers, setLayers] = useState<SceneLayers>({ phrases: true, relations: true, operators: true, risks: true })
  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({ name: 'overview', serial: 0 })
  const [webglAvailable, setWebglAvailable] = useState(() => supportsWebGL2())
  const [activeRuleId, setActiveRuleId] = useState('')
  const [ruleEntry, setRuleEntry] = useState<GrammarEntry | null>(null)
  const [showAllRules, setShowAllRules] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    setResponse(null)
    setSentenceIndex(0)
    setSelectedId('')
    setFocusedClauseId('')
    fetch(`/api/grammar/analysis?slug=${encodeURIComponent(slug)}&blockId=${encodeURIComponent(pair.en.id)}`, { signal: controller.signal }).then(async (request) => {
      const data = await request.json()
      if (!request.ok) throw new Error(data.error || 'Grammar analysis failed')
      setResponse(data)
    }).catch((caught) => { if (caught.name !== 'AbortError') setError(caught instanceof Error ? caught.message : 'Grammar analysis failed') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [slug, pair.en.id])

  const sentence = response?.document.sentences[Math.min(sentenceIndex, Math.max(0, response.document.sentences.length - 1))]
  useEffect(() => {
    if (!sentence) return
    const firstClause = sentence.clauses[0]?.id || ''
    setSelectedId(firstClause)
    setFocusedClauseId(sentence.tokenCount > 45 ? '' : firstClause)
    setCameraCommand((current) => ({ name: sentence.tokenCount > 45 ? 'overview' : 'fit', serial: current.serial + 1 }))
  }, [sentence?.id])
  const scene = useMemo(() => sentence ? buildSceneModel(sentence, focusedClauseId, layers) : null, [sentence, focusedClauseId, layers])
  const evaluations = sentence?.ruleEvaluations || []
  const visibleEvaluations = showAllRules ? evaluations : evaluations.filter((evaluation) => evaluation.status !== 'absent')
  const activeEvaluation = evaluations.find((evaluation) => evaluation.ruleId === activeRuleId) || visibleEvaluations[0]
  useEffect(() => {
    if (!activeEvaluation) { setRuleEntry(null); return }
    setActiveRuleId(activeEvaluation.ruleId)
    fetch(`/api/grammar?q=${encodeURIComponent(activeEvaluation.referenceId)}&limit=1`).then((request) => request.json()).then((data) => setRuleEntry(data.entries?.[0] || null)).catch(() => setRuleEntry(null))
  }, [activeEvaluation?.ruleId, activeEvaluation?.referenceId])

  const select = (id: string) => {
    setSelectedId(id)
    if (sentence?.clauses.some((clause) => clause.id === id)) setFocusedClauseId(id)
  }
  const camera = (name: CameraCommand['name']) => setCameraCommand((current) => ({ name, serial: current.serial + 1 }))
  const selectedClause = sentence?.clauses.find((clause) => clause.id === selectedId || clause.id === focusedClauseId)
  const state = response?.index.state || response?.document.state

  if (loading) return <section className="grammar-lab grammar-loading"><span className="mini-loader"></span><Bi en="Building the clause landscape" ja="節のランドスケープを構築しています"/></section>
  if (error || !sentence || !scene) return <section className="grammar-lab grammar-empty"><Bi en={error || 'No readable sentence in this block'} ja={error ? '文法分析を読み込めませんでした' : 'このブロックに読み取り可能な文がありません'}/></section>

  return <section className="grammar-lab terrace-lab">
    <header className="lab-head"><div><span className="lab-index">3D</span><div><span className="eyebrow">CLAUSE TERRACE / 節のテラス</span><h2>Follow order, nesting, and scope.<small>語順・包含・作用域をたどる。</small></h2></div></div><span className={`index-state ${state}`}><i></i><Bi en={state === 'indexed' ? 'Precomputed index' : state === 'stale' ? 'Stale index · live fallback' : state === 'incompatible' ? 'Incompatible index · live fallback' : state === 'missing' ? 'Index miss · live fallback' : 'Fallback analysis'} ja={state === 'indexed' ? '事前計算インデックス' : state === 'stale' ? '索引が古いため代替解析' : state === 'incompatible' ? '索引非互換のため代替解析' : state === 'missing' ? '索引未収録のため代替解析' : 'フォールバック解析'} inline/></span></header>
    <div className="analysis-notice"><span>{response?.index.reasonEn || response?.document.stateReasonEn}</span><small lang="ja">{response?.index.reasonJa || response?.document.stateReasonJa}</small></div>
    <div className="sentence-picker"><Bi en="Choose a sentence" ja="分析する文を選択"/>{response?.document.sentences.map((item, index) => <button className={sentenceIndex === index ? 'active' : ''} onClick={() => setSentenceIndex(index)} key={item.id}>{String(index + 1).padStart(2, '0')}<span>{item.text}</span></button>)}</div>
    <SentenceText sentence={sentence} selectedId={selectedId} onSelect={select}/>
    <div className="clause-minimap" aria-label="Clause minimap / 節ミニマップ">{sentence.clauses.map((clause) => <button type="button" key={clause.id} className={focusedClauseId === clause.id ? 'active' : ''} style={{ flexBasis: `${Math.max(12, ((clause.end - clause.start) / sentence.text.length) * 100)}%` }} onClick={() => { setFocusedClauseId(clause.id); setSelectedId(clause.id); camera('clause') }}><span>{clause.labelEn}</span><small lang="ja">{clause.labelJa}</small></button>)}</div>
    <div className="terrace-grid">
      <div className="scene-panel">
        <div className="scene-toolbar">
          <div role="group" aria-label="Guided cameras / ガイドカメラ"><button type="button" onClick={() => camera('overview')}><Bi en="Overview" ja="全体" inline/></button><button type="button" onClick={() => camera('clause')}><Bi en="Clause" ja="節" inline/></button><button type="button" onClick={() => camera('scope')}><Bi en="Scope" ja="作用域" inline/></button></div>
          <div role="group" aria-label="Camera reset and fit / カメラのリセットとフィット"><button type="button" onClick={() => camera('reset')}><Bi en="Reset" ja="戻す" inline/></button><button type="button" onClick={() => camera('fit')}><Bi en="Fit" ja="全景" inline/></button></div>
        </div>
        <div className="scene-breadcrumbs"><span>Sentence / 文</span><i>›</i><span>{selectedClause?.labelEn || 'Structure'} / {selectedClause?.labelJa || '構造'}</span></div>
        <div className="scene-viewport">
          {webglAvailable ? <Suspense fallback={<div className="scene-fallback"><Bi en="Loading the 3D renderer" ja="3Dレンダラーを読み込んでいます"/></div>}><GrammarScene scene={scene} selectedId={selectedId} onSelect={select} cameraCommand={cameraCommand} onContextLost={() => setWebglAvailable(false)}/></Suspense> : <div className="scene-fallback"><Bi en="WebGL2 is unavailable. The synchronized structure outline remains fully usable." ja="WebGL2を利用できません。同期された構造アウトラインはそのまま利用できます。"/><AnalysisOutline sentence={sentence} selectedId={selectedId} onSelect={select} label="Fallback grammar structure outline / 代替文法構造アウトライン"/></div>}
          {scene.overviewOnly && <div className="overview-callout"><Bi en="Long sentence: clause overview is expanded one clause at a time." ja="長文のため、節の全体像から選択した節を一つずつ展開します。"/></div>}
        </div>
        <div className="layer-controls"><Bi en="Layers" ja="レイヤー" inline/>{(Object.keys(layers) as Array<keyof SceneLayers>).map((layer) => <label key={layer}><input type="checkbox" checked={layers[layer]} onChange={() => setLayers((current) => ({ ...current, [layer]: !current[layer] }))}/><span>{({ phrases: 'Phrases / 句', relations: 'Bridges / 関係線', operators: 'Operators / 演算子', risks: 'Review / 確認' } as const)[layer]}</span></label>)}</div>
      </div>
      <aside className="outline-panel"><header><Bi en="Keyboard structure outline" ja="キーボード対応構造一覧"/><small>↑ ↓ Home End</small></header><AnalysisOutline sentence={sentence} selectedId={selectedId} onSelect={select}/></aside>
    </div>
    <div className="rule-workspace">
      <section className="rule-list"><header><Bi en="Royal Grammar evaluations" ja="ロイヤル英文法の判定"/><span>{evaluations.filter((item) => item.status === 'matched').length} matched · {evaluations.filter((item) => item.status === 'possible').length} possible · {evaluations.filter((item) => item.status === 'insufficient_context').length} uncertain</span><button type="button" onClick={() => setShowAllRules((current) => !current)}><Bi en={showAllRules ? 'Hide absent rules' : 'Show all 395 rules'} ja={showAllRules ? '該当なしを隠す' : '395項目をすべて表示'} inline/></button></header><div>{visibleEvaluations.map((evaluation) => { const label = statusCopy(evaluation.status); return <button type="button" className={`${evaluation.status} ${activeEvaluation?.ruleId === evaluation.ruleId ? 'active' : ''}`} key={evaluation.ruleId} onClick={() => { setActiveRuleId(evaluation.ruleId); if (evaluation.targetIds[0]) select(evaluation.targetIds[0]) }}><span>{evaluation.referenceId}<small>{label[0]} / {label[1]}</small></span><meter min="0" max="1" value={evaluation.confidence}/></button> })}</div></section>
      <aside className="rule-detail"><span className={`rule-status ${activeEvaluation?.status}`}>{activeEvaluation && statusCopy(activeEvaluation.status).join(' / ')}</span><h3>{ruleEntry?.titleEn || activeEvaluation?.referenceId}<small lang="ja">{ruleEntry?.title}</small></h3><p>{activeEvaluation?.noteEn}</p><p lang="ja">{activeEvaluation?.noteJa}</p>{ruleEntry && <div className="royal-explanation"><b>Royal Grammar / ロイヤル英文法</b><p>{ruleEntry.summaryEn}</p><p lang="ja">{ruleEntry.summary}</p></div>}</aside>
    </div>
    <div className="risk-grid"><section><Bi en="Ambiguity and confidence notices" ja="曖昧性と信頼度の通知"/>{sentence.ambiguities.length ? sentence.ambiguities.map((ambiguity) => <article key={ambiguity.id}><b>{ambiguity.kind.replaceAll('_', ' ')}</b><p>{ambiguity.noteEn}</p><p lang="ja">{ambiguity.noteJa}</p></article>) : <article><b>No explicit ambiguity beacon / 明示的な曖昧性なし</b><p>This is not proof that the sentence has only one interpretation.</p><p lang="ja">解釈が一つだけであることを保証するものではありません。</p></article>}</section><section><Bi en="Translation review beacons" ja="翻訳確認ビーコン"/>{sentence.translationRisks.length ? sentence.translationRisks.map((risk) => <article key={risk.id}><b>{risk.labelEn}<small lang="ja">{risk.labelJa}</small></b><p>English evidence {risk.evidence.start}–{risk.evidence.end}</p>{risk.japaneseTargetIds.length > 0 && <a href={`#${risk.japaneseTargetIds[0]}`}>Aligned Japanese span / 対応する日本語範囲</a>}</article>) : <article><b>No evidence-linked beacon / 根拠付きビーコンなし</b><p>Review remains a human decision.</p><p lang="ja">最終確認は人が行います。</p></article>}</section></div>
    <div className="source-comparison"><blockquote lang="en"><small>EN · COMPLETE SOURCE / 英語原文</small>{pair.en.text}</blockquote>{hasJapanese && pair.status === 'aligned' ? <blockquote lang="ja" id={pair.ja.id}><small>JP · ALIGNED CANDIDATE / 日本語対応候補</small>{pair.ja.text}</blockquote> : <div><Bi en="No verified Japanese target span is linked. Bilingual guidance remains available." ja="検証済みの日本語対象範囲はリンクされていません。日英併記の解説は利用できます。"/></div>}</div>
  </section>
}
