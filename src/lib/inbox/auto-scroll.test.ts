import { describe, expect, it } from 'vitest'
import { shouldAutoScroll } from './auto-scroll'

const base = {
  convChanged: false,
  hadMessages: true,
  lastChanged: false,
  lastIsOptimistic: false,
  distanceFromBottom: 0,
}

describe('shouldAutoScroll', () => {
  it('scrolls when a conversation is opened', () => {
    expect(shouldAutoScroll({ ...base, convChanged: true, distanceFromBottom: 5000 })).toBe(true)
  })

  it('scrolls on the first load of an empty thread', () => {
    expect(shouldAutoScroll({ ...base, hadMessages: false, lastChanged: true, distanceFromBottom: 5000 })).toBe(true)
  })

  it('keeps position on in-place updates such as delivered/read ticks', () => {
    expect(shouldAutoScroll({ ...base, lastChanged: false, distanceFromBottom: 0 })).toBe(false)
  })

  it('follows a new message when the agent is near the bottom', () => {
    expect(shouldAutoScroll({ ...base, lastChanged: true, distanceFromBottom: 120 })).toBe(true)
  })

  it('does not yank the view when the agent is reading older messages', () => {
    expect(shouldAutoScroll({ ...base, lastChanged: true, distanceFromBottom: 2000 })).toBe(false)
  })

  it('always follows the agent\'s own optimistic send', () => {
    expect(shouldAutoScroll({ ...base, lastChanged: true, lastIsOptimistic: true, distanceFromBottom: 2000 })).toBe(true)
  })
})
