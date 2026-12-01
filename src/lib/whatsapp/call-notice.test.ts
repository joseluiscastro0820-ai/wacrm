import { describe, expect, it } from 'vitest'
import {
  CALL_NOTICE_TEXT,
  callerPhone,
  isIncomingCallRing,
  shouldSendNotice,
} from './call-notice'

describe('isIncomingCallRing', () => {
  it('is true for a user-initiated connect', () => {
    expect(isIncomingCallRing({ id: 'w1', event: 'connect', direction: 'USER_INITIATED' })).toBe(true)
  })
  it('is true when direction is omitted (older payloads)', () => {
    expect(isIncomingCallRing({ id: 'w1', event: 'connect' })).toBe(true)
  })
  it('ignores business-initiated calls, terminate events and empty ids', () => {
    expect(isIncomingCallRing({ id: 'w1', event: 'connect', direction: 'BUSINESS_INITIATED' })).toBe(false)
    expect(isIncomingCallRing({ id: 'w1', event: 'terminate', direction: 'USER_INITIATED' })).toBe(false)
    expect(isIncomingCallRing({ id: '', event: 'connect' })).toBe(false)
  })
})

describe('callerPhone', () => {
  it('prefers the contact wa_id', () => {
    expect(callerPhone({ id: 'w', from: '111' }, [{ wa_id: '573001234567' }])).toBe('573001234567')
  })
  it('falls back to from and strips non-digits', () => {
    expect(callerPhone({ id: 'w', from: '+57 300 123 4567' })).toBe('573001234567')
  })
  it('returns null when Meta hides the number', () => {
    expect(callerPhone({ id: 'w' }, [{ profile: { name: 'Ana' } }])).toBeNull()
    expect(callerPhone({ id: 'w', from: '12' })).toBeNull()
  })
})

describe('shouldSendNotice', () => {
  it('sends when there is no recent notice', () => {
    expect(shouldSendNotice([])).toBe(true)
    expect(shouldSendNotice([{ payload: { notice_sent: false } }, { payload: null }])).toBe(true)
  })
  it('skips when a notice already went out recently', () => {
    expect(shouldSendNotice([{ payload: { notice_sent: true } }])).toBe(false)
  })
})

describe('CALL_NOTICE_TEXT', () => {
  it('is a short, non-empty message', () => {
    expect(CALL_NOTICE_TEXT.length).toBeGreaterThan(20)
    expect(CALL_NOTICE_TEXT.length).toBeLessThan(300)
  })
})
