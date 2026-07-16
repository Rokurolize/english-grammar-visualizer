import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyzeBlock } from './analyzer'
import GrammarWorkbench from './GrammarWorkbench'
import { buildRuleRegistry } from './rule-registry'

const registry = buildRuleRegistry(Array.from({ length: 395 }, (_, index) => ({ id: `§${index + 1}`, title: `§${index + 1} 文法項目`, titleEn: `§${index + 1} Grammar entry`, chapterId: String(Math.min(24, Math.floor(index * 24 / 395) + 1)) })))
const pair = { id: 'pair-1', en: { id: 'en-1', text: 'The object that staff observed must not be moved.', type: 'paragraph' as const, lineStart: 10, lineEnd: 10 }, ja: { id: 'ja-1', text: '職員が観察した物体を動かしてはならない。', type: 'paragraph' as const, lineStart: 10, lineEnd: 10 }, status: 'aligned' as const, confidence: .9 }

function installFetch(indexState = 'missing') {
  const document = analyzeBlock('example', 'en-1', pair.en.text, 'hash', { registry, hasBlockContext: true, hasArticleContext: true })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.startsWith('/api/grammar/analysis')) return new Response(JSON.stringify({ document, index: { state: indexState, reasonEn: `${indexState} index notice`, reasonJa: `${indexState} 索引通知` }, fallback: true }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    return new Response(JSON.stringify({ entries: [{ id: '§1', title: '§1 文', titleEn: '§1 Sentences', summary: '日本語の解説です。', summaryEn: 'An English explanation.' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
}

describe('GrammarWorkbench', () => {
  beforeEach(() => installFetch())
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('keeps bilingual controls and a synchronized HTML outline when WebGL2 is missing', async () => {
    render(<GrammarWorkbench slug="example" pair={pair} hasJapanese/>)
    expect(await screen.findByText('Overview')).toBeInTheDocument()
    expect(screen.getByText('全体')).toBeInTheDocument()
    expect(screen.getByText(/WebGL2 is unavailable/)).toBeInTheDocument()
    expect(screen.getByText(/同期された構造アウトライン/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Show all 395 rules/ })).toBeInTheDocument()
    expect(screen.getByText('職員が観察した物体を動かしてはならない。')).toBeInTheDocument()
  })

  it('supports keyboard outline navigation and selection synchronization', async () => {
    render(<GrammarWorkbench slug="example" pair={pair} hasJapanese/>)
    const tree = await screen.findByRole('tree', { name: /Grammar structure outline/ })
    const items = within(tree).getAllByRole('treeitem')
    items[0].focus()
    fireEvent.keyDown(items[0], { key: 'ArrowDown' })
    expect(items[1]).toHaveFocus()
    fireEvent.click(items[1])
    expect(items[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('announces stale indexes and keeps live fallback controls available', async () => {
    installFetch('stale')
    render(<GrammarWorkbench slug="example" pair={pair} hasJapanese/>)
    expect(await screen.findByText('Stale index · live fallback')).toBeInTheDocument()
    expect(screen.getByText('索引が古いため代替解析')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /Fit/ })).toBeEnabled())
  })
})
