'use client';

// ============================================================
// /catalog/[accountId] — public, read-only product catalog.
//
// What a customer sees when they tap the link (or scan the QR) the
// AI's `send_catalog` tool sends over WhatsApp (src/lib/ai/tools.ts).
// Fetches from /api/catalog/[accountId], which calls the
// SECURITY DEFINER `get_public_catalog` RPC (migration 051) — same
// "peek endpoint + client page" shape as /join/[token].
//
// Deliberately read-only: no cart/add-to-cart UI here. The actual
// buying flow is the AI's own conversational cart
// (add_to_cart/confirm_order) back in the WhatsApp chat — this page
// exists so the customer can browse everything at once first.
// ============================================================

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2, PackageX, RefreshCw, ImageOff } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatCurrency } from '@/lib/currency';

interface PublicProduct {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  price: number;
  currency: string;
  image_url: string | null;
  availability: 'in_stock' | 'low_stock' | 'out_of_stock' | 'made_to_order';
}
interface CatalogOk {
  ok: true;
  account_name: string;
  currency: string;
  products: PublicProduct[];
}
interface CatalogFail {
  ok: false;
  reason: 'not_found' | 'server_error';
}
type CatalogResult = CatalogOk | CatalogFail;

const AVAILABILITY_KEY: Record<PublicProduct['availability'], string> = {
  in_stock: 'inStock',
  low_stock: 'lowStock',
  out_of_stock: 'outOfStock',
  made_to_order: 'madeToOrder',
};

export default function PublicCatalogPage() {
  const t = useTranslations('PublicCatalog');
  const params = useParams<{ accountId: string }>();
  const accountId = params?.accountId;

  const [result, setResult] = useState<CatalogResult | null>(null);

  const load = async () => {
    if (!accountId) return;
    setResult(null);
    try {
      const res = await fetch(`/api/catalog/${encodeURIComponent(accountId)}`, {
        cache: 'no-store',
      });
      setResult((await res.json()) as CatalogResult);
    } catch (err) {
      console.error('[catalog] load error:', err);
      setResult({ ok: false, reason: 'server_error' });
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  if (result === null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <Loader2 className="size-6 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{t('loading')}</p>
      </div>
    );
  }

  if (!result.ok) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <PackageX className="size-10 text-muted-foreground" />
        <div>
          <p className="text-lg font-semibold text-foreground">
            {t(result.reason === 'not_found' ? 'notFoundTitle' : 'errorTitle')}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(result.reason === 'not_found' ? 'notFoundBody' : 'errorBody')}
          </p>
        </div>
        {result.reason === 'server_error' && (
          <Button variant="outline" onClick={load}>
            <RefreshCw className="size-4" />
            {t('tryAgain')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8 text-center">
        <h1 className="text-2xl font-bold text-foreground">{result.account_name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('title')}</p>
      </header>

      {result.products.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-16 text-center">
          <PackageX className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t('emptyBody')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {result.products.map((p) => (
            <div
              key={p.id}
              className="flex flex-col overflow-hidden rounded-xl border border-border bg-card"
            >
              <div className="flex aspect-square items-center justify-center bg-muted">
                {p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.image_url}
                    alt={p.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImageOff className="size-8 text-muted-foreground/50" />
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-medium text-foreground">{p.name}</h2>
                  <Badge
                    variant={
                      p.availability === 'out_of_stock' ? 'destructive' : 'secondary'
                    }
                    className="shrink-0"
                  >
                    {t(AVAILABILITY_KEY[p.availability])}
                  </Badge>
                </div>
                {p.category && (
                  <p className="text-xs text-muted-foreground">{p.category}</p>
                )}
                {p.description && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {p.description}
                  </p>
                )}
                <p className="mt-auto pt-2 text-lg font-semibold text-foreground">
                  {formatCurrency(p.price, p.currency)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
