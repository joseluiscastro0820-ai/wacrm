-- ============================================================
-- 055_calendar_integration.sql — Fase 6 (Integraciones): Google
-- Calendar real, para dos casos confirmados por Jose (2026-11-30):
--
-- 1. Pedido confirmado fuera de horario (isWithinBusinessHours() en
--    src/lib/time/business-hours.ts) — hoy el cliente solo recibe una
--    nota de texto ("se revisará cuando abra el negocio"); no hay
--    ningún recordatorio real para el dueño. Con esto, se crea un
--    evento en su Google Calendar para que no se le pierda.
-- 2. Pedido con fecha de entrega futura pedida por el cliente — nuevo
--    campo deals.requested_delivery_at, capturado por confirm_order
--    cuando el cliente la menciona.
--
-- calendar_integrations guarda la conexión OAuth de una cuenta con
-- Google (un refresh token cifrado, igual que whatsapp_config guarda
-- el access token de Meta cifrado — mismo patrón de cifrado AES-256-GCM
-- de src/lib/whatsapp/encryption.ts, reutilizado tal cual).
--
-- NOTA (2026-11-30): esta migración se aplicó manualmente en el SQL
-- Editor de Supabase porque apply_migration via MCP se quedó esperando
-- una confirmación que no llegó a renderizarse. Este archivo queda
-- como la fuente de verdad versionada en el repo.
--
-- Idempotente — seguro de correr varias veces.
-- ============================================================

CREATE TABLE IF NOT EXISTS calendar_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'google'
    CHECK (provider = 'google'),
  google_account_email TEXT,
  access_token_encrypted TEXT,
  refresh_token_encrypted TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  connected_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, provider)
);

COMMENT ON TABLE calendar_integrations IS
  'One Google Calendar OAuth connection per account (bring-your-own, same shape as the AI provider keys). refresh_token_encrypted is AES-256-GCM via src/lib/whatsapp/encryption.ts — never selected into client-facing queries, only read server-side by src/lib/calendar/*.';

CREATE INDEX IF NOT EXISTS calendar_integrations_account_idx
  ON calendar_integrations (account_id);

ALTER TABLE calendar_integrations ENABLE ROW LEVEL SECURITY;

-- Same shape as whatsapp_config (017): any member can see THAT it's
-- connected (app code must avoid selecting the token columns on the
-- client), only admin can connect/disconnect.
DROP POLICY IF EXISTS calendar_integrations_select ON calendar_integrations;
CREATE POLICY calendar_integrations_select ON calendar_integrations
  FOR SELECT USING (is_account_member(account_id));

DROP POLICY IF EXISTS calendar_integrations_insert ON calendar_integrations;
CREATE POLICY calendar_integrations_insert ON calendar_integrations
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'::account_role_enum));

DROP POLICY IF EXISTS calendar_integrations_update ON calendar_integrations;
CREATE POLICY calendar_integrations_update ON calendar_integrations
  FOR UPDATE USING (is_account_member(account_id, 'admin'::account_role_enum));

DROP POLICY IF EXISTS calendar_integrations_delete ON calendar_integrations;
CREATE POLICY calendar_integrations_delete ON calendar_integrations
  FOR DELETE USING (is_account_member(account_id, 'admin'::account_role_enum));

-- updated_at trigger — same helper every other table in this schema uses
-- (defined in 001_initial_schema.sql as update_updated_at_column(), not
-- set_updated_at() — that was a naming mistake in an earlier draft of
-- this migration, caught when Jose ran it and Postgres returned
-- "function set_updated_at() does not exist").
DROP TRIGGER IF EXISTS calendar_integrations_set_updated_at ON calendar_integrations;
CREATE TRIGGER calendar_integrations_set_updated_at
  BEFORE UPDATE ON calendar_integrations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Caso 2: fecha de entrega futura pedida por el cliente, capturada por
-- confirm_order (src/lib/deals/conversation-cart.ts) cuando aplica.
-- calendar_event_id guarda el id del evento creado en Google Calendar
-- para ese pedido, por si luego hay que actualizarlo/borrarlo (ej. al
-- cancelar el pedido).
ALTER TABLE deals ADD COLUMN IF NOT EXISTS requested_delivery_at TIMESTAMPTZ;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS calendar_event_id TEXT;

COMMENT ON COLUMN deals.requested_delivery_at IS
  'Fecha/hora de entrega pedida por el cliente durante la conversación (Fase 6, Calendar). Null = sin fecha específica pedida.';
COMMENT ON COLUMN deals.calendar_event_id IS
  'Id del evento en Google Calendar creado para este pedido (fuera de horario y/o fecha de entrega futura). Null = no se creó ninguno (cuenta sin Calendar conectado, o no aplicaba).';
