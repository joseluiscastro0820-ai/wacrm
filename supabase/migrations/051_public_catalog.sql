-- ============================================================
-- 051_public_catalog.sql — public read-only product catalog
--
-- Lets an anonymous visitor (a customer who received the catalog
-- link/QR over WhatsApp — see the send_catalog tool in
-- src/lib/ai/tools.ts) view a business's active products at
-- /catalog/<account_id>, without exposing anything beyond what a
-- printed catalog would show.
--
-- Same SECURITY DEFINER + anon-grant pattern as peek_invitation
-- (019_invitation_rpcs.sql): RLS on accounts/products correctly
-- blocks an anonymous SELECT, so this RPC is the one deliberate,
-- narrow hole — it returns a fixed-shape JSON with only
-- catalog-safe fields. Exact stock_quantity is NEVER returned (a
-- competitor scraping the public URL shouldn't learn exact
-- inventory counts) — only a derived availability label, using the
-- same thresholds the dashboard's own catalog page already shows.
--
-- Idempotent — safe to run multiple times.
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_public_catalog(
  p_account_id UUID
) RETURNS JSON
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account accounts%ROWTYPE;
  v_products JSON;
BEGIN
  SELECT * INTO v_account FROM accounts WHERE id = p_account_id;

  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'reason', 'not_found');
  END IF;

  SELECT COALESCE(
    json_agg(row_to_json(p) ORDER BY p.category NULLS LAST, p.name),
    '[]'::json
  )
  INTO v_products
  FROM (
    SELECT
      id,
      name,
      category,
      description,
      price,
      currency,
      image_url,
      CASE
        WHEN NOT track_stock THEN 'made_to_order'
        WHEN stock_quantity <= 0 THEN 'out_of_stock'
        WHEN stock_quantity <= low_stock_threshold THEN 'low_stock'
        ELSE 'in_stock'
      END AS availability
    FROM products
    WHERE account_id = p_account_id
      AND is_active = true
  ) p;

  RETURN json_build_object(
    'ok', true,
    'account_name', v_account.name,
    'currency', v_account.default_currency,
    'products', v_products
  );
END;
$$;

ALTER FUNCTION public.get_public_catalog(UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_public_catalog(UUID) FROM PUBLIC;
-- `anon` so the public /catalog/<account_id> page can call this
-- without a session; `authenticated` too (the account's own staff
-- may open the public link to preview it while logged in).
GRANT EXECUTE ON FUNCTION public.get_public_catalog(UUID) TO anon, authenticated;
