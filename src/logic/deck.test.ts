import { describe, expect, it } from 'vitest'
import { getMainSection, loadActiveDeck, normalizeSettings, parseJsonl } from './deck'

const card = { id:'a', section:'4.3', chapter:'Test', source:'Source', type:'norm', priority:'core', front:'Question', back:'Answer', tags:['x'], difficulty:1 }
describe('deck parsing', () => {
  it('parses JSONL and preserves fields', () => expect(parseJsonl(JSON.stringify(card))[0]).toEqual(card))
  it('rejects duplicate IDs', () => expect(() => parseJsonl(`${JSON.stringify(card)}\n${JSON.stringify(card)}`)).toThrow(/Duplicate/))
  it('rejects missing fields', () => expect(() => parseJsonl(JSON.stringify({ id:'x' }))).toThrow(/missing/))
  it('extracts the main section', () => { expect(getMainSection('4.3')).toBe('4'); expect(getMainSection('8')).toBe('8') })
  it('defaults older settings to the bundled deck', () => expect(normalizeSettings({ id: 'app', priorityMode: 'equal', selectedSections: ['4'] })).toEqual({ id: 'app', priorityMode: 'equal', selectedSections: ['4'], deckSource: 'bundled' }))
  it('loads a persisted imported deck without fetching the bundled deck', async () => {
    const imported = parseJsonl(JSON.stringify(card))
    await expect(loadActiveDeck(normalizeSettings({ deckSource: 'imported' }), imported)).resolves.toBe(imported)
  })
})
