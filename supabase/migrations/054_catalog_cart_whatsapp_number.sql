-- ============================================================
-- 054_catalog_cart_whatsapp_number.sql
--
-- Adds whatsapp_config.display_phone_number (plain text, public-safe
-- — it's the same number customers already see when messaging the
-- business on WhatsApp, nothing like the encrypted access_token) and
-- exposes it from get_public_catalog (051) as `whatsapp_number`
-- (digits only, no "+"/spaces) so the public catalog page's new cart
-- can build a wa.me deep link without ever touching the encrypted
-- token. Populated going forward by POST /api/whatsapp/config; older
-- rows are backfilled once, manually, from the already-Meta-verified
-- phone_info the GET handler already fetches.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

ALTER TABLE whatsapp_config ADD COLUMN IF NOT EXISTS display_phone_number text;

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
  v_whatsapp_number TEXT;
BEGIN
  SELECT * INTO v_account FROM accounts WHERE id = p_account_id;

  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'reason', 'not_found');
  END IF;

  SELECT regexp_replace(display_phone_number, '\D', '', 'g')
  INTO v_whatsapp_number
  FROM whatsapp_config
  WHERE account_id = p_account_id;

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
    'whatsapp_number', NULLIF(v_whatsapp_number, ''),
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
