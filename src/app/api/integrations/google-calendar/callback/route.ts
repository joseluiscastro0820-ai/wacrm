import { NextRequest, NextResponse } from 'next/server'
import { requireRole, toErrorResponse, UnauthorizedError, ForbiddenError } from '@/lib/auth/account'
import { encrypt } from '@/lib/whatsapp/encryption'
import { exchangeCodeForTokens, fetchGoogleAccountEmail } from '@/lib/calendar/google-oauth'

/**
 * GET /api/integrations/google-calendar/callback
 *
 * Google redirects the admin's browser here after the consent screen,
 * with ?code=...&state=<accountId> on success or ?error=... if they
 * declined. `state` is NOT trusted on its own — we re-check the
 * calling admin's own session/account against it (see the comment on
 * buildGoogleAuthUrl in google-oauth.ts) before writing anything, so a
 * tampered state can at most point at a different account the caller
 * is ALSO an admin of (RLS on calendar_integrations already requires
 * admin on the target account either way — no privilege gain).
 */
function redirectToSettings(param: string) {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '')
  return NextResponse.redirect(`${base}/settings?tab=deals&calendar=${param}`)
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const state = searchParams.get('state')
  const error = searchParams.get('error')

  if (error) {
    // Admin declined on Google's consent screen — not a failure.
    return redirectToSettings('denied')
  }
  if (!code || !state) {
    return redirectToSettings('error')
  }

  try {
    const ctx = await requireRole('admin')
    if (ctx.accountId !== state) {
      return redirectToSettings('error')
    }

    const tokens = await exchangeCodeForTokens(code)
    if (!tokens) {
      return redirectToSettings('error')
    }
    // Google only sends a refresh_token on first consent (or when
    // prompt=consent forces it, which buildGoogleAuthUrl always sets —
    // but guard anyway rather than writing a NOT NULL column with
    // nothing).
    if (!tokens.refresh_token) {
      return redirectToSettings('error')
    }

    const email = await fetchGoogleAccountEmail(tokens.access_token)
    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString()

    // connected_by references profiles.id, not auth.uid() (ctx.userId is
    // the latter — see getCurrentAccount in src/lib/auth/account.ts,
    // which looks profiles up by user_id and never selects its own id).
    // Passing ctx.userId there violates calendar_integrations_connected_by_fkey
    // (caught 2026-12-01 from a real failed connect attempt — Postgres error
    // 23503, "Key is not present in table profiles"). connected_by is purely
    // informational (who connected it), so look up the right id instead of
    // touching the shared auth helper; a lookup failure still shouldn't block
    // the connection itself.
    const { data: profileRow } = await ctx.supabase
      .from('profiles')
      .select('id')
      .eq('user_id', ctx.userId)
      .maybeSingle()

    const { error: upsertErr } = await ctx.supabase.from('calendar_integrations').upsert(
      {
        account_id: ctx.accountId,
        provider: 'google',
        google_account_email: email,
        access_token_encrypted: encrypt(tokens.access_token),
        refresh_token_encrypted: encrypt(tokens.refresh_token),
        token_expires_at: expiresAt,
        connected_by: profileRow?.id ?? null,
        connected_at: new Date().toISOString(),
      },
      { onConflict: 'account_id,provider' },
    )
    if (upsertErr) {
      console.error('[google-calendar/callback] upsert failed:', upsertErr)
      return redirectToSettings('error')
    }

    return redirectToSettings('connected')
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      return redirectToSettings('error')
    }
    console.error('[google-calendar/callback] unexpected error:', err)
    return toErrorResponse(err)
  }
}
