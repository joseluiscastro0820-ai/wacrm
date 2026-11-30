import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { buildGoogleAuthUrl } from '@/lib/calendar/google-oauth'

/**
 * GET /api/integrations/google-calendar/connect
 *
 * Admin-only (settings-class, same bar as connecting WhatsApp or
 * editing payment instructions). Redirects straight to Google's OAuth
 * consent screen — the Settings "Conectar Google Calendar" button is
 * a plain link to this route, not a fetch call, since the whole point
 * is a full-page redirect to accounts.google.com.
 */
export async function GET() {
  try {
    const ctx = await requireRole('admin')
    const url = buildGoogleAuthUrl(ctx.accountId)
    return NextResponse.redirect(url)
  } catch (err) {
    if (err instanceof Error && err.message.includes('GOOGLE_CALENDAR_CLIENT_ID')) {
      // Not Jose's fault — the Google Cloud OAuth app hasn't been
      // created/configured in Vercel's env vars yet. Send the admin
      // back to Settings with a reason the UI can explain, rather
      // than a raw 500.
      const base = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '')
      return NextResponse.redirect(`${base}/settings?tab=deals&calendar=not_configured`)
    }
    return toErrorResponse(err)
  }
}
