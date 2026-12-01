import { describe, expect, it } from 'vitest'
import type { Message } from '@/types'
import { mergeLatestMessages, prependOlderMessages } from './merge-messages'

function msg(id: string, minute: number, conv = 'c1'): Message {
  return {
    id,
    conversation_id: conv,
    created_at: new Date(Date.UTC(2026, 0, 1, 10, minute)).toISOString(),
  } as unknown as Message
}

describe('mergeLatestMessages', () => {
  it('returns empty when the fresh page is empty (history reset)', () => {
    expect(mergeLatestMessages([msg('a', 1)], [])).toEqual([])
  })

  it('uses the fresh page when nothing was loaded before', () => {
    const fresh = [msg('a', 1), msg('b', 2)]
    expect(mergeLatestMessages([], fresh, 50)).toBe(fresh)
  })

  it('uses the fresh page when the whole history fit in it', () => {
    const prev = [msg('a', 1), msg('b', 2), msg('gone', 3)]
    const fresh = [msg('a', 1), msg('b', 2)]
    expect(mergeLatestMessages(prev, fresh, 50)).toEqual(fresh)
  })

  it('keeps older pages and replaces the window when the page is full', () => {
    const prev = [msg('o1', 1), msg('o2', 2), msg('w1', 3), msg('deleted', 4), msg('w2', 5)]
    const fresh = [msg('w1', 3), msg('w2', 5)]
    const out = mergeLatestMessages(prev, fresh, 2)
    expect(out.map((m) => m.id)).toEqual(['o1', 'o2', 'w1', 'w2'])
  })

  it('ignores previous messages from another conversation', () => {
    const prev = [msg('x', 1, 'other')]
    const fresh = [msg('a', 5), msg('b', 6)]
    expect(mergeLatestMessages(prev, fresh, 2)).toEqual(fresh)
  })

  it('drops optimistic temp rows', () => {
    const prev = [msg('o1', 1), msg('temp-1', 9)]
    const fresh = [msg('a', 5), msg('b', 6)]
    expect(mergeLatestMessages(prev, fresh, 2).map((m) => m.id)).toEqual(['o1', 'a', 'b'])
  })
})

describe('prependOlderMessages', () => {
  it('prepends only unseen messages, oldest first', () => {
    const prev = [msg('c', 3), msg('d', 4)]
    const out = prependOlderMessages(prev, [msg('a', 1), msg('b', 2), msg('c', 3)])
    expect(out.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('returns the same array when there is nothing new', () => {
    const prev = [msg('a', 1)]
    expect(prependOlderMessages(prev, [])).toBe(prev)
    expect(prependOlderMessages(prev, [msg('a', 1)])).toBe(prev)
  })
})
