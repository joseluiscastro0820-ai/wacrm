import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'

/**
 * POST /api/integrations/google-calendar/disconnect
 *
 * Admin-only. Deletes the account's calendar_integrations row — RLS
 * (migration 055) already enforces admin-only delete, this is just
 * the matching app-level gate so the UI gets a clean 403 instead of
 * a silent "0 rows deleted".
 */
export async function POST() {
  try {
    const ctx = await requireRole('admin')
    const { error } = await ctx.supabase
      .from('calendar_integrations')
      .delete()
      .eq('account_id', ctx.accountId)
      .eq('provider', 'google')
    if (error) {
      console.error('[google-calendar/disconnect] delete failed:', error)
      return NextResponse.json({ error: 'No se pudo desconectar' }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
