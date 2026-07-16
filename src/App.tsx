import { FormEvent, useEffect, useMemo, useState } from 'react'
import { analyzeGrammar, GrammarFinding, markLabels, markSentence, splitSentences, translationChecks } from './grammar'

type Chapter = { id: string; title: string; titleEn: string }
type Config = { counts: { english: number; japanese: number; paired: number; grammarEntries: number; grammarChapters: number }; chapters: Chapter[]; defaultSlug: string; alignmentNotice: string }
type SearchResult = { slug: string; title: string; tags: string[]; hasJapanese: boolean; context?: string; lineNo?: number }
type TextBlock = { id: string; text: string; type: 'heading' | 'paragraph'; lineStart: number; lineEnd: number }
type ParallelPair = { id: string; en: TextBlock; ja: TextBlock; status: 'aligned' | 'review' | 'missing-ja' | 'unmatched-ja'; confidence: number }
type Article = SearchResult & { blocks: { english: number; japanese: number }; alignment: { aligned: number; total: number; method: string; reviewRequired: boolean }; pairs: ParallelPair[] }
type GrammarEntry = { id: string; title: string; titleEn: string; chapter: string; chapterId: string; section: string; summary: string; summaryEn: string }

const statusCopy = {
  aligned: ['Candidate match', '対応候補'],
  review: ['Review alignment', '対応要確認'],
  'missing-ja': ['English source only', '英語原文のみ'],
  'unmatched-ja': ['Japanese note', '日本語側の追加'],
} as const

function Icon({ name, size = 18 }: { name: 'search' | 'book' | 'spark' | 'arrow' | 'check' | 'layers' | 'external' | 'filter' | 'language' | 'close'; size?: number }) {
  const paths = {
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5v-16Z"/></>,
    spark: <><path d="M12 2l1.2 4.1a4 4 0 0 0 2.7 2.7L20 10l-4.1 1.2a4 4 0 0 0-2.7 2.7L12 18l-1.2-4.1a4 4 0 0 0-2.7-2.7L4 10l4.1-1.2a4 4 0 0 0 2.7-2.7L12 2Z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/></>,
    arrow: <><path d="M5 12h14"/><path d="m14 7 5 5-5 5"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    layers: <><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/></>,
    external: <><path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></>,
    filter: <path d="M4 5h16M7 12h10M10 19h4"/>,
    language: <><path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1"/><path d="m14 22 4-10 4 10M15.5 18h5"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function Bi({ en, ja, inline = false }: { en: string; ja: string; inline?: boolean }) {
  return <span className={`bi-label ${inline ? 'inline' : ''}`}><span>{en}</span><small lang="ja">{ja}</small></span>
}

function Loading({ label = 'Loading material' }: { label?: string }) {
  return <div className="loading-state"><span></span><Bi en={label} ja="資料を読み込んでいます" /></div>
}

function App() {
  const [view, setView] = useState<'reader' | 'grammar'>(() => window.location.hash === '#grammar' ? 'grammar' : 'reader')
  const [config, setConfig] = useState<Config | null>(null)
  const [query, setQuery] = useState('scp-173')
  const [scope, setScope] = useState<'articles' | 'text'>('articles')
  const [translatedOnly, setTranslatedOnly] = useState(false)
  const [results, setResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [article, setArticle] = useState<Article | null>(null)
  const [articleLoading, setArticleLoading] = useState(false)
  const [selectedPairId, setSelectedPairId] = useState('')
  const [sentenceIndex, setSentenceIndex] = useState(0)
  const [showTranslation, setShowTranslation] = useState(true)
  const [visibleBlocks, setVisibleBlocks] = useState(60)
  const [activeFindingId, setActiveFindingId] = useState('')
  const [referenceEntries, setReferenceEntries] = useState<GrammarEntry[]>([])
  const [libraryQuery, setLibraryQuery] = useState('')
  const [libraryChapter, setLibraryChapter] = useState('')
  const [libraryEntries, setLibraryEntries] = useState<GrammarEntry[]>([])
  const [libraryTotal, setLibraryTotal] = useState(0)
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [error, setError] = useState('')

  const changeView = (next: 'reader' | 'grammar') => {
    setView(next)
    window.history.replaceState(null, '', next === 'grammar' ? '#grammar' : '#reader')
  }

  const runSearch = async (event?: FormEvent, nextQuery = query) => {
    event?.preventDefault()
    setSearching(true)
    setError('')
    try {
      const params = new URLSearchParams({ q: nextQuery, scope, limit: '40', translated: String(translatedOnly) })
      const response = await fetch(`/api/corpus/search?${params}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setResults(data.results)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Search failed')
    } finally {
      setSearching(false)
    }
  }

  const loadArticle = async (slug: string) => {
    setArticleLoading(true)
    setError('')
    setVisibleBlocks(60)
    try {
      const response = await fetch(`/api/corpus/article?slug=${encodeURIComponent(slug)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setArticle(data)
      const firstReadable = data.pairs.find((pair: ParallelPair) => pair.en.type === 'paragraph' && !pair.en.id.includes('missing')) || data.pairs[0]
      setSelectedPairId(firstReadable?.id || '')
      setSentenceIndex(0)
      setShowTranslation(data.hasJapanese)
      window.setTimeout(() => document.getElementById('article-reader')?.scrollTo({ top: 0 }), 0)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Article load failed')
    } finally {
      setArticleLoading(false)
    }
  }

  useEffect(() => {
    fetch('/api/config').then(async (response) => {
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setConfig(data)
      setQuery(data.defaultSlug)
      await loadArticle(data.defaultSlug)
      const searchResponse = await fetch(`/api/corpus/search?q=${encodeURIComponent(data.defaultSlug)}&scope=articles&limit=24`)
      const searchData = await searchResponse.json()
      setResults(searchData.results || [])
    }).catch((caught) => setError(caught instanceof Error ? caught.message : 'Material configuration failed'))
  }, [])

  const selectedPair = useMemo(() => article?.pairs.find((pair) => pair.id === selectedPairId) || article?.pairs.find((pair) => pair.en.type === 'paragraph') || article?.pairs[0], [article, selectedPairId])
  const sentences = useMemo(() => selectedPair ? splitSentences(selectedPair.en.text) : [], [selectedPair])
  const sentence = sentences[Math.min(sentenceIndex, Math.max(0, sentences.length - 1))] || ''
  const marked = useMemo(() => markSentence(sentence), [sentence])
  const findings = useMemo(() => analyzeGrammar(sentence), [sentence])
  const activeFinding = findings.find((finding) => finding.id === activeFindingId) || findings[0]
  const checks = useMemo(() => selectedPair ? translationChecks(selectedPair.en.text, selectedPair.ja.text, Boolean(article?.hasJapanese && selectedPair.status !== 'missing-ja')) : [], [selectedPair, article])

  useEffect(() => {
    setSentenceIndex(0)
  }, [selectedPairId])

  useEffect(() => {
    if (!activeFinding) return
    setActiveFindingId(activeFinding.id)
    fetch(`/api/grammar?q=${encodeURIComponent(activeFinding.referenceQuery)}&limit=3`).then((response) => response.json()).then((data) => setReferenceEntries(data.entries || [])).catch(() => setReferenceEntries([]))
  }, [activeFinding?.id, activeFinding?.referenceQuery])

  const searchLibrary = async (event?: FormEvent) => {
    event?.preventDefault()
    setLibraryLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ q: libraryQuery, chapter: libraryChapter, limit: '60' })
      const response = await fetch(`/api/grammar?${params}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setLibraryEntries(data.entries)
      setLibraryTotal(data.total)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Grammar search failed')
    } finally {
      setLibraryLoading(false)
    }
  }

  useEffect(() => {
    if (view === 'grammar' && !libraryEntries.length) void searchLibrary()
  }, [view])

  const selectChapter = (id: string) => {
    setLibraryChapter(id)
    setLibraryLoading(true)
    const params = new URLSearchParams({ q: libraryQuery, chapter: id, limit: '60' })
    fetch(`/api/grammar?${params}`).then((response) => response.json()).then((data) => { setLibraryEntries(data.entries || []); setLibraryTotal(data.total || 0) }).finally(() => setLibraryLoading(false))
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <button className="brand" type="button" onClick={() => changeView('reader')}>
          <span className="brand-mark"><span>(</span><span>·</span><span>)</span></span>
          <span className="brand-copy"><b>clause</b><small>英文法可視化</small></span>
        </button>
        <nav aria-label="Primary navigation / メインナビゲーション">
          <button className={view === 'reader' ? 'active' : ''} onClick={() => changeView('reader')}><Icon name="layers" size={15}/><Bi en="Corpus reader" ja="コーパス読解" inline /></button>
          <button className={view === 'grammar' ? 'active' : ''} onClick={() => changeView('grammar')}><Icon name="book" size={15}/><Bi en="Grammar atlas" ja="文法事典" inline /></button>
        </nav>
        <div className="header-count"><span>{config?.counts.english.toLocaleString() || '…'}</span><Bi en="English pages" ja="英語ページ" /></div>
      </header>

      {error && <div className="error-banner"><Icon name="close" size={15}/><Bi en="Material access error" ja="資料の読み込みエラー" inline /><span>{error}</span><button onClick={() => setError('')} aria-label="Close error / エラーを閉じる"><Icon name="close" size={14}/></button></div>}

      {view === 'reader' ? <main className="reader-page">
        <section className="reader-hero">
          <div className="hero-copy">
            <span className="eyebrow">SCP FOUNDATION LANGUAGE LAB <i></i> SCP財団 英語読解ラボ</span>
            <h1>Read the <em>grammar</em><br />behind the anomaly.</h1>
            <p><span>Explore every English corpus page, expose its structure, and check the nuance before translating.</span><small>英語コーパスの全文を対象に、構造を可視化し、翻訳前にニュアンスを確認します。</small></p>
          </div>
          <div className="coverage-card">
            <div><strong>{config?.counts.grammarEntries || 395}</strong><Bi en="Grammar entries" ja="文法項目" /></div>
            <div><strong>{config?.counts.grammarChapters || 24}</strong><Bi en="Rule chapters" ja="文法章" /></div>
            <div><strong>{config?.counts.paired.toLocaleString() || '…'}</strong><Bi en="JP comparisons" ja="日本語対訳" /></div>
            <p><span className="live-dot"></span><Bi en="Local corpus connected" ja="ローカルコーパス接続中" inline /></p>
          </div>
        </section>

        <section className="search-deck" aria-label="Corpus search / コーパス検索">
          <form onSubmit={runSearch}>
            <Icon name="search" size={20}/>
            <div className="search-input-wrap"><label htmlFor="corpus-query"><Bi en="Find an article or passage" ja="記事・本文を検索" /></label><input id="corpus-query" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="SCP-173, containment, antimemetic…" /></div>
            <select value={scope} onChange={(event) => setScope(event.target.value as 'articles' | 'text')} aria-label="Search scope / 検索範囲"><option value="articles">Titles & tags / 題名・タグ</option><option value="text">Exact source text / 原文全文</option></select>
            <button className="primary-button" disabled={searching} type="submit">{searching ? <span className="mini-loader"></span> : <Icon name="arrow" size={16}/>}<Bi en={searching ? 'Searching' : 'Search'} ja={searching ? '検索中' : '検索'} inline /></button>
          </form>
          <div className="search-options"><label><input type="checkbox" checked={translatedOnly} onChange={(event) => setTranslatedOnly(event.target.checked)}/><span></span><Bi en="Show pages with JP comparison only" ja="日本語対訳がある記事のみ" inline /></label>{scope === 'text' && <p><Icon name="filter" size={13}/><Bi en="Exact text search scans the source corpus and may take several seconds." ja="原文全文検索には数秒かかる場合があります。" inline /></p>}</div>
        </section>

        <section className="corpus-workspace">
          <aside className="result-rail">
            <div className="rail-head"><Bi en="Corpus results" ja="検索結果"/><span>{results.length}</span></div>
            <div className="result-list">
              {searching ? <Loading label="Searching corpus"/> : results.length ? results.map((result) => <button className={article?.slug === result.slug ? 'active' : ''} key={`${result.slug}-${result.lineNo || 0}`} onClick={() => loadArticle(result.slug)}>
                <span className="result-icon">{result.hasJapanese ? 'EN↔JP' : 'EN'}</span>
                <span className="result-copy"><b>{result.title}</b><small>{result.slug}{result.lineNo ? ` · line ${result.lineNo}` : ''}</small>{result.context && <em>{result.context}</em>}</span>
                <Icon name="arrow" size={14}/>
              </button>) : <div className="empty-state"><Icon name="search"/><Bi en="No matching pages" ja="一致するページがありません"/></div>}
            </div>
          </aside>

          <div className="article-stage">
            {articleLoading || !article ? <Loading label="Opening article"/> : <>
              <header className="article-head">
                <div><span className="article-overline">SOURCE TEXT / 英語原文</span><h2>{article.title}</h2><p>{article.slug} · {article.blocks.english} blocks / ブロック</p></div>
                <div className="article-actions">
                  <span className={`translation-state ${article.hasJapanese ? 'available' : ''}`}><Icon name={article.hasJapanese ? 'check' : 'language'} size={14}/><Bi en={article.hasJapanese ? 'JP comparison available' : 'English source only'} ja={article.hasJapanese ? '日本語対訳あり' : '英語原文のみ'} inline /></span>
                  {article.hasJapanese && <button className={showTranslation ? 'active' : ''} onClick={() => setShowTranslation((current) => !current)}><Icon name="language" size={15}/><Bi en="JP comparison" ja="日本語対訳" inline /></button>}
                  <a href={`https://scp-wiki.wikidot.com/${article.slug}`} target="_blank" rel="noreferrer"><Icon name="external" size={15}/><Bi en="Source" ja="原記事" inline /></a>
                </div>
              </header>
              <div className="language-columns"><span><b>EN</b><Bi en="English source" ja="英語原文" inline /></span>{showTranslation && article.hasJapanese && <span><b>JP</b><Bi en="Published comparison" ja="日本語対訳" inline /></span>}</div>
              <div className={`article-reader ${showTranslation && article.hasJapanese ? 'parallel' : ''}`} id="article-reader">
                {article.pairs.slice(0, visibleBlocks).filter((pair) => !pair.en.id.includes('missing')).map((pair) => <button className={`parallel-row ${selectedPair?.id === pair.id ? 'selected' : ''} ${pair.en.type}`} key={pair.id} onClick={() => setSelectedPairId(pair.id)}>
                  <span className="selection-mark"><i></i><small>{pair.en.lineStart}</small></span>
                  <span className="source-block" lang="en">{pair.en.text}</span>
                  {showTranslation && article.hasJapanese && <span className={`translation-block ${pair.status}`} lang="ja"><small>{statusCopy[pair.status][0]} / {statusCopy[pair.status][1]}</small>{pair.ja.text}</span>}
                </button>)}
                {article.pairs.length > visibleBlocks && <button className="load-more" onClick={() => setVisibleBlocks((count) => count + 80)}><Bi en={`Load more source blocks (${article.pairs.length - visibleBlocks} remaining)`} ja={`原文ブロックをさらに表示（残り${article.pairs.length - visibleBlocks}件）`} inline /><Icon name="arrow" size={15}/></button>}
              </div>
              <footer className="article-foot"><p><Icon name="spark" size={14}/><Bi en="Select any paragraph to inspect its grammar below." ja="段落を選択すると、下で文法を詳しく確認できます。" inline /></p>{article.hasJapanese && <p><span className="candidate-dot"></span><Bi en="Parallel blocks are alignment candidates, not verified translation units." ja="対訳ブロックは対応候補であり、検証済みの翻訳単位ではありません。" inline /></p>}</footer>
            </>}
          </div>
        </section>

        {selectedPair && <section className="grammar-lab">
          <header className="lab-head"><div><span className="lab-index">02</span><div><span className="eyebrow">GRAMMAR WORKBENCH / 文法ワークベンチ</span><h2>See what this sentence is doing.<small>この文が何をしているかを見る。</small></h2></div></div><span className="source-location">{article?.slug} · L{selectedPair.en.lineStart}</span></header>
          <div className="sentence-picker"><Bi en="Choose a sentence" ja="分析する文を選択"/>{sentences.map((item, index) => <button className={sentenceIndex === index ? 'active' : ''} onClick={() => setSentenceIndex(index)} key={`${item}-${index}`}>{String(index + 1).padStart(2, '0')}<span>{item}</span></button>)}</div>
          <div className="lab-grid">
            <div className="visualizer-card">
              <div className="card-kicker"><span>01</span><Bi en="Structure map" ja="構造マップ"/><small><Bi en="Hover over a marked word" ja="色付き語に触れて役割を確認"/></small></div>
              <div className="marked-sentence">{marked.map((token, index) => <span className={`marked-token ${token.kind || ''}`} key={`${token.text}-${index}`}>{token.text}{token.kind && <span className="token-tip"><b>{token.labelEn}</b><small>{token.labelJa}</small></span>}</span>)}</div>
              <div className="mark-legend">{Object.entries(markLabels).map(([kind, label]) => <span key={kind}><i className={kind}></i><Bi en={label.en} ja={label.ja} inline /></span>)}</div>
              <div className="grammar-profile">
                <div className="profile-axis"><span><Bi en="FORM" ja="形"/></span><i></i><span><Bi en="MEANING" ja="意味"/></span><i></i><span><Bi en="TRANSLATION" ja="訳"/></span></div>
                <div className="profile-findings">{findings.slice(0, 6).map((finding, index) => <button className={`${finding.tone} ${activeFinding?.id === finding.id ? 'active' : ''}`} key={finding.id} onClick={() => setActiveFindingId(finding.id)} style={{ '--position': `${8 + (index * 84) / Math.max(1, Math.min(findings.length, 6) - 1)}%` } as React.CSSProperties}><span>{finding.nameEn}</span><small>{finding.nameJa}</small></button>)}</div>
              </div>
            </div>

            <aside className="explanation-card">
              <div className={`finding-accent ${activeFinding?.tone}`}></div>
              <span className="card-number">CH.{activeFinding?.chapter}</span>
              <p className="insight-label">GRAMMAR LENS / 文法レンズ</p>
              <h3>{activeFinding?.nameEn}<small>{activeFinding?.nameJa}</small></h3>
              <div className="bilingual-explanation"><p lang="en">{activeFinding?.explanationEn}</p><p lang="ja">{activeFinding?.explanationJa}</p></div>
              <div className="evidence-chip"><Bi en="Detected signal" ja="検出した手掛かり"/><code>{activeFinding?.evidence}</code></div>
              {referenceEntries[0] && <div className="reference-preview"><span><Icon name="book" size={14}/><Bi en="Royal Grammar reference" ja="ロイヤル英文法の参照項目" inline /></span><b>{referenceEntries[0].titleEn}</b><small lang="ja">{referenceEntries[0].title}</small><button onClick={() => { setLibraryQuery(activeFinding?.referenceQuery || ''); changeView('grammar'); window.scrollTo({ top: 0 }) }}><Bi en="Open reference" ja="参照項目を開く" inline /><Icon name="arrow" size={14}/></button></div>}
            </aside>
          </div>

          <div className="review-grid">
            <div className="source-focus"><div className="review-title"><span>03</span><Bi en="Source and optional comparison" ja="原文と任意の対訳"/></div><div className="focus-columns"><blockquote lang="en"><small>EN · SOURCE / 原文</small>{selectedPair.en.text}</blockquote>{article?.hasJapanese && selectedPair.status !== 'missing-ja' ? <blockquote lang="ja"><small>JP · CANDIDATE ALIGNMENT / 対応候補</small>{selectedPair.ja.text}</blockquote> : <div className="no-translation"><Icon name="language"/><Bi en="No Japanese article translation is required. Grammar guidance remains fully bilingual." ja="日本語の記事訳は必須ではありません。文法解説は常に日英併記です。"/></div>}</div></div>
            <div className="translation-audit"><div className="review-title"><span>04</span><Bi en="Nuance checks" ja="ニュアンス確認"/></div>{checks.map((check) => <div className={`check-row ${check.level}`} key={check.id}><i>{check.level === 'warning' ? '!' : check.level === 'review' ? '?' : '✓'}</i><div><b>{check.titleEn}</b><small>{check.titleJa}</small><p>{check.detailEn}</p><p lang="ja">{check.detailJa}</p></div></div>)}</div>
          </div>
        </section>}
      </main> : <main className="atlas-page">
        <section className="atlas-hero"><span className="eyebrow">COMPLETE REFERENCE / 全文法リファレンス</span><h1>The grammar atlas.<small>英文法を、迷わず辿る。</small></h1><p><span>Search all {config?.counts.grammarEntries || 395} entries across {config?.counts.grammarChapters || 24} chapters. Every reference adds an English learning lens beside the original Japanese explanation.</span><small>{config?.counts.grammarChapters || 24}章・{config?.counts.grammarEntries || 395}項目を横断検索し、日本語の原典解説と英語の学習ガイドを並べて表示します。</small></p></section>
        <section className="atlas-search"><form onSubmit={searchLibrary}><Icon name="search"/><div><label htmlFor="grammar-query"><Bi en="Search a rule, form, or meaning" ja="文法・構文・意味を検索"/></label><input id="grammar-query" value={libraryQuery} onChange={(event) => setLibraryQuery(event.target.value)} placeholder="passive voice / 受動態 / §271…"/></div><button className="primary-button"><Bi en="Search atlas" ja="事典を検索" inline/><Icon name="arrow" size={15}/></button></form></section>
        <section className="chapter-strip"><button className={!libraryChapter ? 'active' : ''} onClick={() => selectChapter('')}><strong>ALL</strong><Bi en="All chapters" ja="全章"/></button>{config?.chapters.map((chapter) => <button className={libraryChapter === chapter.id ? 'active' : ''} key={chapter.id} onClick={() => selectChapter(chapter.id)}><strong>{chapter.id.padStart(2, '0')}</strong><Bi en={chapter.titleEn} ja={chapter.title.replace(/^第.+章\s*/, '')}/></button>)}</section>
        <section className="atlas-results"><header><div><span className="lab-index">{libraryChapter ? libraryChapter.padStart(2, '0') : '∞'}</span><Bi en={libraryChapter ? config?.chapters.find((chapter) => chapter.id === libraryChapter)?.titleEn || 'Chapter' : 'All grammar entries'} ja={libraryChapter ? config?.chapters.find((chapter) => chapter.id === libraryChapter)?.title || '文法章' : '全ての文法項目'}/></div><span>{libraryTotal} entries / {libraryTotal}項目</span></header>{libraryLoading ? <Loading label="Searching grammar atlas"/> : <div className="entry-grid">{libraryEntries.map((entry) => <article className="grammar-entry" key={entry.id}><span className="entry-id">{entry.id}</span><p className="entry-chapter">{entry.chapter}<small>{entry.section}</small></p><h2>{entry.titleEn}<small lang="ja">{entry.title}</small></h2><div className="entry-summary"><p lang="en">{entry.summaryEn}</p><p lang="ja">{entry.summary || 'この項目の解説は原典資料を参照してください。'}</p></div><button onClick={() => { setQuery(entry.titleEn.replace(/^§\d+\s*/, '')); changeView('reader'); window.scrollTo({ top: 0 }) }}><Bi en="Find in the corpus" ja="コーパスで用例を探す" inline/><Icon name="arrow" size={14}/></button></article>)}</div>}</section>
      </main>}

      <footer className="site-footer"><div className="brand"><span className="brand-mark"><span>(</span><span>·</span><span>)</span></span><span className="brand-copy"><b>clause</b><small>英文法可視化</small></span></div><p><span>Structure before substitution. Meaning before translation.</span><small>語の置換より構造を。翻訳より先に意味を。</small></p><div><span>EN CORPUS · {config?.counts.english.toLocaleString() || '…'}</span><span>GRAMMAR · {config?.counts.grammarEntries || '…'}</span></div></footer>
    </div>
  )
}

export default App
