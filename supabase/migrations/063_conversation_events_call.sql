-- Llamadas entrantes de WhatsApp: el CRM no contesta llamadas de voz, asi que
-- las rechaza y avisa por escrito. Cada llamada queda como evento en el hilo.
ALTER TABLE public.conversation_events
  DROP CONSTRAINT IF EXISTS conversation_events_type_check;
ALTER TABLE public.conversation_events
  ADD CONSTRAINT conversation_events_type_check
  CHECK (type IN ('stage_changed','deal_status','assigned','ai_paused','ai_resumed','ai_handoff','call'));

-- Meta puede entregar el mismo webhook dos veces: un evento por llamada.
CREATE UNIQUE INDEX IF NOT EXISTS conversation_events_call_id_uidx
  ON public.conversation_events ((payload->>'call_id'))
  WHERE type = 'call';
