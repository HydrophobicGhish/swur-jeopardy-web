import type { AppSettings, Flashcard } from '../types'

const required = ['id', 'section', 'chapter', 'source', 'type', 'priority', 'front', 'back', 'tags', 'difficulty'] as const

export function getMainSection(section: string): string {
  return section.split('.')[0]
}

export function parseJsonl(text: string): Flashcard[] {
  const cards = text.split(/\r?\n/).filter((line) => line.trim()).map((line, index) => {
    let value: unknown
    try { value = JSON.parse(line) } catch { throw new Error(`Line ${index + 1}: invalid JSON`) }
    if (!value || typeof value !== 'object') throw new Error(`Line ${index + 1}: card must be an object`)
    const card = value as Record<string, unknown>
    const missing = required.filter((field) => card[field] === undefined || card[field] === null || card[field] === '')
    if (missing.length) throw new Error(`Line ${index + 1}: missing ${missing.join(', ')}`)
    if (card.priority !== 'core' && card.priority !== 'detail') throw new Error(`Line ${index + 1}: invalid priority`)
    if (!Array.isArray(card.tags)) throw new Error(`Line ${index + 1}: tags must be an array`)
    return card as unknown as Flashcard
  })
  const seen = new Set<string>()
  for (const card of cards) {
    if (seen.has(card.id)) throw new Error(`Duplicate card ID: ${card.id}`)
    seen.add(card.id)
  }
  if (!cards.length) throw new Error('The deck is empty')
  return cards
}

export async function fetchDeck(url = `${import.meta.env.BASE_URL}SWuR_Flashcards_FINAL.jsonl`): Promise<Flashcard[]> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load deck (${response.status})`)
  return parseJsonl(await response.text())
}

export function normalizeSettings(settings?: Partial<AppSettings>): AppSettings {
  return {
    id: 'app',
    priorityMode: settings?.priorityMode ?? 'mostly-core',
    selectedSections: Array.isArray(settings?.selectedSections) ? settings.selectedSections : [],
    deckSource: settings?.deckSource === 'imported' ? 'imported' : 'bundled',
  }
}

export async function loadActiveDeck(settings: AppSettings, storedCards: Flashcard[]): Promise<Flashcard[]> {
  if (settings.deckSource === 'imported' && storedCards.length) return storedCards
  return fetchDeck()
}
