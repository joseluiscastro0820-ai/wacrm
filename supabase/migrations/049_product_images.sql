-- ============================================================
-- 049_product_images.sql
--
-- Jose asked (2026-11-29) for the Catálogo to carry a product photo,
-- matching his own characterization of a "catálogo profesional":
-- photo + price + description + stock + low-stock, all already present
-- except the photo. This is independent of Servi POS's own inventory —
-- same conceptual pattern (stock, low-stock threshold), separate data,
-- separate Supabase project. No cross-project sync is implied here.
--
-- 1. products.image_url — nullable public URL, same shape as every
--    other media field in this app (chat/flow attachments): a plain
--    TEXT column holding a Supabase Storage public URL, not a FK to a
--    media table. Null = no photo yet; the Catálogo UI and the
--    virtual-catalog/QR feature (Agent Bot) both fall back to a
--    placeholder icon when absent.
--
-- 2. `product-images` Storage bucket — mirrors `chat-media` (migration
--    023) and `flow-media` (migration 016/020) exactly: public reads
--    (so a WhatsApp-sent catalog link/QR can resolve the image without
--    auth), account-scoped writes via the `account-<account_id>` path
--    prefix. Images only, 5 MB cap (matches MEDIA_MAX_BYTES_BY_KIND.image
--    in src/lib/storage/upload-media.ts, the same ceiling already used
--    for inbox/flow image attachments).
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1. Product photo -------------------------------------------
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;

COMMENT ON COLUMN products.image_url IS
  'Public Supabase Storage URL of the product photo (bucket product-images). Null = no photo yet.';

-- 2. product-images storage bucket ----------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  TRUE,
  5242880, -- 5 MB, same cap as every other image upload in this app
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Storage RLS — account-scoped writes, public reads --------
-- Same predicate shape as migrations 020/023.
DROP POLICY IF EXISTS "Product images are publicly readable" ON storage.objects;
CREATE POLICY "Product images are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Members can upload product images" ON storage.objects;
CREATE POLICY "Members can upload product images"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'product-images'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Members can update product images" ON storage.objects;
CREATE POLICY "Members can update product images"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'product-images'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Members can delete product images" ON storage.objects;
CREATE POLICY "Members can delete product images"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'product-images'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );
