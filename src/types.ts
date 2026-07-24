export type Priority = 'core' | 'detail'
export type Mastery = 'unseen' | 'weak' | 'learning' | 'reliable' | 'mastered'
export type StudyMode = 'standard' | 'focus' | 'coverage' | 'weak' | 'core' | 'incorrect' | 'mistakes'
export type PriorityMode = 'core' | 'mostly-core' | 'equal'
export type DeckSource = 'bundled' | 'imported'

export interface Flashcard {
  id: string
  section: string
  chapter: string
  source: string
  type: string
  priority: Priority
  front: string
  back: string
  tags: string[]
  difficulty: number
}

export interface Attempt {
  id?: number
  cardId: string
  sessionId: string
  correct: boolean
  answeredAt: string
  mainSection: string
  subsection: string
}

export interface StudySession {
  id: string
  createdAt: string
  completedAt?: string
  cardIds: string[]
  columns: Array<{ section: string; cardIds: string[] }>
  answers: Record<string, boolean>
  selectionMode: StudyMode
}

export interface CardStats {
  cardId: string
  attempts: number
  correct: number
  incorrect: number
  accuracy: number
  consecutiveCorrect: number
  consecutiveIncorrect: number
  firstReviewedAt?: string
  lastReviewedAt?: string
  recentResults: boolean[]
  weaknessScore: number
  mastery: Mastery
}

export interface AppSettings {
  id: 'app'
  priorityMode: PriorityMode
  selectedSections: string[]
  deckSource: DeckSource
}

export interface ProgressExport {
  version: 1
  exportedAt: string
  attempts: Attempt[]
  sessions: StudySession[]
  settings: AppSettings
}
