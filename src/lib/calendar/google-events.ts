import type { SupabaseClient } from '@supabase/supabase-js'
import { encrypt, decrypt } from '@/lib/whatsapp/encryption'
import { refreshAccessToken } from './google-oauth'

/**
 * Google Calendar event creation for Agent Bot (Fase 6, 2026-11-30).
 * Two fire-and-forget call sites in src/lib/deals/conversation-cart.ts:
 *   1. An order confirmed outside business hours → a reminder for the
 *      owner to review it once the business reopens.
 *   2. An order with a customer-requested delivery date → an event on
 *      that date.
 *
 * Every function here is written to NEVER throw — same contract as
 * maybeSendDispatchTerms and notifyOrderStatus elsewhere in this
 * codebase: a Calendar hiccup (not connected, expired/revoked token,
 * Google API error) must never block or roll back the order action
 * that already succeeded. Callers get `null` back on any failure and
 * carry on silently.
 */

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3'

interface CalendarRow {
  access_token_encrypted: string | null
  refresh_token_encrypted: string
  token_expires_at: string | null
  calendar_id: string
}

/** Returns a currently-valid access token for this account's
 *  connected Google Calendar, refreshing it first if it's expired (or
 *  about to expire within the next 2 minutes) and persisting the
 *  refreshed token back. Returns null if the account has no Calendar
 *  connected, or the refresh itself fails (e.g. the owner revoked
 *  access on Google's side) — never throws. */
async function getValidAccessToken(
  db: SupabaseClient,
  accountId: string,
): Promise<{ accessToken: string; calendarId: string } | null> {
  try {
    const { data } = await db
      .from('calendar_integrations')
      .select('access_token_encrypted, refresh_token_encrypted, token_expires_at, calendar_id')
      .eq('account_id', accountId)
      .eq('provider', 'google')
      .maybeSingle<CalendarRow>()
    if (!data) return null

    const expiresAt = data.token_expires_at ? new Date(data.token_expires_at).getTime() : 0
    const stillValid = data.access_token_encrypted && expiresAt > Date.now() + 2 * 60_000
    if (stillValid) {
      return { accessToken: decrypt(data.access_token_encrypted!), calendarId: data.calendar_id }
    }

    const refreshToken = decrypt(data.refresh_token_encrypted)
    const refreshed = await refreshAccessToken(refreshToken)
    if (!refreshed) return null

    const newExpiresAt = new Date(Date.now() + refreshed.expires_in * 1000).toISOString()
    await db
      .from('calendar_integrations')
      .update({
        access_token_encrypted: encrypt(refreshed.access_token),
        token_expires_at: newExpiresAt,
      })
      .eq('account_id', accountId)
      .eq('provider', 'google')

    return { accessToken: refreshed.access_token, calendarId: data.calendar_id }
  } catch (err) {
    console.warn('[calendar] getValidAccessToken failed:', err)
    return null
  }
}

export interface CreateEventInput {
  summary: string
  description?: string
  /** ISO datetime. For an all-day-ish reminder, pass the same minute
   *  for start/end plus `durationMinutes`. */
  start: Date
  durationMinutes?: number
}

/** Creates an event on the account's connected Google Calendar.
 *  Returns the created event's id (for later update/delete), or null
 *  if the account has no Calendar connected or the API call fails —
 *  never throws. Fire-and-forget by design; callers should `void` it. */
export async function createCalendarEvent(
  db: SupabaseClient,
  accountId: string,
  input: CreateEventInput,
): Promise<string | null> {
  try {
    const auth = await getValidAccessToken(db, accountId)
    if (!auth) return null

    const end = new Date(input.start.getTime() + (input.durationMinutes ?? 30) * 60_000)
    const res = await fetch(
      `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(auth.calendarId)}/events`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: input.summary,
          description: input.description,
          start: { dateTime: input.start.toISOString() },
          end: { dateTime: end.toISOString() },
        }),
      },
    )
    if (!res.ok) {
      console.warn('[calendar] createCalendarEvent: Google API returned', res.status)
      return null
    }
    const event = (await res.json()) as { id?: string }
    return event.id ?? null
  } catch (err) {
    console.warn('[calendar] createCalendarEvent failed:', err)
    return null
  }
}

/** True if this account has a Google Calendar connected at all — used
 *  by the two confirm_order call sites to skip the work entirely
 *  (and skip writing calendar_event_id) when there's nothing to do. */
export async function hasCalendarConnected(db: SupabaseClient, accountId: string): Promise<boolean> {
  const { data } = await db
    .from('calendar_integrations')
    .select('id')
    .eq('account_id', accountId)
    .eq('provider', 'google')
    .maybeSingle()
  return !!data
}
