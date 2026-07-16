import { FormEvent, useMemo, useState } from 'react'

type ViewMode = 'structure' | 'nuance' | 'traps'

type Example = {
  sentence: string
  eyebrow: string
  title: string
  explanation: string
  trap: string
  natural: string
  formula: string
  words: Array<{ text: string; kind?: 'subject' | 'verb' | 'tense' | 'connector'; note?: string }>
  roles: Array<{ label: string; range: string; tone: 'violet' | 'coral' | 'gold' | 'sage' }>
  timeline: { marker: string; label: string; detail: string }
}

const examples: Example[] = [
  {
    sentence: 'I wish I had known about the delay earlier.',
    eyebrow: 'Regret about the past',
    title: 'This wish cannot be fulfilled now.',
    explanation: '“Wish” creates distance from reality. The past perfect “had known” places the missed chance before now, so the speaker is expressing regret, not simply a desire.',
    trap: 'A literal translation may sound like the speaker is still waiting to know. In English, the knowing was only possible in the past.',
    natural: 'If only I had known sooner.',
    formula: 'wish + subject + had + past participle',
    words: [
      { text: 'I', kind: 'subject', note: 'speaker' },
      { text: 'wish', kind: 'verb', note: 'unreal frame' },
      { text: 'I', kind: 'subject', note: 'embedded subject' },
      { text: 'had', kind: 'tense', note: 'past perfect' },
      { text: 'known', kind: 'tense', note: 'missed event' },
      { text: 'about', kind: 'connector', note: 'topic link' },
      { text: 'the' },
      { text: 'delay' },
      { text: 'earlier.' },
    ],
    roles: [
      { label: 'Main clause', range: 'I wish', tone: 'coral' },
      { label: 'Content clause', range: 'I had known about the delay earlier', tone: 'violet' },
      { label: 'Past perfect verb phrase', range: 'had known', tone: 'gold' },
    ],
    timeline: { marker: 'missed chance', label: 'KNOWN', detail: 'The imagined event sits before now, but did not happen.' },
  },
  {
    sentence: 'She has been working here for six years.',
    eyebrow: 'Duration into the present',
    title: 'The work began before now and is still relevant.',
    explanation: 'The present perfect continuous connects an earlier beginning to the present. It emphasizes the ongoing activity and its duration, not only the fact of employment.',
    trap: 'A simple present translation can lose the sense of accumulated time. A simple past can wrongly imply that she no longer works here.',
    natural: 'She started six years ago and still works here.',
    formula: 'has/have + been + verb-ing',
    words: [
      { text: 'She', kind: 'subject', note: 'subject' },
      { text: 'has', kind: 'tense', note: 'present link' },
      { text: 'been', kind: 'tense', note: 'continuity' },
      { text: 'working', kind: 'verb', note: 'ongoing action' },
      { text: 'here' },
      { text: 'for', kind: 'connector', note: 'duration' },
      { text: 'six' },
      { text: 'years.' },
    ],
    roles: [
      { label: 'Subject', range: 'She', tone: 'violet' },
      { label: 'Present perfect continuous', range: 'has been working', tone: 'gold' },
      { label: 'Duration phrase', range: 'for six years', tone: 'sage' },
    ],
    timeline: { marker: 'six years ago', label: 'WORKING', detail: 'The activity stretches from a past starting point through now.' },
  },
  {
    sentence: 'If I were you, I would wait a little longer.',
    eyebrow: 'Hypothetical advice',
    title: 'The speaker imagines your position.',
    explanation: '“Were” marks a situation contrary to fact: the speaker is not you. “Would” gives the imagined result, softening the advice compared with a direct command.',
    trap: 'The past form “were” does not refer to past time here. Translating it as a past event changes the meaning.',
    natural: 'My advice is to wait, but the decision is yours.',
    formula: 'if + past form, would + base verb',
    words: [
      { text: 'If', kind: 'connector', note: 'condition' },
      { text: 'I', kind: 'subject', note: 'speaker' },
      { text: 'were', kind: 'tense', note: 'unreal present' },
      { text: 'you,' },
      { text: 'I', kind: 'subject', note: 'speaker' },
      { text: 'would', kind: 'tense', note: 'imagined result' },
      { text: 'wait', kind: 'verb', note: 'advice' },
      { text: 'a' },
      { text: 'little' },
      { text: 'longer.' },
    ],
    roles: [
      { label: 'If-clause', range: 'If I were you', tone: 'sage' },
      { label: 'Result clause', range: 'I would wait a little longer', tone: 'coral' },
      { label: 'Hypothetical markers', range: 'were · would', tone: 'gold' },
    ],
    timeline: { marker: 'imagined now', label: 'ADVICE', detail: 'Grammar creates distance from reality, not distance in time.' },
  },
]

const genericExample = (sentence: string): Example => {
  const tokens = sentence.trim().split(/\s+/).map((text, index) => ({
    text,
    kind: (index === 0 ? 'subject' : /^(is|are|was|were|be|been|has|have|had|will|would|could|should|might|may)$/i.test(text) ? 'tense' : /^(if|because|although|while|since|for|to)$/i.test(text) ? 'connector' : undefined) as Example['words'][number]['kind'],
    note: index === 0 ? 'likely subject' : undefined,
  }))

  return {
    sentence,
    eyebrow: 'Sentence overview',
    title: 'Start with the relationships between the words.',
    explanation: 'The marked words show likely grammatical anchors. Look at the verb form, connectors, and clause boundaries together before choosing a translation.',
    trap: 'Avoid translating one word at a time. English tense and modality often distribute meaning across several words.',
    natural: 'Compare the full structure with the intended context.',
    formula: 'subject + verb phrase + complement',
    words: tokens,
    roles: [
      { label: 'Likely subject', range: tokens[0]?.text ?? '', tone: 'violet' },
      { label: 'Predicate', range: tokens.slice(1).map((word) => word.text).join(' '), tone: 'coral' },
    ],
    timeline: { marker: 'context', label: 'EVENT', detail: 'Use the verb phrase and surrounding context to locate the event in time.' },
  }
}

function Icon({ name, size = 18 }: { name: 'spark' | 'arrow' | 'book' | 'copy' | 'check' | 'layers' | 'chevron'; size?: number }) {
  const paths: Record<typeof name, React.ReactNode> = {
    spark: <><path d="M12 2l1.2 4.1a4 4 0 0 0 2.7 2.7L20 10l-4.1 1.2a4 4 0 0 0-2.7 2.7L12 18l-1.2-4.1a4 4 0 0 0-2.7-2.7L4 10l4.1-1.2a4 4 0 0 0 2.7-2.7L12 2Z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/></>,
    arrow: <><path d="M5 12h14"/><path d="m14 7 5 5-5 5"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5v-16Z"/></>,
    copy: <><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    layers: <><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function App() {
  const [input, setInput] = useState(examples[0].sentence)
  const [analysis, setAnalysis] = useState<Example>(examples[0])
  const [mode, setMode] = useState<ViewMode>('structure')
  const [copied, setCopied] = useState(false)

  const exactExample = useMemo(() => examples.find((example) => example.sentence.toLowerCase() === input.trim().toLowerCase()), [input])

  const analyze = (event?: FormEvent) => {
    event?.preventDefault()
    if (!input.trim()) return
    setAnalysis(exactExample ?? genericExample(input.trim()))
  }

  const chooseExample = (example: Example) => {
    setInput(example.sentence)
    setAnalysis(example)
  }

  const copySentence = async () => {
    await navigator.clipboard?.writeText(analysis.sentence)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Clause home">
          <span className="brand-mark" aria-hidden="true"><span>(</span><span>·</span><span>)</span></span>
          <span>clause</span>
        </a>
        <nav aria-label="Primary navigation">
          <a href="#analyzer">Analyzer</a>
          <a href="#guide">How it works</a>
          <a href="#guide">Grammar guide</a>
        </nav>
        <button className="library-button" type="button"><Icon name="book" size={16} /> My sentences <span>3</span></button>
      </header>

      <main id="top">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-kicker"><span></span> Grammar, made visible</div>
          <h1 id="hero-title">See what English<br />is <em>really</em> doing.</h1>
          <p>Unpack the structure, time, and hidden nuance in any sentence—before meaning gets lost in translation.</p>
        </section>

        <section className="composer" id="analyzer" aria-label="Sentence analyzer">
          <form onSubmit={analyze}>
            <label htmlFor="sentence-input">Enter an English sentence</label>
            <div className="input-row">
              <input id="sentence-input" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Type or paste a sentence…" autoComplete="off" />
              <button className="analyze-button" type="submit" disabled={!input.trim()}><Icon name="spark" size={17} /> Analyze <Icon name="arrow" size={17} /></button>
            </div>
          </form>
          <div className="try-row">
            <span>Try an example</span>
            {examples.map((example, index) => <button key={example.sentence} type="button" className={analysis.sentence === example.sentence ? 'active' : ''} onClick={() => chooseExample(example)}>{index === 0 ? 'Past regret' : index === 1 ? 'Ongoing action' : 'Hypothetical advice'}</button>)}
          </div>
        </section>

        <section className="workspace" aria-live="polite">
          <div className="workspace-main">
            <div className="workspace-head">
              <div>
                <span className="section-index">01</span>
                <div><p>Sentence map</p><span>Hover over a marked word to see its role</span></div>
              </div>
              <button className="icon-button" onClick={copySentence} type="button" aria-label="Copy sentence"><Icon name={copied ? 'check' : 'copy'} size={17} /></button>
            </div>

            <div className="sentence-map">
              <div className="sentence-words">
                {analysis.words.map((word, index) => (
                  <span key={`${word.text}-${index}`} className={`word ${word.kind ?? ''}`} tabIndex={word.kind ? 0 : undefined}>
                    {word.text}
                    {word.note && <span className="word-tip">{word.note}</span>}
                  </span>
                ))}
              </div>
              <div className="role-brackets">
                {analysis.roles.map((role) => <div className={`role ${role.tone}`} key={`${role.label}-${role.range}`}><span className="role-line"></span><span className="role-label">{role.label}</span><span className="role-range">{role.range}</span></div>)}
              </div>
            </div>

            <div className="legend" aria-label="Grammar color legend">
              <span><i className="subject-dot"></i> Subject</span>
              <span><i className="verb-dot"></i> Main verb</span>
              <span><i className="tense-dot"></i> Tense / aspect</span>
              <span><i className="connector-dot"></i> Connector</span>
            </div>

            <div className="timeline-panel">
              <div className="timeline-copy"><span className="section-index">02</span><div><p>Time & reality</p><span>{analysis.timeline.detail}</span></div></div>
              <div className="timeline-visual">
                <span className="past-label">PAST</span>
                <span className="future-label">FUTURE</span>
                <div className="timeline-line"><span className="event-stem"><i></i><b>{analysis.timeline.marker}</b></span><span className="now-stem"><i></i><b>NOW</b></span></div>
                <div className="event-pill">{analysis.timeline.label}</div>
                <svg className="reality-arc" viewBox="0 0 260 62" preserveAspectRatio="none" aria-hidden="true"><path d="M3 55 C60 3, 175 2, 256 53" /><path d="m246 47 11 6-5-12" /></svg>
                <span className="unreal-label">imagined, not real</span>
              </div>
            </div>
          </div>

          <aside className="insight-panel">
            <div className="mode-tabs" role="tablist" aria-label="Analysis view">
              <button role="tab" aria-selected={mode === 'structure'} onClick={() => setMode('structure')}>Structure</button>
              <button role="tab" aria-selected={mode === 'nuance'} onClick={() => setMode('nuance')}>Nuance</button>
              <button role="tab" aria-selected={mode === 'traps'} onClick={() => setMode('traps')}>Translation traps</button>
            </div>

            <div className="insight-body">
              <div className="insight-number">03</div>
              {mode === 'structure' && <>
                <p className="insight-eyebrow">{analysis.eyebrow}</p>
                <h2>{analysis.title}</h2>
                <p className="insight-explanation">{analysis.explanation}</p>
                <div className="formula"><span>Pattern</span><code>{analysis.formula}</code></div>
              </>}
              {mode === 'nuance' && <>
                <p className="insight-eyebrow">Meaning in context</p>
                <h2>What the speaker means</h2>
                <p className="insight-explanation">{analysis.explanation}</p>
                <blockquote>“{analysis.natural}”</blockquote>
              </>}
              {mode === 'traps' && <>
                <p className="insight-eyebrow">Watch the nuance</p>
                <h2>Don’t translate the tense alone.</h2>
                <p className="insight-explanation">{analysis.trap}</p>
                <div className="trap-note"><span>Better reading</span><p>{analysis.natural}</p></div>
              </>}
            </div>

            <button className="deeper-button" type="button" onClick={() => setMode(mode === 'traps' ? 'structure' : mode === 'structure' ? 'nuance' : 'traps')}><span><Icon name="layers" size={18} /> Go one layer deeper</span><Icon name="chevron" size={17} /></button>
          </aside>
        </section>

        <section className="method" id="guide">
          <div><span className="method-number">1</span><p>Map the clauses</p><small>See which ideas belong together.</small></div>
          <div><span className="method-number">2</span><p>Locate the event</p><small>Place actions in time and reality.</small></div>
          <div><span className="method-number">3</span><p>Read the nuance</p><small>Translate the intention, not just words.</small></div>
        </section>
      </main>

      <footer><p>Clause helps you notice the grammar that dictionaries can’t show.</p><span>Built for curious English learners.</span></footer>
    </div>
  )
}

export default App
