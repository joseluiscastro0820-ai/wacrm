'use client';

// ============================================================
// /catalog/[accountId] — public product catalog with a selection
// cart.
//
// What a customer sees when they tap the link (or scan the QR) the
// AI's `send_catalog` tool sends over WhatsApp (src/lib/ai/tools.ts).
// Fetches from /api/catalog/[accountId], which calls the
// SECURITY DEFINER `get_public_catalog` RPC (migrations 051 + 054) —
// same "peek endpoint + client page" shape as /join/[token].
//
// The cart here is deliberately NOT a full checkout: it only builds a
// pre-filled WhatsApp message ("N x Product — price" lines + total)
// and opens wa.me so the customer sends it themselves, from their own
// number, into the same business WhatsApp number the catalog link
// came from. That message then lands as a normal inbound message and
// flows through the existing AI/automation pipeline exactly like any
// other order request — nothing is sent on the customer's behalf here,
// and no payment or checkout happens on this page.
// ============================================================

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Loader2,
  PackageX,
  RefreshCw,
  ImageOff,
  Minus,
  Plus,
  MessageCircle,
} from 'lucide-react';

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
  // Digits only (no "+"/spaces), or null when the business hasn't
  // connected WhatsApp yet / hasn't re-saved since this was added —
  // see migration 054. Null just hides the "send order" button; the
  // catalog itself still works.
  whatsapp_number: string | null;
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
  // product id -> quantity. Kept in memory only (no cart persistence
  // across reloads) — this is a quick pick-and-send helper, not an
  // account the customer logs into.
  const [cart, setCart] = useState<Record<string, number>>({});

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

  const setQty = (productId: string, qty: number) => {
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[productId];
      else next[productId] = qty;
      return next;
    });
  };

  const products = result?.ok ? result.products : [];
  const cartLines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => {
          const product = products.find((p) => p.id === id);
          return product ? { product, qty } : null;
        })
        .filter((l): l is { product: PublicProduct; qty: number } => l !== null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cart, result],
  );
  const cartCount = cartLines.reduce((sum, l) => sum + l.qty, 0);
  const cartTotal = cartLines.reduce((sum, l) => sum + l.qty * l.product.price, 0);

  const sendOrder = () => {
    if (!result?.ok || !result.whatsapp_number || cartLines.length === 0) return;
    const lines = cartLines.map(
      (l) =>
        `${l.qty}x ${l.product.name} — ${formatCurrency(l.qty * l.product.price, result.currency)}`,
    );
    const text = [
      t('orderGreeting'),
      '',
      ...lines,
      '',
      `${t('orderTotal')}: ${formatCurrency(cartTotal, result.currency)}`,
    ].join('\n');
    const url = `https://wa.me/${result.whatsapp_number}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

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
    <div
      className="mx-auto max-w-5xl px-4 py-10 sm:px-6"
      style={{ paddingBottom: cartCount > 0 ? '6.5rem' : undefined }}
    >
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
          {result.products.map((p) => {
            const qty = cart[p.id] ?? 0;
            const outOfStock = p.availability === 'out_of_stock';
            return (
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
                      variant={outOfStock ? 'destructive' : 'secondary'}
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

                  {!outOfStock &&
                    (qty === 0 ? (
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => setQty(p.id, 1)}
                      >
                        <Plus className="size-4" />
                        {t('addToCart')}
                      </Button>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label={t('decreaseQty')}
                          onClick={() => setQty(p.id, qty - 1)}
                        >
                          <Minus className="size-4" />
                        </Button>
                        <span className="min-w-[2ch] text-center font-medium text-foreground">
                          {qty}
                        </span>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label={t('increaseQty')}
                          onClick={() => setQty(p.id, qty + 1)}
                        >
                          <Plus className="size-4" />
                        </Button>
                      </div>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background/95 px-4 py-3 shadow-lg backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 sm:px-2">
            <p className="text-sm font-medium text-foreground">
              {t('cartSummary', {
                count: cartCount,
                total: formatCurrency(cartTotal, result.currency),
              })}
            </p>
            {result.whatsapp_number ? (
              <Button onClick={sendOrder}>
                <MessageCircle className="size-4" />
                {t('sendOrder')}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">{t('sendOrderUnavailable')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
