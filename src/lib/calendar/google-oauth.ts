/**
 * Google OAuth — connect flow for Agent Bot's Calendar integration
 * (Fase 6, added 2026-11-30). One Google account per wacrm account,
 * stored in `calendar_integrations` (migration 055).
 *
 * Deliberately plain `fetch` against Google's REST endpoints, same
 * style as `src/lib/whatsapp/meta-api.ts` talking to Meta's Graph API
 * — no new SDK dependency for what is, at this scope, three HTTP
 * calls (authorize redirect is a URL, token exchange, token refresh).
 *
 * Requires two env vars that only Jose can produce (he has to create
 * an OAuth app in Google Cloud Console — see docs/OWNER_ACTIONS.md):
 *   GOOGLE_CALENDAR_CLIENT_ID
 *   GOOGLE_CALENDAR_CLIENT_SECRET
 * Until both are set, `buildGoogleAuthUrl` throws — the connect route
 * catches this and tells the admin Calendar isn't configured yet,
 * rather than redirecting to a broken Google URL.
 */

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo'

// calendar.events (not the broader `calendar` scope) is enough to
// create/update/delete events on the connected calendar — least
// privilege, since this never needs to read the rest of Jose's
// calendar.
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events'

export const GOOGLE_CALENDAR_CALLBACK_PATH = '/api/integrations/google-calendar/callback'

function getRedirectUri(): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL
  if (!base) throw new Error('NEXT_PUBLIC_SITE_URL is not set')
  return `${base.replace(/\/$/, '')}${GOOGLE_CALENDAR_CALLBACK_PATH}`
}

/**
 * `state` carries the accountId through the redirect round-trip —
 * Google echoes it back untouched on the callback. The callback route
 * re-checks the calling admin's session against this accountId before
 * writing anything, so a tampered state can at most point at a
 * different account the attacker is ALSO an admin of (no privilege
 * gain — RLS on calendar_integrations already requires admin on the
 * target account for the insert/update either way).
 */
export function buildGoogleAuthUrl(accountId: string): string {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID
  if (!clientId) throw new Error('GOOGLE_CALENDAR_CLIENT_ID is not set')

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    response_type: 'code',
    scope: CALENDAR_SCOPE,
    access_type: 'offline', // required to get a refresh_token back
    prompt: 'consent', // forces a refresh_token even on a re-connect
    state: accountId,
  })
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`
}

export interface GoogleTokenResponse {
  access_token: string
  refresh_token?: string
  expires_in: number
  token_type: string
  scope: string
}

export async function exchangeCodeForTokens(code: string): Promise<GoogleTokenResponse | null> {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET
  if (!clientId || !clientSecret) return null

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getRedirectUri(),
      grant_type: 'authorization_code',
    }),
  })
  if (!res.ok) return null
  return (await res.json()) as GoogleTokenResponse
}

export async function refreshAccessToken(
  refreshToken: string,
): Promise<{ access_token: string; expires_in: number } | null> {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET
  if (!clientId || !clientSecret) return null

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
    }),
  })
  if (!res.ok) return null
  return (await res.json()) as { access_token: string; expires_in: number }
}

/** Best-effort — only used to show "conectado como x@gmail.com" in
 *  Settings. A failure here never blocks the connect flow itself. */
export async function fetchGoogleAccountEmail(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!res.ok) return null
    const data = (await res.json()) as { email?: string }
    return data.email ?? null
  } catch {
    return null
  }
}
