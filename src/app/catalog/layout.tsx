// ============================================================
// /catalog/[accountId] layout — minimal full-bleed public shell.
//
// Outside both (auth) and (dashboard), same reasoning as /join's
// layout: this page must render for anonymous visitors (a customer
// who received the link/QR over WhatsApp) and is never behind
// middleware's auth redirect (see src/middleware.ts's
// `protectedPaths` — /catalog is deliberately not in that list).
//
// Unlike /join, this page is MEANT to be discoverable/shareable (a
// customer forwarding "here's their catalog" to a friend is a good
// outcome), so there's no noindex/no-referrer hardening here.
// ============================================================

import type { ReactNode } from 'react'

export default function CatalogLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      {children}
    </div>
  )
}
