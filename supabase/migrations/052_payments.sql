-- ============================================================
-- 052_payments.sql — Fase 4 (Pagos): payment instructions +
-- pending payment-proof review.
--
-- Two pieces, mirroring existing conventions exactly:
--
-- 1. accounts.payment_instructions (TEXT, nullable) — admin-set text
--    (bank account, Nequi/Daviplata, etc.) the AI's own
--    send_payment_instructions tool reads and relays VERBATIM to the
--    customer. The AI NEVER invents payment details: if this is null,
--    the tool refuses and hands off to a human instead. Edited from
--    Settings → Pedidos (DealsSettings), same place as
--    default_delivery_fee.
--
-- 2. payment_proofs — a pending-review queue, same shape as `returns`
--    (042): a customer tells the AI "ya pagué" (submit_payment_proof
--    tool), optionally with a photo already in the conversation, and
--    it sits here as 'pending' until a human approves or rejects it
--    from Acciones. This is THE non-negotiable control point: the AI
--    can file a payment claim, but only a human marks it approved —
--    and approving is what flips deals.status to 'won' (the same
--    status the existing "Pedidos por despachar" section of Acciones
--    already filters on), not anything the AI tools above ever touch.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS payment_instructions TEXT;

COMMENT ON COLUMN accounts.payment_instructions IS
  'Admin-set payment instructions (bank account, Nequi/Daviplata, etc.), relayed verbatim by the AI''s send_payment_instructions tool. Null = not configured yet, in which case the tool refuses to invent anything and hands off to a human instead.';

CREATE TABLE IF NOT EXISTS payment_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  proof_image_url TEXT,
  customer_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status = ANY (ARRAY['pending', 'approved', 'rejected'])),
  reviewed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payment_proofs_account_status_idx
  ON payment_proofs (account_id, status);

ALTER TABLE payment_proofs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_proofs_select ON payment_proofs;
CREATE POLICY payment_proofs_select ON payment_proofs
  FOR SELECT USING (is_account_member(account_id));

DROP POLICY IF EXISTS payment_proofs_insert ON payment_proofs;
CREATE POLICY payment_proofs_insert ON payment_proofs
  FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'::account_role_enum));

DROP POLICY IF EXISTS payment_proofs_update ON payment_proofs;
CREATE POLICY payment_proofs_update ON payment_proofs
  FOR UPDATE USING (is_account_member(account_id, 'agent'::account_role_enum));

DROP POLICY IF EXISTS payment_proofs_delete ON payment_proofs;
CREATE POLICY payment_proofs_delete ON payment_proofs
  FOR DELETE USING (is_account_member(account_id, 'admin'::account_role_enum));
