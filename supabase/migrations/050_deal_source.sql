-- ============================================================
-- 050_deal_source.sql
--
-- Adds deals.source so the AI's conversational cart (add_to_cart /
-- remove_from_cart / view_cart / confirm_order in src/lib/ai/tools.ts)
-- can find "my own in-progress draft order for this conversation"
-- without mistaking a human-made deal (DealForm) for one of its own.
--
-- 'ai_cart' = created by the AI cart tools. Null = created by a human.
-- Idempotent — safe to re-run.
-- ============================================================

ALTER TABLE deals ADD COLUMN IF NOT EXISTS source TEXT;

COMMENT ON COLUMN deals.source IS
  'Where this deal came from, e.g. ''ai_cart'' for an order the AI auto-reply agent created via the conversational cart tools (add_to_cart/confirm_order). Null = created by a human (DealForm). Lets the cart tools find "my own in-progress draft order for this conversation" without mistaking a human-made deal for one.';
