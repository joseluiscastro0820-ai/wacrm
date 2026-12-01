/**
 * Decides whether the message thread should jump to the bottom after its
 * `messages` array changed. Before, EVERY change (a delivered/read tick,
 * a refresh that returned identical rows, a status update from another
 * chat) yanked the view to the bottom, even while the agent was reading
 * older messages.
 */
export interface AutoScrollInput {
  /** A different conversation was opened. */
  convChanged: boolean
  /** The thread already had messages before this change. */
  hadMessages: boolean
  /** The last message id differs from before (a new message arrived/was sent). */
  lastChanged: boolean
  /** The last message is the agent's own optimistic `temp-` send. */
  lastIsOptimistic: boolean
  /** Pixels between the bottom of the viewport and the end of the list. */
  distanceFromBottom: number
}

/** Within this distance the agent counts as "following" the conversation. */
export const NEAR_BOTTOM_PX = 300

export function shouldAutoScroll(input: AutoScrollInput): boolean {
  if (input.convChanged || !input.hadMessages) return true
  // In-place changes (status ticks, reactions, identical refresh): keep position.
  if (!input.lastChanged) return false
  return input.lastIsOptimistic || input.distanceFromBottom <= NEAR_BOTTOM_PX
}
