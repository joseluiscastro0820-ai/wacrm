-- Pausa de la IA con duración: "Tomar control por 1 h / 4 h / 24 h".
-- NULL = pausa sin vencimiento (comportamiento anterior). Cuando vence, el
-- siguiente mensaje entrante devuelve la conversación a la IA (ver
-- src/lib/ai/auto-reply.ts); no hay tarea programada.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS ai_paused_until timestamptz;
