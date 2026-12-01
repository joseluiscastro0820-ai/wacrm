/**
 * Timed AI pause: "take over for 1 h / 4 h / 24 h". `ai_paused_until` is
 * NULL for an open-ended pause (the original behaviour). Expiry is lazy:
 * the next inbound message hands the thread back to the bot.
 */

/** Durations offered in the inbox banner, in minutes. */
export const PAUSE_DURATIONS_MIN = [60, 240, 1440] as const

/** Hard cap so a bad client can't park a thread for years. */
export const MAX_PAUSE_MINUTES = 7 * 24 * 60

/** A positive integer number of minutes within the cap, else null. */
export function parsePauseMinutes(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value < 1 || value > MAX_PAUSE_MINUTES) return null
  return value
}

export function pausedUntilIso(minutes: number, now: Date): string {
  return new Date(now.getTime() + minutes * 60_000).toISOString()
}

/** True only for a set, parseable `until` that is not in the future. */
export function isPauseExpired(
  until: string | null | undefined,
  now: Date,
): boolean {
  if (!until) return false
  const t = new Date(until).getTime()
  if (Number.isNaN(t)) return false
  return t <= now.getTime()
}
