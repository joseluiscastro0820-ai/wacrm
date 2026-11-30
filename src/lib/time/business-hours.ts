/**
 * Business-hours helpers.
 *
 * Every wacrm account today operates in Colombia, but nothing in the
 * schema stores a per-account timezone or opening hours — `accounts`
 * has no `timezone` column at all. Vercel's Node runtime is UTC, so any
 * code that compared `new Date().getHours()` against a "local" hour was
 * silently comparing against UTC instead (found 2026-11-29: the
 * automations engine's `time_of_day` condition had exactly this bug —
 * see `src/lib/automations/engine.ts`).
 *
 * This file is the one place that assumption lives, so it's easy to
 * find and replace later. Jose's call (2026-11-29): hardcode Colombia
 * for now rather than build per-account timezone support; tracked as a
 * pending item in docs/AI_WORKLOG.md for whenever an account outside
 * Colombia needs this.
 */

export const DEFAULT_TIMEZONE = 'America/Bogota'
export const BUSINESS_HOURS_START = '08:00'
export const BUSINESS_HOURS_END = '19:00'

/** Minutes since local midnight, in the given IANA timezone, for `date`
 *  (defaults to now). Uses `Intl.DateTimeFormat` rather than a fixed
 *  UTC offset so it keeps working correctly even if the zone's offset
 *  ever changes (Colombia has none today, but this costs nothing). */
export function localMinutesOfDay(date: Date = new Date(), timeZone: string = DEFAULT_TIMEZONE): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0')
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0')
  // Intl can format midnight as "24:00" in some environments — normalize.
  return (hour % 24) * 60 + minute
}

function parseHHmm(s: string): number {
  const [h, m] = s.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** True if `mins` (minutes since local midnight) falls within the
 *  [from, to) window. Supports windows that wrap past midnight
 *  (e.g. "19:00"–"08:00"). */
export function minutesWithinWindow(mins: number, from: string, to: string): boolean {
  const f = parseHHmm(from)
  const t = parseHHmm(to)
  return f <= t ? mins >= f && mins < t : mins >= f || mins < t
}

/** Is `date` (defaults to now) within the standard business-hours
 *  window (08:00–19:00, Colombia time)? Used to decide whether an
 *  AI-confirmed order should tell the customer it'll be picked up
 *  right away or first thing when the business reopens. */
export function isWithinBusinessHours(date: Date = new Date()): boolean {
  const mins = localMinutesOfDay(date, DEFAULT_TIMEZONE)
  return minutesWithinWindow(mins, BUSINESS_HOURS_START, BUSINESS_HOURS_END)
}

/**
 * When the business next opens, counting from `date` (defaults to
 * now). Only meaningful to call when `!isWithinBusinessHours(date)` —
 * added 2026-11-30 for the Calendar reminder on an order confirmed
 * after hours (see src/lib/deals/conversation-cart.ts): Jose needs a
 * real event at the moment he's actually back, not just a text note
 * to the customer.
 *
 * Computed as "minutes until BUSINESS_HOURS_START" added to `date`'s
 * own clock time — offset-agnostic (never hardcodes Colombia's UTC-5),
 * same reasoning as `localMinutesOfDay` using `Intl` instead of a
 * fixed offset.
 */
export function nextBusinessOpen(date: Date = new Date()): Date {
  const mins = localMinutesOfDay(date, DEFAULT_TIMEZONE)
  const openMins = parseHHmm(BUSINESS_HOURS_START)
  const minutesUntilOpen = mins < openMins ? openMins - mins : 24 * 60 - mins + openMins
  return new Date(date.getTime() + minutesUntilOpen * 60_000)
}
