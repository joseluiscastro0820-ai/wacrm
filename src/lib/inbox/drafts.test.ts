import { describe, expect, it } from 'vitest'
import { readDraft, writeDraft } from './drafts'

function fakeStorage() {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}

describe('drafts', () => {
  it('keeps a separate draft per conversation', () => {
    const s = fakeStorage()
    writeDraft('a', 'hola A', s)
    writeDraft('b', 'hola B', s)
    expect(readDraft('a', s)).toBe('hola A')
    expect(readDraft('b', s)).toBe('hola B')
    expect(readDraft('c', s)).toBe('')
  })

  it('removes the entry when the draft is cleared or only whitespace', () => {
    const s = fakeStorage()
    writeDraft('a', 'algo', s)
    writeDraft('a', '   ', s)
    expect(s.map.size).toBe(0)
    expect(readDraft('a', s)).toBe('')
  })

  it('does not throw when storage is missing or throws', () => {
    const boom = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
    }
    expect(readDraft('a', null)).toBe('')
    expect(() => writeDraft('a', 'x', null)).not.toThrow()
    expect(readDraft('a', boom)).toBe('')
    expect(() => writeDraft('a', 'x', boom)).not.toThrow()
  })
})
