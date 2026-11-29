// ============================================================
// GET /api/catalog/[accountId]
//
// Public — no auth required. Powers the /catalog/<accountId> page,
// which is what a customer sees when they tap the catalog link (or
// scan the QR) the AI's `send_catalog` tool sends over WhatsApp
// (src/lib/ai/tools.ts).
//
// Same security model as /api/invitations/[token]/peek: the RPC
// (get_public_catalog, migration 051) is SECURITY DEFINER so it can
// bypass RLS for this one narrow, catalog-safe read — only active
// products, never exact stock counts. Per-IP rate limiting is
// belt-and-braces against naive scraping.
// ============================================================

import { NextResponse } from 'next/server'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { createClient } from '@/lib/supabase/server'

function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  const xri = request.headers.get('x-real-ip')
  if (xri) return xri.trim()
  return 'unknown'
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(
  request: Request,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const ip = getClientIp(request)
  const limit = checkRateLimit(`catalog:${ip}`, RATE_LIMITS.catalogView)
  if (!limit.success) return rateLimitResponse(limit)

  const { accountId } = await params
  if (!accountId || !UUID_RE.test(accountId)) {
    return NextResponse.json({ ok: false, reason: 'not_found' }, { status: 404 })
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_public_catalog', {
    p_account_id: accountId,
  })

  if (error) {
    console.error('[catalog] rpc error:', error)
    return NextResponse.json({ ok: false, reason: 'server_error' }, { status: 500 })
  }

  return NextResponse.json(data)
}
