/** Per-conversation timestamps from the `get_conversation_activity()` RPC. */
export interface ConversationActivity {
  last_inbound_at: string | null
  last_team_out_at: string | null
}

/** WhatsApp lets the business free-text reply within 24 h of the customer's last message. */
export const SESSION_WINDOW_HOURS = 24
/** "Por vencer": the window closes within this many hours. */
export const EXPIRING_SOON_HOURS = 4

const HOUR_MS = 60 * 60 * 1000

/** The customer wrote last and nobody on the team (agent or AI) has answered since. */
export function isWaitingForReply(a: ConversationActivity | undefined): boolean {
  if (!a?.last_inbound_at) return false
  if (!a.last_team_out_at) return true
  return Date.parse(a.last_inbound_at) > Date.parse(a.last_team_out_at)
}

/**
 * The 24 h reply window is still open but closes within EXPIRING_SOON_HOURS,
 * so the agent should answer before only templates are allowed.
 */
export function isWindowExpiringSoon(
  a: ConversationActivity | undefined,
  now: number = Date.now(),
): boolean {
  if (!a?.last_inbound_at) return false
  const closesAt = Date.parse(a.last_inbound_at) + SESSION_WINDOW_HOURS * HOUR_MS
  const remaining = closesAt - now
  return remaining > 0 && remaining <= EXPIRING_SOON_HOURS * HOUR_MS
}
