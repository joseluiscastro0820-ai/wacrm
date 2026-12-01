import type { Message } from '@/types'

/** How many messages the thread loads per page (latest first). */
export const MESSAGE_PAGE_SIZE = 50

const isTemp = (m: Message) => m.id.startsWith('temp-')
const ts = (m: Message) => Date.parse(m.created_at)

/**
 * Merge a freshly fetched "latest page" into what the thread already
 * shows, so reopening a cached conversation or resyncing never throws
 * away older pages the agent already scrolled back to.
 *
 * - Empty fresh page  -> empty (history was reset/deleted).
 * - Different or no previous conversation, or the page is not full
 *   (the whole history fit in it) -> just the fresh page.
 * - Otherwise keep the previously loaded messages that are OLDER than
 *   the fresh window and replace everything inside the window with the
 *   fresh rows (so deletions/status changes inside it are picked up).
 *
 * Optimistic `temp-` rows are dropped, same as a plain refetch did.
 */
export function mergeLatestMessages(
  prev: Message[],
  fresh: Message[],
  pageSize: number = MESSAGE_PAGE_SIZE,
): Message[] {
  if (fresh.length === 0) return []
  const real = prev.filter((m) => !isTemp(m))
  if (
    real.length === 0 ||
    real[0].conversation_id !== fresh[0].conversation_id ||
    fresh.length < pageSize
  ) {
    return fresh
  }
  const windowStart = ts(fresh[0])
  const older = real.filter((m) => ts(m) < windowStart)
  return older.length > 0 ? [...older, ...fresh] : fresh
}

/** Prepend an older page, skipping anything already present. */
export function prependOlderMessages(prev: Message[], older: Message[]): Message[] {
  if (older.length === 0) return prev
  const known = new Set(prev.map((m) => m.id))
  const add = older.filter((m) => !known.has(m.id))
  return add.length > 0 ? [...add, ...prev] : prev
}
