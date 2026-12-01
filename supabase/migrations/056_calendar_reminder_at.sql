-- Fase 6 Calendario (continuación, 2026-12-01): persiste en la propia
-- fila del deal la fecha en que el negocio reabre cuando un pedido se
-- confirmó fuera de horario (antes solo se enviaba a Google Calendar,
-- en src/lib/deals/conversation-cart.ts, y nunca se guardaba en
-- Postgres). La nueva pantalla Calendario dentro de la app
-- (src/app/(dashboard)/calendar/page.tsx) necesita esta fecha aunque
-- la cuenta no tenga Google Calendar conectado.
ALTER TABLE deals ADD COLUMN IF NOT EXISTS calendar_reminder_at TIMESTAMPTZ;
