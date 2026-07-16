export type MarkKind = 'subject' | 'verb' | 'tense' | 'connector' | 'reference' | 'modifier' | 'negation' | 'modal'

export type MarkedToken = {
  text: string
  kind?: MarkKind
  labelEn?: string
  labelJa?: string
}

export type GrammarFinding = {
  id: string
  chapter: number
  nameEn: string
  nameJa: string
  explanationEn: string
  explanationJa: string
  referenceQuery: string
  evidence: string
  tone: 'violet' | 'coral' | 'gold' | 'sage' | 'blue' | 'rose'
}

type Family = Omit<GrammarFinding, 'evidence'> & { patterns: RegExp[] }

const families: Family[] = [
  { id: 'sentence', chapter: 1, nameEn: 'Sentence & clause structure', nameJa: '文と節の構造', explanationEn: 'Clause boundaries show which ideas are asserted, embedded, coordinated, or dependent.', explanationJa: '節の境界を見ると、どの内容が断定され、埋め込まれ、並列され、従属しているかが分かります。', referenceQuery: '文 節', tone: 'violet', patterns: [/[.!?]$/, /\b(?:that|whether|because|although|while|when)\b/i] },
  { id: 'noun', chapter: 2, nameEn: 'Nouns, number & possession', nameJa: '名詞・数・所有格', explanationEn: 'Noun form can distinguish one entity, a class, a substance, or possession.', explanationJa: '名詞の形は、単一の対象、種類、物質、所有関係などを区別します。', referenceQuery: '名詞 数 所有格', tone: 'blue', patterns: [/\b[A-Za-z]+(?:s|es)\b/, /\b[A-Za-z]+['’]s\b/] },
  { id: 'article', chapter: 3, nameEn: 'Articles & reference', nameJa: '冠詞と指示範囲', explanationEn: 'A, an, and the signal whether a referent is introduced, classified, or treated as identifiable.', explanationJa: 'a・an・the は、対象が初出か、種類として示されるか、特定可能かを表します。', referenceQuery: '冠詞 用法', tone: 'gold', patterns: [/\b(?:a|an|the)\b/i] },
  { id: 'pronoun', chapter: 4, nameEn: 'Pronouns & antecedents', nameJa: '代名詞と先行詞', explanationEn: 'Pronouns inherit meaning from an antecedent; translating the wrong referent can reverse agency.', explanationJa: '代名詞は先行詞から意味を受け継ぐため、参照先を誤ると行為者まで逆転することがあります。', referenceQuery: '代名詞 用法', tone: 'violet', patterns: [/\b(?:I|me|you|he|him|she|her|it|we|us|they|them|this|that|these|those|someone|nothing)\b/i] },
  { id: 'interrogative', chapter: 5, nameEn: 'Questions & interrogatives', nameJa: '疑問文と疑問詞', explanationEn: 'Question shape determines what information is missing and whether the question is direct or embedded.', explanationJa: '疑問文の形から、求めている情報と、直接疑問か間接疑問かを判断できます。', referenceQuery: '疑問詞 間接疑問', tone: 'coral', patterns: [/^(?:who|what|which|when|where|why|how)\b/i, /\?$/] },
  { id: 'adjective', chapter: 6, nameEn: 'Adjectives & modification', nameJa: '形容詞と修飾', explanationEn: 'Adjective position identifies the noun or state being described and constrains scope.', explanationJa: '形容詞の位置は、どの名詞や状態を説明しているかを示し、修飾範囲を限定します。', referenceQuery: '形容詞 用法 位置', tone: 'sage', patterns: [/\b(?:anomalous|hostile|dangerous|unknown|direct|normal|possible|unable|active|specific|additional)\b/i, /\b\w+(?:ous|ive|able|ible|al|ful|less)\b/i] },
  { id: 'adverb', chapter: 7, nameEn: 'Adverbs & scope', nameJa: '副詞と作用域', explanationEn: 'An adverb may modify one word or the entire proposition; its scope changes nuance.', explanationJa: '副詞は一語だけでなく命題全体を修飾することがあり、作用域によってニュアンスが変わります。', referenceQuery: '副詞 用法 位置', tone: 'sage', patterns: [/\b\w+ly\b/i, /\b(?:never|always|often|only|even|still|yet|already|extremely)\b/i] },
  { id: 'comparison', chapter: 8, nameEn: 'Comparison & degree', nameJa: '比較と程度', explanationEn: 'Comparatives require a baseline; words such as only, no more, and at least alter that baseline.', explanationJa: '比較表現には基準が必要で、only・no more・at least などがその基準や程度を変えます。', referenceQuery: '比較 構文', tone: 'gold', patterns: [/\b(?:more|less|fewer|most|least|than|as .+ as|at least|no fewer than)\b/i, /\b\w+(?:er|est)\b/i] },
  { id: 'verb', chapter: 9, nameEn: 'Verb meaning & complementation', nameJa: '動詞の意味と補部', explanationEn: 'The main verb determines what participants and complements the clause requires.', explanationJa: '主動詞によって、節に必要な参与者、目的語、補語の種類が決まります。', referenceQuery: '動詞 種類 句動詞', tone: 'coral', patterns: [/\b(?:be|have|do|make|take|keep|remain|become|appear|seem|report|require|contain|move|enter|observe|maintain|consider|instruct)\w*\b/i] },
  { id: 'tense', chapter: 10, nameEn: 'Tense & aspect', nameJa: '時制とアスペクト', explanationEn: 'Tense locates an event, while perfect and progressive aspect show completion, duration, or current relevance.', explanationJa: '時制は出来事を時間上に置き、完了形や進行形は完了・継続・現在との関連を示します。', referenceQuery: '時制 完了形 進行形', tone: 'gold', patterns: [/\b(?:has|have|had)\s+(?:been\s+)?\w+(?:ed|en)\b/i, /\b(?:am|is|are|was|were)\s+\w+ing\b/i, /\b(?:was|were|did|had)\b/i] },
  { id: 'modal', chapter: 11, nameEn: 'Modal force', nameJa: '助動詞の法的・推量的意味', explanationEn: 'Modal verbs encode obligation, permission, ability, probability, or inference rather than simple time.', explanationJa: '助動詞は単なる時間ではなく、義務・許可・能力・可能性・推論を表します。', referenceQuery: '助動詞 用法', tone: 'rose', patterns: [/\b(?:can|could|may|might|must|shall|should|will|would|ought to|need not)\b/i] },
  { id: 'infinitive', chapter: 12, nameEn: 'Infinitives', nameJa: '不定詞', explanationEn: 'An infinitive can express purpose, result, content, or a complement selected by another word.', explanationJa: '不定詞は、目的・結果・内容、または他の語が要求する補部を表します。', referenceQuery: '不定詞 用法', tone: 'blue', patterns: [/\bto\s+(?:be|have|do|[a-z]+)\b/i] },
  { id: 'participle', chapter: 13, nameEn: 'Participles & reduced clauses', nameJa: '分詞と分詞構文', explanationEn: 'Participles compress clauses and may leave their logical subject implicit.', explanationJa: '分詞は節を圧縮し、意味上の主語を明示しないことがあります。', referenceQuery: '分詞 分詞構文', tone: 'sage', patterns: [/\b(?:being|having|given|following|including|based|assigned|located|reported|contained)\b/i] },
  { id: 'gerund', chapter: 14, nameEn: 'Gerunds', nameJa: '動名詞', explanationEn: 'An ing-form used as a noun presents an activity as a concept, requirement, or object.', explanationJa: '名詞として働く ing 形は、行為を概念・要件・目的語として捉えます。', referenceQuery: '動名詞 用法', tone: 'blue', patterns: [/(?:^|\b(?:by|without|before|after|of|for))\s+\w+ing\b/i] },
  { id: 'mood', chapter: 15, nameEn: 'Conditionals & mood', nameJa: '条件文と法', explanationEn: 'Mood separates fact from hypothesis, counterfactuality, wishes, and demanded states.', explanationJa: '法は、事実と仮定、反事実、願望、要求される状態を区別します。', referenceQuery: '法 条件文 仮定法', tone: 'violet', patterns: [/\bif\b/i, /\b(?:wish|were|would have|had .+ would)\b/i] },
  { id: 'voice', chapter: 16, nameEn: 'Active & passive voice', nameJa: '能動態と受動態', explanationEn: 'Voice controls whether the clause foregrounds the actor or the affected entity.', explanationJa: '態によって、行為者と影響を受ける対象のどちらを前面に出すかが変わります。', referenceQuery: '能動態 受動態', tone: 'coral', patterns: [/\b(?:is|are|was|were|be|been|being)\s+(?:\w+ed|known|kept|found|made|seen|taken|given|reported)\b/i] },
  { id: 'conjunction', chapter: 17, nameEn: 'Conjunctions & logical relations', nameJa: '接続詞と論理関係', explanationEn: 'Conjunctions specify cause, contrast, condition, time, and coordination between clauses.', explanationJa: '接続詞は、節どうしの原因・対比・条件・時間・並列関係を示します。', referenceQuery: '接続詞 等位 従位', tone: 'sage', patterns: [/\b(?:and|but|or|nor|because|although|though|while|whereas|unless|until|once|since)\b/i] },
  { id: 'relative', chapter: 18, nameEn: 'Relative clauses', nameJa: '関係詞節', explanationEn: 'A relative clause identifies or adds information about a noun; punctuation can change whether it is restrictive.', explanationJa: '関係詞節は名詞を特定したり補足したりし、句読点によって限定用法か非限定用法かが変わります。', referenceQuery: '関係代名詞 関係副詞', tone: 'violet', patterns: [/\b(?:who|whom|whose|which|that|where|when)\b/i] },
  { id: 'preposition', chapter: 19, nameEn: 'Prepositional relations', nameJa: '前置詞が示す関係', explanationEn: 'Prepositions encode spatial, temporal, causal, instrumental, and institutional relationships.', explanationJa: '前置詞は、空間・時間・原因・手段・制度上の関係を表します。', referenceQuery: '前置詞 意味 用法', tone: 'blue', patterns: [/\b(?:at|by|for|from|in|into|of|on|to|under|with|within|without|through|until|behind|before|after)\b/i] },
  { id: 'agreement', chapter: 20, nameEn: 'Subject verb agreement', nameJa: '主語と動詞の一致', explanationEn: 'Agreement reveals which noun controls the verb even when other nouns intervene.', explanationJa: '一致を見ると、途中に別の名詞があっても、どの名詞が動詞を支配しているか分かります。', referenceQuery: '主語 動詞 一致', tone: 'coral', patterns: [/\b(?:each|every|either|neither|one of|a number of|the number of)\b/i, /\b(?:is|are|has|have)\b/i] },
  { id: 'reported', chapter: 21, nameEn: 'Reported speech & tense sequence', nameJa: '話法と時制の一致', explanationEn: 'Reporting can shift tense, pronouns, and viewpoint while preserving the original proposition.', explanationJa: '話法の転換では、元の命題を保ちながら時制・代名詞・視点が移動することがあります。', referenceQuery: '時制の一致 話法', tone: 'gold', patterns: [/\b(?:said|reported|stated|claimed|asked|told|informed|according to)\b/i] },
  { id: 'negation', chapter: 22, nameEn: 'Negation & negative scope', nameJa: '否定と否定の作用域', explanationEn: 'The position of a negative determines exactly which event, quantity, or possibility is rejected.', explanationJa: '否定語の位置によって、否定される出来事・数量・可能性の範囲が決まります。', referenceQuery: '否定語句 否定構文', tone: 'rose', patterns: [/\b(?:no|not|never|neither|nor|none|cannot|without|hardly|scarcely|barely|seldom|rarely)\b|n't\b/i] },
  { id: 'information', chapter: 23, nameEn: 'Inversion, emphasis & omission', nameJa: '倒置・強調・省略', explanationEn: 'Nonstandard order or omission changes information focus without necessarily changing event time.', explanationJa: '通常と異なる語順や省略は、出来事の時間を変えずに情報の焦点を移します。', referenceQuery: '倒置 省略 強調 挿入', tone: 'violet', patterns: [/^(?:never|rarely|seldom|only|not until|should|had|were)\b/i, /\b(?:do|does|did)\s+[a-z]+\b/i] },
  { id: 'transformation', chapter: 24, nameEn: 'Sentence transformation', nameJa: '文の転換', explanationEn: 'The same proposition can be recast through voice, nominalization, or clause type while shifting emphasis.', explanationJa: '同じ命題でも、態・名詞化・節の種類を変えると、強調点が移動します。', referenceQuery: '文の転換 主語 変換', tone: 'blue', patterns: [/\b(?:due to|because of|result(?:ed)? in|result(?:ed)? from|the fact that)\b/i, /\b\w+(?:tion|ment|ance|ence)\b/i] },
]

const auxiliary = /^(?:am|is|are|was|were|be|been|being|has|have|had|do|does|did)$/i
const modals = /^(?:can|could|may|might|must|shall|should|will|would|ought)$/i
const connectors = /^(?:and|but|or|nor|because|although|though|while|whereas|unless|until|once|since|if|when|where|who|whom|whose|which|that|at|by|for|from|in|into|of|on|to|under|with|within|without|through|behind|before|after)$/i
const references = /^(?:I|me|my|mine|you|your|yours|he|him|his|she|her|hers|it|its|we|us|our|ours|they|them|their|theirs|this|that|these|those|someone|anyone|everyone|nothing)$/i
const negatives = /^(?:no|not|never|neither|nor|none|cannot|without|hardly|scarcely|barely|seldom|rarely|n't)$/i
const articles = /^(?:a|an|the)$/i
const knownVerbs = /^(?:keep|kept|maintain|move|enter|entered|observe|observed|contain|contained|report|reported|require|required|instruct|instructed|remain|remained|become|became|appear|appeared|seem|seemed|make|made|take|took|taken|give|gave|given|find|found|know|known|consider|considered|alert|vacate|vacated|lock|locked|relock|relocked|clean|cleaned|attack|attacked|must)$/i

export const markLabels: Record<MarkKind, { en: string; ja: string }> = {
  subject: { en: 'Subject', ja: '主語' },
  verb: { en: 'Main verb', ja: '主動詞' },
  tense: { en: 'Tense / aspect', ja: '時制・相' },
  connector: { en: 'Relation', ja: '接続関係' },
  reference: { en: 'Reference', ja: '指示・照応' },
  modifier: { en: 'Modifier', ja: '修飾語' },
  negation: { en: 'Negation', ja: '否定' },
  modal: { en: 'Modality', ja: '法性' },
}

export function splitSentences(text: string) {
  try {
    return Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text), (part) => part.segment.trim()).filter((sentence) => sentence.length > 1)
  } catch {
    return text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((sentence) => sentence.trim()).filter(Boolean) || [text]
  }
}

export function markSentence(sentence: string): MarkedToken[] {
  const tokens = sentence.match(/[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:[.,]\d+)?|[^\sA-Za-z\d]/g) || []
  let subjectMarked = false
  return tokens.map((text, index) => {
    let kind: MarkKind | undefined
    if (negatives.test(text) || /n't$/i.test(text)) kind = 'negation'
    else if (modals.test(text)) kind = 'modal'
    else if (auxiliary.test(text)) kind = 'tense'
    else if (connectors.test(text)) kind = 'connector'
    else if (references.test(text)) {
      const beforeVerb = !tokens.slice(0, index).some((token) => auxiliary.test(token) || modals.test(token) || knownVerbs.test(token))
      kind = !subjectMarked && beforeVerb ? 'subject' : 'reference'
      if (kind === 'subject') subjectMarked = true
    } else if (articles.test(text) || /ly$/i.test(text) || /(?:ous|ive|able|ible|al|ful|less)$/i.test(text)) kind = 'modifier'
    else if (knownVerbs.test(text) || /(?:ed|en|ing)$/i.test(text)) kind = 'verb'
    else if (!subjectMarked && /^[A-Z][A-Za-z'-]+$/.test(text) && index < 4) { kind = 'subject'; subjectMarked = true }
    const label = kind ? markLabels[kind] : undefined
    return { text, kind, labelEn: label?.en, labelJa: label?.ja }
  })
}

export function analyzeGrammar(sentence: string): GrammarFinding[] {
  const findings = families.filter((family) => family.patterns.some((pattern) => pattern.test(sentence))).map((family) => {
    const evidence = family.patterns.map((pattern) => sentence.match(pattern)?.[0]).find(Boolean) || sentence.slice(0, 60)
    const { patterns: _patterns, ...finding } = family
    return { ...finding, evidence }
  })
  return findings.length ? findings : [{ id: 'sentence', chapter: 1, nameEn: 'Sentence & clause structure', nameJa: '文と節の構造', explanationEn: 'Begin with the subject, predicate, and the relationships between clauses.', explanationJa: 'まず主語・述部・節どうしの関係を確認します。', referenceQuery: '文 主部 述部', evidence: sentence.slice(0, 60), tone: 'violet' }]
}

export type TranslationCheck = { id: string; level: 'info' | 'review' | 'warning'; titleEn: string; titleJa: string; detailEn: string; detailJa: string }

export function translationChecks(english: string, japanese: string, hasJapanese: boolean): TranslationCheck[] {
  if (!hasJapanese || japanese.includes('コーパスに収録されていません')) return [{ id: 'source-only', level: 'info', titleEn: 'English source only', titleJa: '英語原文のみ', detailEn: 'Grammar analysis is available without a Japanese article translation.', detailJa: '日本語の記事訳がなくても、文法分析は利用できます。' }]
  const checks: TranslationCheck[] = []
  const enNumbers = new Set(english.match(/\d+(?:[.,]\d+)?/g) || [])
  const jaNumbers = new Set(japanese.match(/[0-9０-９]+(?:[.,．][0-9０-９]+)?/g)?.map((value) => value.replace(/[０-９]/g, (digit) => String('０１２３４５６７８９'.indexOf(digit)))) || [])
  const missingNumbers = [...enNumbers].filter((value) => !jaNumbers.has(value))
  if (missingNumbers.length) checks.push({ id: 'numbers', level: 'warning', titleEn: 'Check numeric correspondence', titleJa: '数値の対応を確認', detailEn: `The English span contains ${missingNumbers.join(', ')}, which was not found in the aligned Japanese span.`, detailJa: `英語側の ${missingNumbers.join('、')} が対応する日本語範囲に見つかりません。` })
  const hasEnNegation = /\b(?:no|not|never|none|cannot|without|hardly|scarcely|barely)\b|n't\b/i.test(english)
  const hasJaNegation = /ない|ません|ぬ|ず|なく|不可|禁止|未/.test(japanese)
  if (hasEnNegation !== hasJaNegation) checks.push({ id: 'negation', level: 'warning', titleEn: 'Check negative scope', titleJa: '否定の作用域を確認', detailEn: 'A negative signal appears on only one side of this candidate alignment.', detailJa: '候補対応の片側だけに否定表現が検出されました。' })
  if (/\b(?:must|shall|required|is to be|are to be)\b/i.test(english)) checks.push({ id: 'obligation', level: 'review', titleEn: 'Preserve obligation strength', titleJa: '義務の強さを保持', detailEn: 'Confirm that the Japanese keeps the difference between an obligation, instruction, and recommendation.', detailJa: '義務・指示・推奨の強さが日本語でも保たれているか確認してください。' })
  if (!checks.length) checks.push({ id: 'aligned', level: 'info', titleEn: 'No simple mismatch detected', titleJa: '単純な不一致は未検出', detailEn: 'This is a heuristic check, not proof that the translation is correct.', detailJa: 'これはヒューリスティックな確認であり、翻訳の正確性を保証するものではありません。' })
  return checks
}
