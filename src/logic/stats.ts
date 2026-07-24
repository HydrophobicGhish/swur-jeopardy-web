import type { Attempt, CardStats, Flashcard, Mastery } from '../types'

export function smoothedAccuracy(correct: number, attempts: number): number {
  return (correct + 2) / (attempts + 4)
}

function masteryFor(attempts: number, accuracy: number, consecutiveCorrect: number, consecutiveIncorrect: number): Mastery {
  if (!attempts) return 'unseen'
  if (consecutiveIncorrect >= 2 || (attempts >= 2 && accuracy < 0.5)) return 'weak'
  if (attempts >= 5 && accuracy >= 0.85 && consecutiveCorrect >= 3) return 'mastered'
  if (attempts >= 3 && accuracy >= 0.7) return 'reliable'
  return 'learning'
}

export function deriveCardStats(cards: Flashcard[], attempts: Attempt[]): Map<string, CardStats> {
  const grouped = new Map<string, Attempt[]>()
  attempts.forEach((attempt) => grouped.set(attempt.cardId, [...(grouped.get(attempt.cardId) ?? []), attempt]))
  return new Map(cards.map((card) => {
    const history = (grouped.get(card.id) ?? []).sort((a, b) => a.answeredAt.localeCompare(b.answeredAt))
    const correct = history.filter((item) => item.correct).length
    let consecutiveCorrect = 0
    let consecutiveIncorrect = 0
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].correct && consecutiveIncorrect === 0) consecutiveCorrect++
      else if (!history[i].correct && consecutiveCorrect === 0) consecutiveIncorrect++
      else break
    }
    const accuracy = history.length ? correct / history.length : 0
    const weaknessScore = history.length ? (1 - smoothedAccuracy(correct, history.length)) + Math.min(consecutiveIncorrect * .15, .45) : .75
    return [card.id, {
      cardId: card.id, attempts: history.length, correct, incorrect: history.length - correct, accuracy,
      consecutiveCorrect, consecutiveIncorrect, firstReviewedAt: history[0]?.answeredAt,
      lastReviewedAt: history.at(-1)?.answeredAt, recentResults: history.slice(-10).map((item) => item.correct),
      weaknessScore, mastery: masteryFor(history.length, accuracy, consecutiveCorrect, consecutiveIncorrect),
    }]
  }))
}

export function aggregate(cards: Flashcard[], attempts: Attempt[]) {
  const correct = attempts.filter((attempt) => attempt.correct).length
  const unique = new Set(attempts.map((attempt) => attempt.cardId)).size
  return { attempts: attempts.length, correct, incorrect: attempts.length - correct, accuracy: attempts.length ? correct / attempts.length : 0, unique, coverage: cards.length ? unique / cards.length : 0 }
}

export function currentStreak(attempts: Attempt[]): number {
  let streak = 0
  for (let i = attempts.length - 1; i >= 0 && attempts[i].correct; i--) streak++
  return streak
}

export function bestStreak(attempts: Attempt[]): number {
  let best = 0, current = 0
  attempts.forEach((attempt) => { current = attempt.correct ? current + 1 : 0; best = Math.max(best, current) })
  return best
}
