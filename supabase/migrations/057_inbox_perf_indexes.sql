-- Fase 1 de rendimiento del inbox (2026-12-01): indices compuestos que
-- coinciden con las consultas reales del inbox (hilo ordenado por created_at,
-- lista ordenada por last_message_at dentro de una cuenta). Son aditivos: los
-- indices existentes se conservan.
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_conversations_account_last_message
  ON public.conversations (account_id, last_message_at DESC);
