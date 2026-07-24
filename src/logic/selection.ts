import type { Attempt, CardStats, Flashcard, PriorityMode, StudyMode, StudySession } from '../types'
import { smoothedAccuracy } from './stats'

export type Random = () => number

export function mulberry32(seed: number): Random {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

export function weightedPick<T>(items: T[], weight: (item: T) => number, random: Random = Math.random): T | undefined {
  if (!items.length) return undefined
  const weights = items.map((item) => Math.max(0, weight(item)))
  const total = weights.reduce((sum, value) => sum + value, 0)
  if (!total) return items[Math.floor(random() * items.length)]
  let target = random() * total
  for (let i = 0; i < items.length; i++) {
    if (weights[i] === 0) continue
    target -= weights[i]
    if (target <= 0) return items[i]
  }
  return items.at(-1)
}

export function coverageCardWeight(attemptCount: number, weaknessScore = 0, appearedInPreviousGrid = false): number {
  const frequencyWeight = 1 / Math.max(attemptCount, .5) ** 2
  const weaknessTieBreak = 1 + Math.min(Math.max(weaknessScore, 0), 2) * .15
  return frequencyWeight * weaknessTieBreak * (appearedInPreviousGrid ? .15 : 1)
}

function weightedSample<T>(items: T[], count: number, weight: (item: T) => number, random: Random): T[] {
  const pool = [...items], result: T[] = []
  while (pool.length && result.length < count) {
    const chosen = weightedPick(pool, weight, random)!
    result.push(chosen)
    pool.splice(pool.indexOf(chosen), 1)
  }
  return result
}

function priorityFactor(card: Flashcard, mode: PriorityMode): number {
  if (mode === 'core') return card.priority === 'core' ? 1 : 0
  if (mode === 'mostly-core') return card.priority === 'core' ? 1.35 : .65
  return 1
}

export function generateGrid(cards: Flashcard[], attempts: Attempt[], stats: Map<string, CardStats>, previous: StudySession | undefined, mode: StudyMode, priorityMode: PriorityMode, selectedMain: string[], random: Random = Math.random): StudySession {
  const allowed = cards.filter((card) => (!selectedMain.length || selectedMain.includes(card.section.split('.')[0])) && priorityFactor(card, mode === 'core' ? 'core' : priorityMode) > 0)
  if (mode === 'incorrect' && previous) {
    const missed = previous.cardIds.filter((id) => previous.answers[id] === false && allowed.some((card) => card.id === id))
    const sections = [...new Set(missed.map((id) => cards.find((card) => card.id === id)!.section))]
    return makeSession(sections.map((section) => ({ section, cardIds: missed.filter((id) => cards.find((card) => card.id === id)!.section === section) })), mode)
  }
  if (mode === 'mistakes') {
    const mistakenIds = new Set(attempts.filter((attempt) => !attempt.correct).map((attempt) => attempt.cardId))
    const mistakenCards = allowed.filter((card) => mistakenIds.has(card.id))
    const byMistakeSection = new Map<string, Flashcard[]>()
    mistakenCards.forEach((card) => byMistakeSection.set(card.section, [...(byMistakeSection.get(card.section) ?? []), card]))
    const previousIds = new Set(previous?.cardIds ?? [])
    const sectionPool = [...byMistakeSection.keys()]
    const sections = weightedSample(sectionPool, Math.min(5, sectionPool.length), (section) => {
      const pool = byMistakeSection.get(section)!
      return 1 + pool.reduce((sum, card) => sum + (stats.get(card.id)?.weaknessScore ?? 0), 0) / pool.length
    }, random)
    const columns = sections.map((section) => ({
      section,
      cardIds: weightedSample(byMistakeSection.get(section)!, 5, (card) => {
        const cardStats = stats.get(card.id)!
        return (1 + cardStats.weaknessScore * 3 + cardStats.incorrect * .2) * (previousIds.has(card.id) ? .2 : 1)
      }, random).map((card) => card.id),
    }))
    return makeSession(columns, mode)
  }
  const bySection = new Map<string, Flashcard[]>()
  allowed.forEach((card) => bySection.set(card.section, [...(bySection.get(card.section) ?? []), card]))
  const eligibleSections = [...bySection.keys()].filter((section) => bySection.get(section)!.length >= 5)
  const sectionWeight = (section: string) => {
    const sectionCards = bySection.get(section)!
    const sectionAttempts = attempts.filter((attempt) => attempt.subsection === section)
    const correct = sectionAttempts.filter((attempt) => attempt.correct).length
    const coverage = new Set(sectionAttempts.map((attempt) => attempt.cardId)).size / sectionCards.length
    const recent = sectionAttempts.map((attempt) => Date.parse(attempt.answeredAt)).filter(Number.isFinite)
    const days = recent.length ? (Date.now() - Math.max(...recent)) / 86400000 : 30
    let weight = 1 + (1 - smoothedAccuracy(correct, sectionAttempts.length)) + (coverage < .4 ? .5 : 0) + Math.min(days / 75, .4)
    if (mode === 'weak') weight += (1 - smoothedAccuracy(correct, sectionAttempts.length)) * 3
    if (mode === 'coverage') weight += (1 - coverage) * 3
    if (previous?.columns.some((column) => column.section === section)) weight *= .45
    return weight
  }
  const sections = weightedSample(eligibleSections, Math.min(5, eligibleSections.length), sectionWeight, random)
  const sectionUses = new Map(sections.map((section) => [section, 1]))
  const attemptedRatio = (section: string) => {
    const sectionCards = bySection.get(section)!
    const attemptedCards = new Set(attempts.filter((attempt) => attempt.subsection === section).map((attempt) => attempt.cardId)).size
    return attemptedCards / sectionCards.length
  }
  const attemptDensity = (section: string) => attempts.filter((attempt) => attempt.subsection === section).length / bySection.get(section)!.length
  while (sections.length < 5) {
    const repeatable = eligibleSections.filter((section) => bySection.get(section)!.length >= ((sectionUses.get(section) ?? 0) + 1) * 5)
    let repeatCandidates = repeatable
    if (mode === 'coverage' && repeatable.length) {
      const lowestCoverage = Math.min(...repeatable.map(attemptedRatio))
      const lowestCoverageSections = repeatable.filter((section) => attemptedRatio(section) === lowestCoverage)
      const lowestDensity = Math.min(...lowestCoverageSections.map(attemptDensity))
      repeatCandidates = lowestCoverageSections.filter((section) => attemptDensity(section) === lowestDensity)
    }
    const repeated = weightedPick(repeatCandidates, (section) => sectionWeight(section) * (1 + bySection.get(section)!.length / 50), random)
    if (!repeated) break
    sections.push(repeated)
    sectionUses.set(repeated, (sectionUses.get(repeated) ?? 0) + 1)
  }
  const previousIds = new Set(previous?.cardIds ?? [])
  const selectedIds = new Set<string>()
  const columns = sections.map((section) => {
    const pool = bySection.get(section)!.filter((card) => !selectedIds.has(card.id))
    const cardWeight = (card: Flashcard) => {
      const cardStats = stats.get(card.id)!
      if (mode === 'coverage') return coverageCardWeight(cardStats.attempts, cardStats.weaknessScore, previousIds.has(card.id))
      const unseen = cardStats.attempts === 0
      const days = cardStats.lastReviewedAt ? (Date.now() - Date.parse(cardStats.lastReviewedAt)) / 86400000 : 30
      let weight = 1 + (unseen ? 2 : 0) + 2.5 * (1 - smoothedAccuracy(cardStats.correct, cardStats.attempts)) + Math.min(cardStats.consecutiveIncorrect, 3) * .75 + Math.min(days / 60, .6)
      if (card.priority === 'core') weight += .35
      if (mode === 'weak') weight += cardStats.weaknessScore * 2
      if (previousIds.has(card.id)) weight *= .08
      return weight * priorityFactor(card, mode === 'core' ? 'core' : priorityMode)
    }
    const exploratory = mode !== 'coverage' && random() < .25
    const cardIds = weightedSample(pool, 5, exploratory ? () => 1 : cardWeight, random).map((card) => card.id)
    cardIds.forEach((id) => selectedIds.add(id))
    return { section, cardIds }
  })
  return makeSession(columns, mode)
}

function makeSession(columns: Array<{ section: string; cardIds: string[] }>, mode: StudyMode): StudySession {
  return { id: crypto.randomUUID(), createdAt: new Date().toISOString(), cardIds: columns.flatMap((column) => column.cardIds), columns, answers: {}, selectionMode: mode }
}
