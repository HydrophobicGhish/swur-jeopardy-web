import Dexie, { type EntityTable } from 'dexie'
import type { AppSettings, Attempt, Flashcard, StudySession } from '../types'

class SWuRDatabase extends Dexie {
  cards!: EntityTable<Flashcard, 'id'>
  attempts!: EntityTable<Attempt, 'id'>
  sessions!: EntityTable<StudySession, 'id'>
  settings!: EntityTable<AppSettings, 'id'>

  constructor() {
    super('swur-jeopardy')
    this.version(1).stores({ cards: 'id, section, priority, type, *tags', attempts: '++id, cardId, sessionId, answeredAt, mainSection, subsection', sessions: 'id, createdAt, completedAt', settings: 'id' })
  }
}

export const db = new SWuRDatabase()

export async function replaceDeck(cards: Flashcard[]) {
  await db.transaction('rw', db.cards, async () => {
    await db.cards.clear()
    await db.cards.bulkPut(cards)
  })
}
