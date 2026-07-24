import { useEffect, useMemo, useRef, useState } from 'react'
import { db, replaceDeck } from './db/database'
import { fetchDeck, getMainSection, loadActiveDeck, normalizeSettings, parseJsonl } from './logic/deck'
import { generateGrid } from './logic/selection'
import { aggregate, bestStreak, currentStreak, deriveCardStats } from './logic/stats'
import type { AppSettings, Attempt, Flashcard, Mastery, PriorityMode, ProgressExport, StudyMode, StudySession } from './types'

type Page = 'home' | 'grid' | 'stats' | 'browser' | 'settings'
const defaultSettings: AppSettings = normalizeSettings()
const feedbackUrl = 'https://tally.so/embed/QKaQ57?alignLeft=1&hideTitle=1&transparentBackground=1&dynamicHeight=1&source=swur-jeopardy&appVersion=1.0.0'

const percent = (value: number) => `${Math.round(value * 100)}%`
const dateLabel = (value?: string) => value ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(new Date(value)) : 'Never'
const modeNames: Record<StudyMode, string> = { standard: 'Standard Grid', focus: 'Focus Session', coverage: 'Coverage Focus', weak: 'Weak Areas', core: 'Core Sprint', incorrect: 'Last Mistakes', mistakes: 'All Mistakes' }

export default function App() {
  const [cards, setCards] = useState<Flashcard[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [settings, setSettings] = useState<AppSettings>(defaultSettings)
  const [active, setActive] = useState<StudySession>()
  const [page, setPage] = useState<Page>('home')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedbackOpen, setFeedbackOpen] = useState(false)

  async function refresh() {
    const [nextAttempts, nextSessions, nextSettings] = await Promise.all([
      db.attempts.orderBy('answeredAt').toArray(), db.sessions.orderBy('createdAt').toArray(), db.settings.get('app'),
    ])
    setAttempts(nextAttempts); setSessions(nextSessions); setSettings(normalizeSettings(nextSettings))
    const unfinished = [...nextSessions].reverse().find((session) => !session.completedAt)
    setActive(unfinished)
  }

  useEffect(() => {
    void (async () => {
      try {
        const storedSettings = normalizeSettings(await db.settings.get('app'))
        const deck = await loadActiveDeck(storedSettings, await db.cards.toArray())
        if (storedSettings.deckSource === 'bundled') await replaceDeck(deck)
        await db.settings.put(storedSettings)
        setCards(deck); await refresh()
      } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not start the app') }
      finally { setLoading(false) }
    })()
  }, [])

  const stats = useMemo(() => deriveCardStats(cards, attempts), [cards, attempts])
  const overall = useMemo(() => aggregate(cards, attempts), [cards, attempts])
  const lastCompleted = [...sessions].reverse().find((session) => session.completedAt)

  async function start(mode: StudyMode, sectionOverride?: string[]) {
    if (active && Object.keys(active.answers).length && !confirm('Replace your unfinished grid? Its answers remain in your statistics.')) return
    if (active) await db.sessions.delete(active.id)
    const session = generateGrid(cards, attempts, stats, lastCompleted, mode, settings.priorityMode, sectionOverride ?? settings.selectedSections)
    if (!session.cardIds.length) { alert(mode === 'incorrect' ? 'There are no incorrect cards in your last completed grid.' : 'No cards match these filters.'); return }
    await db.sessions.put(session); setActive(session); setPage('grid')
  }

  async function answer(card: Flashcard, correct: boolean) {
    if (!active || active.answers[card.id] !== undefined) return
    const attempt: Attempt = { cardId: card.id, sessionId: active.id, correct, answeredAt: new Date().toISOString(), mainSection: getMainSection(card.section), subsection: card.section }
    const answers = { ...active.answers, [card.id]: correct }
    const updated = { ...active, answers, ...(Object.keys(answers).length === active.cardIds.length ? { completedAt: new Date().toISOString() } : {}) }
    await db.transaction('rw', db.attempts, db.sessions, async () => { await db.attempts.add(attempt); await db.sessions.put(updated) })
    setAttempts((value) => [...value, attempt]); setSessions((value) => [...value.filter((session) => session.id !== updated.id), updated]); setActive(updated)
  }

  async function answerFromBrowser(card: Flashcard, correct: boolean) {
    const attempt: Attempt = { cardId: card.id, sessionId: `browser-${crypto.randomUUID()}`, correct, answeredAt: new Date().toISOString(), mainSection: getMainSection(card.section), subsection: card.section }
    const id = await db.attempts.add(attempt)
    setAttempts((value) => [...value, { ...attempt, id }])
  }

  async function saveSettings(next: AppSettings) { const normalized = normalizeSettings(next); await db.settings.put(normalized); setSettings(normalized) }

  async function activateDeck(nextCards: Flashcard[]) {
    const availableIds = new Set(nextCards.map((card) => card.id))
    const unfinished = await db.sessions.filter((session) => !session.completedAt).toArray()
    const incompatibleIds = unfinished.filter((session) => session.cardIds.some((id) => !availableIds.has(id))).map((session) => session.id)
    if (incompatibleIds.length) await db.sessions.bulkDelete(incompatibleIds)
    setCards(nextCards)
    await refresh()
  }

  if (loading) return <Splash text="Preparing your deck…" />
  if (error) return <Splash text={error} error />

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => setPage('home')} aria-label="Go home"><span className="brand-mark">S</span><span>SWuR <b>Jeopardy</b></span></button>
      <nav aria-label="Main navigation">
        <Nav active={page === 'home'} onClick={() => setPage('home')}>Home</Nav>
        <Nav active={page === 'stats'} onClick={() => setPage('stats')}>Statistics</Nav>
        <Nav active={page === 'browser'} onClick={() => setPage('browser')}>Cards</Nav>
        <Nav active={page === 'settings'} onClick={() => setPage('settings')}>Settings</Nav>
      </nav>
      <div className="deck-pill"><i /> {cards.length} cards</div>
    </header>
    <main>
      {page === 'home' && <Home cards={cards} overall={overall} attempts={attempts} sessions={sessions} active={active} onStart={start} onResume={() => setPage('grid')} />}
      {page === 'grid' && active && <Grid session={active} cards={cards} onAnswer={answer} onExit={() => setPage('home')} onNew={() => start(active.selectionMode)} onReview={() => start('incorrect')} onStats={() => setPage('stats')} />}
      {page === 'grid' && !active && <Empty title="No active grid" action="Start studying" onClick={() => setPage('home')} />}
      {page === 'stats' && <Statistics cards={cards} attempts={attempts} sessions={sessions} />}
      {page === 'browser' && <Browser cards={cards} attempts={attempts} stats={stats} onAnswer={answerFromBrowser} />}
      {page === 'settings' && <Settings cards={cards} settings={settings} onSave={saveSettings} onRefresh={refresh} onDeck={activateDeck} />}
    </main>
    <button className="feedback-fab" onClick={() => setFeedbackOpen(true)}>Feedback & questions</button>
    <footer>All progress stays in this browser · SWuR revision deck</footer>
    {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
  </div>
}

function Nav({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) { return <button className={active ? 'active' : ''} onClick={onClick}>{children}</button> }
function Splash({ text, error = false }: { text: string; error?: boolean }) { return <div className="splash"><span className={error ? 'error-icon' : 'loader'}>{error ? '!' : ''}</span><h1>{text}</h1>{error && <p>Check that the deck is available in the public folder, then reload.</p>}</div> }

function FeedbackModal({ onClose }: { onClose: () => void }) {
  useEffect(() => { const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }; window.addEventListener('keydown', closeOnEscape); return () => window.removeEventListener('keydown', closeOnEscape) }, [onClose])
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><article className="feedback-modal" role="dialog" aria-modal="true" aria-labelledby="feedback-title"><header><div><span className="eyebrow">FEEDBACK</span><h2 id="feedback-title">Questions, ideas, or corrections?</h2></div><button onClick={onClose} aria-label="Close feedback form">×</button></header><p className="feedback-privacy">This form is processed by Tally and sent to the SWuR Jeopardy maintainer. Do not include passwords or sensitive personal information.</p><iframe src={feedbackUrl} title="SWuR Jeopardy feedback form" loading="lazy" /></article></div>
}

function Home({ cards, overall, attempts, sessions, active, onStart, onResume }: { cards: Flashcard[]; overall: ReturnType<typeof aggregate>; attempts: Attempt[]; sessions: StudySession[]; active?: StudySession; onStart: (mode: StudyMode, sections?: string[]) => void; onResume: () => void }) {
  const [focusOpen, setFocusOpen] = useState(false)
  const completed = sessions.filter((session) => session.completedAt).length
  const recent = attempts.slice(-25), recentCorrect = recent.filter((attempt) => attempt.correct).length
  return <div className="page home-page">
    <section className="hero">
      <div><span className="eyebrow">SPORTWIRTSCHAFT & RECHT</span><h1>Turn revision into<br/><em>retrieval.</em></h1><p>Twenty-five questions. Five topics. A smarter board each time—weighted toward what you need to remember.</p></div>
      <div className="hero-orbit" aria-hidden="true"><div className="orbit-card o1">§</div><div className="orbit-card o2">✓</div><div className="orbit-card o3">?</div><span>{overall.unique}<small>seen</small></span></div>
    </section>
    <section className="metric-row">
      <Metric value={percent(overall.accuracy)} label="Overall accuracy" detail={`${overall.attempts} attempts`} tone="gold" />
      <Metric value={percent(overall.coverage)} label="Deck coverage" detail={`${overall.unique} unique cards`} tone="blue" />
      <Metric value={String(currentStreak(attempts))} label="Current streak" detail={`Best: ${bestStreak(attempts)}`} tone="green" />
      <Metric value={recent.length ? percent(recentCorrect / recent.length) : '—'} label="Recent form" detail={`Last ${recent.length || 25} attempts`} tone="purple" />
    </section>
    {active && !active.completedAt && <button className="resume-banner" onClick={onResume}><span><b>Grid in progress</b><small>{Object.keys(active.answers).length} of {active.cardIds.length} completed</small></span><strong>Resume →</strong></button>}
    <section className="study-section"><div className="section-heading"><div><span className="eyebrow">CHOOSE YOUR SESSION</span><h2>Ready for another round?</h2></div><span>{completed} grids completed</span></div>
      <div className="mode-grid">
        <Mode icon="▦" title="Standard Grid" desc="Five varied topics, balanced toward weak and unseen material." meta="25 cards · 5 topics" featured onClick={() => onStart('standard')} />
        <Mode icon="◎" title="Focus Session" desc="Choose the main sections you want to revise in this session." meta="Your chosen sections" onClick={() => setFocusOpen(true)} />
        <Mode icon="⌁" title="Weak Areas" desc="Focus the board on topics and cards that need the most work." meta="Adaptive selection" onClick={() => onStart('weak')} />
        <Mode icon="◆" title="Core Sprint" desc="A concentrated round using only essential core cards." meta="Core cards only" onClick={() => onStart('core')} />
        <Mode icon="↺" title="Last Mistakes" desc="Retry every card missed in your previous completed grid." meta="Focused review" onClick={() => onStart('incorrect')} />
        <Mode icon="×" title="All Mistakes" desc="Draw from every unique card you have ever marked incorrect." meta="Full mistake history" onClick={() => onStart('mistakes')} />
      </div>
    </section>
    {focusOpen && <FocusModal cards={cards} onClose={() => setFocusOpen(false)} onStart={(mode, sections) => { setFocusOpen(false); onStart(mode, sections) }} />}
  </div>
}

function Metric({ value, label, detail, tone }: { value: string; label: string; detail: string; tone: string }) { return <article className={`metric ${tone}`}><span className="metric-value">{value}</span><div><b>{label}</b><small>{detail}</small></div></article> }
function Mode({ icon, title, desc, meta, onClick, featured = false }: { icon: string; title: string; desc: string; meta: string; onClick: () => void; featured?: boolean }) { return <button className={`mode-card ${featured ? 'featured' : ''}`} onClick={onClick}><span className="mode-icon">{icon}</span><span><b>{title}</b><small>{desc}</small><i>{meta}</i></span><strong>→</strong></button> }

function FocusModal({ cards, onClose, onStart }: { cards: Flashcard[]; onClose: () => void; onStart: (mode: 'focus' | 'coverage' | 'weak', sections: string[]) => void }) {
  const mains = [...new Set(cards.map((card) => getMainSection(card.section)))].sort((a, b) => Number(a) - Number(b))
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const toggle = (section: string) => setSelected((current) => { const next = new Set(current); next.has(section) ? next.delete(section) : next.add(section); return next })
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><article className="focus-modal" role="dialog" aria-modal="true" aria-labelledby="focus-title"><header><div><span className="eyebrow">FOCUS SESSION</span><h2 id="focus-title">What are you revising today?</h2><p>Select one or more main sections, then choose balanced revision, weak material, or broader deck coverage.</p></div><button onClick={onClose} aria-label="Close">×</button></header><div className="focus-sections">{mains.map((section) => { const count = cards.filter((card) => getMainSection(card.section) === section).length; return <button key={section} className={selected.has(section) ? 'active' : ''} onClick={() => toggle(section)}><b>§ {section}</b><small>{count} cards</small><span>{selected.has(section) ? '✓' : '+'}</span></button> })}</div><footer><span>{selected.size ? `${selected.size} section${selected.size === 1 ? '' : 's'} selected` : 'Choose at least one section'}</span><div className="focus-actions"><button className="secondary" disabled={!selected.size} onClick={() => onStart('weak', [...selected])}>Weak Areas</button><button className="secondary coverage-button" disabled={!selected.size} onClick={() => onStart('coverage', [...selected])}>Least Attempted</button><button className="primary" disabled={!selected.size} onClick={() => onStart('focus', [...selected])}>Balanced →</button></div></footer></article></div>
}

function Grid({ session, cards, onAnswer, onExit, onNew, onReview, onStats }: { session: StudySession; cards: Flashcard[]; onAnswer: (card: Flashcard, correct: boolean) => void; onExit: () => void; onNew: () => void; onReview: () => void; onStats: () => void }) {
  const [selected, setSelected] = useState<Flashcard>()
  const answered = Object.keys(session.answers).length, correct = Object.values(session.answers).filter(Boolean).length
  const complete = answered === session.cardIds.length
  const byId = new Map(cards.map((card) => [card.id, card]))
  const resultSections = session.columns.map((column) => ({ section: column.section, correct: column.cardIds.filter((id) => session.answers[id]).length, total: column.cardIds.length })).sort((a, b) => b.correct / b.total - a.correct / a.total)
  if (complete) return <div className="page completion"><span className="completion-mark">✓</span><span className="eyebrow">GRID COMPLETE</span><h1>{percent(correct / answered)} accuracy</h1><p>You answered {correct} correctly and {answered - correct} incorrectly.</p><div className="completion-stats"><Metric value={String(correct)} label="Correct" detail="Well recalled" tone="green"/><Metric value={String(answered - correct)} label="Incorrect" detail="Ready to review" tone="gold"/><Metric value={resultSections[0]?.section ?? '—'} label="Strongest" detail={resultSections[0] ? `${resultSections[0].correct}/${resultSections[0].total}` : ''} tone="blue"/><Metric value={resultSections.at(-1)?.section ?? '—'} label="Weakest" detail={resultSections.at(-1) ? `${resultSections.at(-1)!.correct}/${resultSections.at(-1)!.total}` : ''} tone="purple"/></div><div className="button-row"><button className="primary" onClick={onNew}>Generate New Grid</button>{correct < answered && <button className="secondary" onClick={onReview}>Review Incorrect</button>}<button className="ghost" onClick={onStats}>View Statistics</button></div></div>
  return <div className="page grid-page">
    <section className="grid-head"><div><button className="back-link" onClick={onExit}>← Leave grid</button><span className="eyebrow">{modeNames[session.selectionMode]}</span><h1>Your revision board</h1></div><div className="live-stats"><span><b>{answered}</b> / {session.cardIds.length}<small>Completed</small></span><span className="correct"><b>{correct}</b><small>Correct</small></span><span className="incorrect"><b>{answered - correct}</b><small>Incorrect</small></span></div></section>
    <div className="progress"><i style={{ width: `${answered / session.cardIds.length * 100}%` }} /></div>
    <section className="board" style={{ '--columns': session.columns.length } as React.CSSProperties}>
      {session.columns.map((column, columnIndex) => { const first = byId.get(column.cardIds[0]); return <article className="board-column" key={`${column.section}-${columnIndex}`}><header><span>{column.section}</span><div><b>{first?.chapter.replace(/^§\s*\S+\s*/, '') || 'Chapter-wide'}</b><small>{column.cardIds.length} questions</small></div></header><div>{column.cardIds.map((id, index) => { const card = byId.get(id)!; const state = session.answers[id]; return <button key={id} className={`tile ${state === true ? 'right' : state === false ? 'wrong' : ''}`} onClick={() => setSelected(card)}><span>{state === true ? '✓' : state === false ? '×' : index + 1}</span><small>{state === undefined ? card.type : state ? 'Correct' : 'Incorrect'}</small></button> })}</div></article> })}
    </section>
    <p className="board-hint">Select any tile to reveal its question · Completed tiles remain available for review</p>
    {selected && <CardModal card={selected} previous={session.answers[selected.id]} onClose={() => setSelected(undefined)} onAnswer={(correctValue) => { onAnswer(selected, correctValue); setSelected(undefined) }} />}
  </div>
}

function CardModal({ card, previous, onClose, onAnswer }: { card: Flashcard; previous?: boolean; onClose: () => void; onAnswer: (correct: boolean) => void }) {
  const [revealed, setRevealed] = useState(previous !== undefined)
  useEffect(() => { const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); if (event.code === 'Space') { event.preventDefault(); setRevealed(true) } if (revealed && previous === undefined && ['1', 'y', 'Y'].includes(event.key)) onAnswer(true); if (revealed && previous === undefined && ['2', 'n', 'N'].includes(event.key)) onAnswer(false) }; window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler) }, [revealed, previous, onClose, onAnswer])
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><article className="card-modal" role="dialog" aria-modal="true" aria-labelledby="card-question"><header><div><span className="section-chip">§ {card.section}</span><span className="priority-chip">{card.priority}</span><span className="type-chip">{card.type}</span></div><button onClick={onClose} aria-label="Close">×</button></header><div className="question"><span className="eyebrow">QUESTION</span><h2 id="card-question">{card.front}</h2></div>{revealed ? <div className="answer"><span className="eyebrow">ANSWER</span><p>{card.back}</p><small>{card.source}</small></div> : <button className="reveal" onClick={() => setRevealed(true)}>Reveal Answer <kbd>Space</kbd></button>}{revealed && previous === undefined && <div className="self-grade"><p>How did you do?</p><button className="incorrect-button" onClick={() => onAnswer(false)}>× Incorrect <kbd>2 / N</kbd></button><button className="correct-button" onClick={() => onAnswer(true)}>✓ Correct <kbd>1 / Y</kbd></button></div>}{previous !== undefined && <div className={`previous-result ${previous ? 'right' : 'wrong'}`}>Previously marked {previous ? 'correct' : 'incorrect'}</div>}</article></div>
}

function Statistics({ cards, attempts, sessions }: { cards: Flashcard[]; attempts: Attempt[]; sessions: StudySession[] }) {
  const overall = aggregate(cards, attempts), recent25 = aggregate(cards, attempts.slice(-25)), recent100 = aggregate(cards, attempts.slice(-100))
  const sections = [...new Set(cards.map((card) => getMainSection(card.section)))].sort((a, b) => Number(a) - Number(b)).map((section) => { const sectionCards = cards.filter((card) => getMainSection(card.section) === section); return { section, ...aggregate(sectionCards, attempts.filter((attempt) => attempt.mainSection === section)), cards: sectionCards.length } })
  const subsections = [...new Set(cards.map((card) => card.section))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((subsection) => { const subsectionCards = cards.filter((card) => card.section === subsection); return { subsection, ...aggregate(subsectionCards, attempts.filter((attempt) => attempt.subsection === subsection)), cards: subsectionCards.length } })
  const cardStats = deriveCardStats(cards, attempts)
  const missed = cards.map((card) => ({ card, stat: cardStats.get(card.id)! })).filter(({ stat }) => stat.attempts).sort((a, b) => b.stat.weaknessScore - a.stat.weaknessScore).slice(0, 6)
  return <div className="page content-page"><PageTitle eyebrow="YOUR PROGRESS" title="Statistics" subtitle="A clear view of coverage, recall, and what to revisit next." />
    <section className="metric-row"><Metric value={percent(overall.accuracy)} label="Overall accuracy" detail={`${overall.attempts} total attempts`} tone="gold"/><Metric value={String(overall.unique)} label="Unique cards" detail={`${percent(overall.coverage)} deck coverage`} tone="blue"/><Metric value={String(sessions.filter((session) => session.completedAt).length)} label="Grids completed" detail={`${currentStreak(attempts)} current streak`} tone="green"/><Metric value={percent(recent25.accuracy)} label="Recent accuracy" detail={`${percent(recent100.accuracy)} over last 100`} tone="purple"/></section>
    <div className="two-column"><section className="panel"><div className="panel-title"><h2>Performance by main section</h2><span>Coverage & accuracy</span></div><div className="section-table"><div className="table-head"><span>Section</span><span>Attempts</span><span>Coverage</span><span>Accuracy</span></div>{sections.map((row) => <div className="table-row" key={row.section}><b>§ {row.section}</b><span>{row.attempts}</span><Bar value={row.coverage} tone="blue"/><Bar value={row.accuracy} tone={row.accuracy >= .75 ? 'green' : row.attempts ? 'gold' : 'muted'} /></div>)}</div></section>
      <section className="panel"><div className="panel-title"><h2>Cards to revisit</h2><span>Highest weakness score</span></div><div className="weak-list">{missed.length ? missed.map(({ card, stat }) => <article key={card.id}><span className={`mastery ${stat.mastery}`}>{stat.mastery}</span><div><b>{card.front}</b><small>§ {card.section} · {stat.incorrect} missed · {percent(stat.accuracy)}</small></div></article>) : <EmptyInline text="Answer some cards to reveal weak areas." />}</div></section></div>
    <section className="panel subsection-panel"><div className="panel-title"><h2>Performance by subsection</h2><span>{subsections.length} subsections · Coverage & accuracy</span></div><div className="section-table subsection-table"><div className="table-head"><span>Subsection</span><span>Attempts</span><span>Coverage</span><span>Accuracy</span></div>{subsections.map((row) => <div className="table-row" key={row.subsection}><b>§ {row.subsection}</b><span>{row.attempts}</span><Bar value={row.coverage} tone="blue"/><Bar value={row.accuracy} tone={row.accuracy >= .75 ? 'green' : row.attempts ? 'gold' : 'muted'} /></div>)}</div></section>
  </div>
}

function Bar({ value, tone }: { value: number; tone: string }) { return <span className="bar-cell"><i><em className={tone} style={{ width: `${value * 100}%` }} /></i><small>{percent(value)}</small></span> }

function Browser({ cards, attempts, stats, onAnswer }: { cards: Flashcard[]; attempts: Attempt[]; stats: ReturnType<typeof deriveCardStats>; onAnswer: (card: Flashcard, correct: boolean) => void }) {
  const [query, setQuery] = useState(''), [mainSection, setMainSection] = useState('all'), [subsection, setSubsection] = useState('all'), [priority, setPriority] = useState('all'), [type, setType] = useState('all'), [tag, setTag] = useState('all'), [mastery, setMastery] = useState<Mastery | 'all'>('all'), [sort, setSort] = useState('id'), [selected, setSelected] = useState<Flashcard>(), [attempting, setAttempting] = useState<Flashcard>()
  const mainSections = [...new Set(cards.map((card) => getMainSection(card.section)))].sort((a, b) => Number(a) - Number(b))
  const subsections = [...new Set(cards.filter((card) => mainSection === 'all' || getMainSection(card.section) === mainSection).map((card) => card.section))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), types = [...new Set(cards.map((card) => card.type))].sort(), tags = [...new Set(cards.flatMap((card) => card.tags))].sort()
  const chooseMainSection = (value: string) => { setMainSection(value); setSubsection('all') }
  const filtered = cards.filter((card) => { const stat = stats.get(card.id)!; const haystack = `${card.front} ${card.back} ${card.tags.join(' ')}`.toLowerCase(); return (!query || haystack.includes(query.toLowerCase())) && (mainSection === 'all' || getMainSection(card.section) === mainSection) && (subsection === 'all' || card.section === subsection) && (priority === 'all' || card.priority === priority) && (type === 'all' || card.type === type) && (tag === 'all' || card.tags.includes(tag)) && (mastery === 'all' || stat.mastery === mastery) }).sort((a, b) => { const sa = stats.get(a.id)!, sb = stats.get(b.id)!; if (sort === 'weak') return sb.weaknessScore - sa.weaknessScore; if (sort === 'strong') return sa.weaknessScore - sb.weaknessScore; if (sort === 'attempted') return sb.attempts - sa.attempts; if (sort === 'unseen') return sa.attempts - sb.attempts; if (sort === 'review') return (sa.lastReviewedAt ?? '').localeCompare(sb.lastReviewedAt ?? ''); return a.id.localeCompare(b.id, undefined, { numeric: true }) })
  return <div className="page content-page">
    <PageTitle eyebrow="EXPLORE THE DECK" title="Card Browser" subtitle={`Search, inspect, and attempt all ${cards.length} cards in the master deck.`}/>
    <section className="filters browser-filters">
      <label className="search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search questions, answers, or tags…"/></label>
      <Select value={mainSection} onChange={chooseMainSection} label="Main section" values={mainSections}/><Select value={subsection} onChange={setSubsection} label="Subsection" values={subsections}/><Select value={priority} onChange={setPriority} label="Priority" values={['core', 'detail']}/><Select value={type} onChange={setType} label="Type" values={types}/><Select value={tag} onChange={setTag} label="Tag" values={tags}/><Select value={mastery} onChange={(v) => setMastery(v as Mastery | 'all')} label="Mastery" values={['unseen','weak','learning','reliable','mastered']}/><Select value={sort} onChange={setSort} label="Sort" allLabel="Card ID" values={['weak','strong','attempted','unseen','review']} labels={['Weakest','Strongest','Most attempted','Least attempted','Longest since review']}/>
    </section>
    <p className="result-count">Showing <b>{filtered.length}</b> cards</p>
    <section className="card-table"><div className="card-table-head"><span>ID</span><span>Section</span><span>Question</span><span>Priority</span><span>Attempts</span><span>Accuracy</span><span>Mastery</span><span>Study</span></div>{filtered.slice(0, 150).map((card) => { const stat = stats.get(card.id)!; return <div className="card-table-row" role="button" tabIndex={0} key={card.id} onClick={() => setSelected(card)} onKeyDown={(event) => { if (event.key === 'Enter') setSelected(card) }}><code>{card.id}</code><b>§ {card.section}</b><span>{card.front}</span><i className={`priority ${card.priority}`}>{card.priority}</i><span>{stat.attempts}</span><span>{stat.attempts ? percent(stat.accuracy) : '—'}</span><i className={`mastery ${stat.mastery}`}>{stat.mastery}</i><button className="attempt-card-button" onClick={(event) => { event.stopPropagation(); setAttempting(card) }}>Attempt</button></div>})}</section>
    {filtered.length > 150 && <p className="limit-note">Refine your filters to view results beyond the first 150.</p>}
    {selected && <CardDetail card={selected} attempts={attempts.filter((attempt) => attempt.cardId === selected.id)} stat={stats.get(selected.id)!} onClose={() => setSelected(undefined)} onAttempt={() => { setSelected(undefined); setAttempting(selected) }}/>}
    {attempting && <CardModal card={attempting} onClose={() => setAttempting(undefined)} onAnswer={(correct) => { onAnswer(attempting, correct); setAttempting(undefined) }}/>}
  </div>
}

function Select({ value, onChange, label, values, labels, allLabel = 'All' }: { value: string; onChange: (v: string) => void; label: string; values: string[]; labels?: string[]; allLabel?: string }) { return <label className="select-label"><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}><option value="all">{allLabel}</option>{values.map((item, index) => <option key={item} value={item}>{labels?.[index] ?? item}</option>)}</select></label> }
function CardDetail({ card, attempts, stat, onClose, onAttempt }: { card: Flashcard; attempts: Attempt[]; stat: ReturnType<typeof deriveCardStats> extends Map<string, infer S> ? S : never; onClose: () => void; onAttempt: () => void }) {
  const history = [...attempts].sort((a, b) => b.answeredAt.localeCompare(a.answeredAt))
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><article className="card-modal detail-modal"><header><div><span className="section-chip">§ {card.section}</span><span className="priority-chip">{card.priority}</span><span className="type-chip">{card.type}</span></div><button onClick={onClose} aria-label="Close">×</button></header><h2>{card.front}</h2><div className="answer"><span className="eyebrow">ANSWER</span><p>{card.back}</p></div><div className="detail-stats"><span><b>{stat.attempts}</b><small>Attempts</small></span><span><b>{stat.attempts ? percent(stat.accuracy) : '—'}</b><small>Accuracy</small></span><span><b className={`mastery ${stat.mastery}`}>{stat.mastery}</b><small>Mastery</small></span><span><b>{dateLabel(stat.lastReviewedAt)}</b><small>Last reviewed</small></span></div><section className="attempt-history"><h3>Attempt history</h3>{history.length ? history.map((attempt) => <div key={`${attempt.id ?? attempt.sessionId}-${attempt.answeredAt}`}><span className={attempt.correct ? 'right' : 'wrong'}>{attempt.correct ? '✓ Correct' : '× Incorrect'}</span><time dateTime={attempt.answeredAt}>{new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(attempt.answeredAt))}</time></div>) : <p>No attempts yet.</p>}</section><div className="detail-actions"><p className="source">Source: {card.source} · Tags: {card.tags.join(', ')}</p><button className="primary" onClick={onAttempt}>Attempt this card</button></div></article></div>
}

function Settings({ cards, settings, onSave, onRefresh, onDeck }: { cards: Flashcard[]; settings: AppSettings; onSave: (value: AppSettings) => Promise<void>; onRefresh: () => Promise<void>; onDeck: (cards: Flashcard[]) => Promise<void> }) {
  const importRef = useRef<HTMLInputElement>(null), progressRef = useRef<HTMLInputElement>(null)
  const mains = [...new Set(cards.map((card) => getMainSection(card.section)))].sort((a, b) => Number(a) - Number(b))
  async function exportProgress() { const data: ProgressExport = { version: 1, exportedAt: new Date().toISOString(), attempts: await db.attempts.toArray(), sessions: await db.sessions.toArray(), settings: normalizeSettings(await db.settings.get('app')) }; download(JSON.stringify(data, null, 2), `swur-progress-${new Date().toISOString().slice(0,10)}.json`, 'application/json') }
  async function importProgress(file?: File) { if (!file) return; try { const data = JSON.parse(await file.text()) as ProgressExport; if (data.version !== 1 || !Array.isArray(data.attempts) || !Array.isArray(data.sessions)) throw new Error('Unsupported progress file'); const importedSettings = normalizeSettings(data.settings); importedSettings.deckSource = settings.deckSource; await db.transaction('rw', db.attempts, db.sessions, db.settings, async () => { await db.attempts.clear(); await db.sessions.clear(); await db.attempts.bulkAdd(data.attempts.map(({ id: _id, ...attempt }) => attempt)); await db.sessions.bulkPut(data.sessions); await db.settings.put(importedSettings) }); await onRefresh(); alert('Progress imported successfully. Attempts remain linked to cards by their stable IDs.') } catch (e) { alert(e instanceof Error ? e.message : 'Could not import progress') } }
  async function importDeck(file?: File) { if (!file) return; try { const deck = parseJsonl(await file.text()); await replaceDeck(deck); await onSave({ ...settings, deckSource: 'imported' }); await onDeck(deck); alert(`${deck.length} cards imported and saved in this browser. Existing progress for matching card IDs was preserved.`) } catch (e) { alert(e instanceof Error ? e.message : 'Could not import deck') } finally { if (importRef.current) importRef.current.value = '' } }
  async function restoreBundledDeck() { if (!confirm('Restore the bundled SWuR deck? Your attempt history and other progress will be preserved.')) return; try { const deck = await fetchDeck(); await replaceDeck(deck); await onSave({ ...settings, deckSource: 'bundled' }); await onDeck(deck); alert(`Bundled SWuR deck restored with ${deck.length} cards. Existing progress for matching card IDs was preserved.`) } catch (e) { alert(e instanceof Error ? e.message : 'Could not restore the bundled deck') } }
  async function reset(kind: 'sessions' | 'all') { const message = kind === 'all' ? 'Delete all attempts and session progress? This cannot be undone.' : 'Delete session history? Attempt statistics will be preserved.'; if (!confirm(message)) return; if (kind === 'all') await db.attempts.clear(); await db.sessions.clear(); await onRefresh() }
  const selected = new Set(settings.selectedSections)
  return <div className="page content-page settings-page"><PageTitle eyebrow="LOCAL PREFERENCES" title="Settings & data" subtitle="Control selection, back up progress, or update the source deck."/><aside className="local-data-notice"><b>Stored only in this browser</b><span>Your active deck, attempts, sessions, and preferences stay in this browser's IndexedDB. They are not uploaded anywhere. Export progress to move it to another browser or device.</span></aside><div className="settings-grid"><section className="panel"><h2>Card mix</h2><p>Choose how strongly core cards are favoured in standard grids.</p><div className="segmented">{([['core','Core only'],['mostly-core','Mostly core'],['equal','Core + detail']] as [PriorityMode,string][]).map(([value,label]) => <button className={settings.priorityMode === value ? 'active' : ''} key={value} onClick={() => onSave({...settings, priorityMode:value})}>{label}</button>)}</div><h3>Included main sections</h3><p>Leave all selected for full-deck study.</p><div className="section-toggles">{mains.map((main) => { const isActive = !settings.selectedSections.length || selected.has(main); return <button className={isActive ? 'active' : ''} key={main} onClick={() => { const base = settings.selectedSections.length ? new Set(settings.selectedSections) : new Set(mains); isActive ? base.delete(main) : base.add(main); onSave({...settings, selectedSections: base.size === mains.length ? [] : [...base]}) }}>§ {main}</button> })}</div></section><section className="panel"><h2>Backup & restore</h2><p>Export attempts, sessions, and preferences to a portable JSON file. Importing progress does not replace your active deck.</p><div className="stack-buttons"><button className="primary" onClick={exportProgress}>Export progress</button><button className="secondary" onClick={() => progressRef.current?.click()}>Import progress</button><input hidden ref={progressRef} type="file" accept=".json,application/json" onChange={(e) => importProgress(e.target.files?.[0])}/></div><hr/><h2>Flashcard deck</h2><p><b>{settings.deckSource === 'imported' ? 'Imported deck' : 'Bundled SWuR deck'}</b> · {cards.length} cards. Deck changes preserve attempt history, which remains associated with stable card IDs.</p><div className="stack-buttons"><button className="secondary" onClick={() => importRef.current?.click()}>Import JSONL deck</button><button className="ghost" disabled={settings.deckSource === 'bundled'} onClick={restoreBundledDeck}>Restore bundled SWuR deck</button></div><input hidden ref={importRef} type="file" accept=".jsonl,.txt" onChange={(e) => importDeck(e.target.files?.[0])}/></section><section className="panel danger-panel"><h2>Reset data</h2><p>These actions require confirmation.</p><button className="ghost" onClick={() => reset('sessions')}>Reset session history</button><button className="danger" onClick={() => reset('all')}>Reset all progress</button></section></div></div>
}

function download(content: string, name: string, type: string) { const url = URL.createObjectURL(new Blob([content], { type })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click(); URL.revokeObjectURL(url) }
function PageTitle({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) { return <header className="page-title"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></header> }
function Empty({ title, action, onClick }: { title: string; action: string; onClick: () => void }) { return <div className="empty"><h1>{title}</h1><button className="primary" onClick={onClick}>{action}</button></div> }
function EmptyInline({ text }: { text: string }) { return <p className="empty-inline">{text}</p> }
