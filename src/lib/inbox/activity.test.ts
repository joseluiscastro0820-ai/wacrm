import { describe, expect, it } from 'vitest'
import { isWaitingForReply, isWindowExpiringSoon } from './activity'

const NOW = Date.parse('2026-12-01T12:00:00Z')
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString()

describe('isWaitingForReply', () => {
  it('is false with no activity or no customer message', () => {
    expect(isWaitingForReply(undefined)).toBe(false)
    expect(isWaitingForReply({ last_inbound_at: null, last_team_out_at: hoursAgo(1) })).toBe(false)
  })

  it('is true when the customer wrote and the team never answered', () => {
    expect(isWaitingForReply({ last_inbound_at: hoursAgo(2), last_team_out_at: null })).toBe(true)
  })

  it('is true when the customer wrote after the last team reply', () => {
    expect(isWaitingForReply({ last_inbound_at: hoursAgo(1), last_team_out_at: hoursAgo(3) })).toBe(true)
  })

  it('is false when the team answered after the customer', () => {
    expect(isWaitingForReply({ last_inbound_at: hoursAgo(3), last_team_out_at: hoursAgo(1) })).toBe(false)
  })
})

describe('isWindowExpiringSoon', () => {
  it('is true when 4 h or less remain in the 24 h window', () => {
    expect(isWindowExpiringSoon({ last_inbound_at: hoursAgo(21), last_team_out_at: null }, NOW)).toBe(true)
    expect(isWindowExpiringSoon({ last_inbound_at: hoursAgo(23.5), last_team_out_at: null }, NOW)).toBe(true)
  })

  it('is false while plenty of time remains', () => {
    expect(isWindowExpiringSoon({ last_inbound_at: hoursAgo(10), last_team_out_at: null }, NOW)).toBe(false)
  })

  it('is false once the window already closed', () => {
    expect(isWindowExpiringSoon({ last_inbound_at: hoursAgo(25), last_team_out_at: null }, NOW)).toBe(false)
  })

  it('is false without a customer message', () => {
    expect(isWindowExpiringSoon({ last_inbound_at: null, last_team_out_at: null }, NOW)).toBe(false)
  })
})
