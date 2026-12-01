-- 059_conversation_events.sql
-- Timeline of notable events per conversation, shown inside the Inbox
-- thread next to the messages (stage moved, deal won/lost, conversation
-- assigned, AI paused/resumed, AI handed off to a human).
--
-- Events are written ONLY by AFTER-UPDATE triggers, so every code path
-- (kanban, Acciones, AI tools, webhook, API) is captured without touching
-- the application. Triggers run only when the relevant column actually
-- changes (WHEN clause) and swallow their own errors, so logging can never
-- block or fail the original update. Clients can read events of their
-- account (RLS) but cannot write them.

CREATE TABLE IF NOT EXISTS public.conversation_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  type            text NOT NULL CHECK (type IN (
                    'stage_changed', 'deal_status', 'assigned',
                    'ai_paused', 'ai_resumed', 'ai_handoff')),
  payload         jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id   uuid,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS conversation_events_conv_created_idx
  ON public.conversation_events (conversation_id, created_at);

ALTER TABLE public.conversation_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conversation_events_select ON public.conversation_events;
CREATE POLICY conversation_events_select ON public.conversation_events
  FOR SELECT TO authenticated
  USING (public.is_account_member(account_id));

GRANT SELECT ON public.conversation_events TO authenticated;

-- Live updates in the open thread.
ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_events;

-- ---------------------------------------------------------------------
-- conversations: assignment, AI pause/resume, AI handoff
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_conversation_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    IF OLD.assigned_agent_id IS DISTINCT FROM NEW.assigned_agent_id THEN
      INSERT INTO conversation_events (account_id, conversation_id, type, payload, actor_user_id)
      VALUES (NEW.account_id, NEW.id, 'assigned',
              jsonb_build_object('from', OLD.assigned_agent_id, 'to', NEW.assigned_agent_id),
              auth.uid());
    END IF;

    IF OLD.ai_autoreply_disabled IS DISTINCT FROM NEW.ai_autoreply_disabled THEN
      INSERT INTO conversation_events (account_id, conversation_id, type, payload, actor_user_id)
      VALUES (NEW.account_id, NEW.id,
              CASE WHEN COALESCE(NEW.ai_autoreply_disabled, false) THEN 'ai_paused' ELSE 'ai_resumed' END,
              '{}'::jsonb, auth.uid());
    END IF;

    IF OLD.ai_handoff_summary IS DISTINCT FROM NEW.ai_handoff_summary
       AND COALESCE(NEW.ai_handoff_summary, '') <> '' THEN
      INSERT INTO conversation_events (account_id, conversation_id, type, payload, actor_user_id)
      VALUES (NEW.account_id, NEW.id, 'ai_handoff',
              jsonb_build_object('summary', NEW.ai_handoff_summary), auth.uid());
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- never block the original update
  END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.log_conversation_events() FROM PUBLIC;

DROP TRIGGER IF EXISTS log_conversation_events ON public.conversations;
CREATE TRIGGER log_conversation_events
  AFTER UPDATE ON public.conversations
  FOR EACH ROW
  WHEN (OLD.assigned_agent_id IS DISTINCT FROM NEW.assigned_agent_id
     OR OLD.ai_autoreply_disabled IS DISTINCT FROM NEW.ai_autoreply_disabled
     OR OLD.ai_handoff_summary IS DISTINCT FROM NEW.ai_handoff_summary)
  EXECUTE FUNCTION public.log_conversation_events();

-- ---------------------------------------------------------------------
-- deals: stage moves and won/lost status, shown on the contact's conversation
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_deal_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conv uuid;
  v_from text;
  v_to   text;
BEGIN
  BEGIN
    SELECT id INTO v_conv
      FROM conversations
     WHERE contact_id = NEW.contact_id AND account_id = NEW.account_id
     ORDER BY last_message_at DESC NULLS LAST
     LIMIT 1;
    IF v_conv IS NULL THEN
      RETURN NULL;
    END IF;

    IF OLD.stage_id IS DISTINCT FROM NEW.stage_id THEN
      SELECT name INTO v_from FROM pipeline_stages WHERE id = OLD.stage_id;
      SELECT name INTO v_to   FROM pipeline_stages WHERE id = NEW.stage_id;
      INSERT INTO conversation_events (account_id, conversation_id, type, payload, actor_user_id)
      VALUES (NEW.account_id, v_conv, 'stage_changed',
              jsonb_build_object('deal_id', NEW.id, 'deal_title', NEW.title,
                                 'order_code', NEW.order_code, 'from', v_from, 'to', v_to),
              auth.uid());
    END IF;

    IF OLD.status IS DISTINCT FROM NEW.status THEN
      INSERT INTO conversation_events (account_id, conversation_id, type, payload, actor_user_id)
      VALUES (NEW.account_id, v_conv, 'deal_status',
              jsonb_build_object('deal_id', NEW.id, 'deal_title', NEW.title,
                                 'order_code', NEW.order_code, 'from', OLD.status, 'to', NEW.status),
              auth.uid());
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- never block the original update
  END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.log_deal_events() FROM PUBLIC;

DROP TRIGGER IF EXISTS log_deal_events ON public.deals;
CREATE TRIGGER log_deal_events
  AFTER UPDATE ON public.deals
  FOR EACH ROW
  WHEN (OLD.stage_id IS DISTINCT FROM NEW.stage_id
     OR OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.log_deal_events();
