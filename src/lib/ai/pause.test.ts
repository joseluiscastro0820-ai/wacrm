import { describe, expect, it } from 'vitest'
import {
  MAX_PAUSE_MINUTES,
  isPauseExpired,
  parsePauseMinutes,
  pausedUntilIso,
} from './pause'

describe('parsePauseMinutes', () => {
  it('accepts positive integers within the cap', () => {
    expect(parsePauseMinutes(60)).toBe(60)
    expect(parsePauseMinutes(MAX_PAUSE_MINUTES)).toBe(MAX_PAUSE_MINUTES)
  })
  it('rejects zero, negatives, floats, too large and non-numbers', () => {
    for (const v of [0, -5, 1.5, MAX_PAUSE_MINUTES + 1, '60', null, undefined, NaN]) {
      expect(parsePauseMinutes(v)).toBeNull()
    }
  })
})

describe('pausedUntilIso', () => {
  it('adds the minutes to now', () => {
    const now = new Date('2026-12-01T10:00:00.000Z')
    expect(pausedUntilIso(90, now)).toBe('2026-12-01T11:30:00.000Z')
  })
})

describe('isPauseExpired', () => {
  const now = new Date('2026-12-01T10:00:00.000Z')
  it('is false for an open-ended pause (null/undefined)', () => {
    expect(isPauseExpired(null, now)).toBe(false)
    expect(isPauseExpired(undefined, now)).toBe(false)
  })
  it('is false while the pause is still running', () => {
    expect(isPauseExpired('2026-12-01T10:00:01.000Z', now)).toBe(false)
  })
  it('is true at or after the deadline', () => {
    expect(isPauseExpired('2026-12-01T10:00:00.000Z', now)).toBe(true)
    expect(isPauseExpired('2026-11-30T00:00:00.000Z', now)).toBe(true)
  })
  it('ignores unparseable values', () => {
    expect(isPauseExpired('not-a-date', now)).toBe(false)
  })
})
