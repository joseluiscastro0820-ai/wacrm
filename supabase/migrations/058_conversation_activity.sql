-- 058_conversation_activity.sql
-- Read-only helper for the Inbox tabs "Esperando" (customer waiting for a
-- reply) and the "por vencer" filter (24 h WhatsApp window about to close).
--
-- Returns, per conversation the caller can see (RLS applies: SECURITY
-- INVOKER), the time of the customer's last message and of the team's
-- last reply (human agent or AI bot). Uses the composite index
-- messages(conversation_id, created_at) from 057. No data is written and
-- no existing table or trigger changes.

CREATE OR REPLACE FUNCTION public.get_conversation_activity()
RETURNS TABLE (
  conversation_id uuid,
  last_inbound_at timestamptz,
  last_team_out_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    c.id,
    (SELECT max(m.created_at) FROM messages m
      WHERE m.conversation_id = c.id AND m.sender_type = 'customer'),
    (SELECT max(m.created_at) FROM messages m
      WHERE m.conversation_id = c.id AND m.sender_type IN ('agent', 'bot'))
  FROM conversations c;
$$;

GRANT EXECUTE ON FUNCTION public.get_conversation_activity() TO authenticated;
