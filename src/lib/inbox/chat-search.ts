/**
 * Pure helpers for the in-chat search bar (search inside one open
 * conversation, with previous/next navigation).
 */

export const CHAT_SEARCH_MIN_CHARS = 2;

/** Request from the list's message search: open a chat and land on one message. */
export interface ChatJumpTarget {
  conversationId: string;
  messageId: string;
  query: string;
  /** Changes on every request so jumping twice to the same message re-fires. */
  nonce: number;
}

interface SearchableMessage {
  id: string;
  content_text?: string | null;
}

/** Lowercase + strip accents so "cafe" finds "café". */
function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Ids of the messages whose text contains the query, in the order given
 * (oldest first, like the thread). Temp (optimistic) messages are skipped.
 */
export function findMatches(
  messages: SearchableMessage[],
  query: string,
): string[] {
  const q = fold(query.trim());
  if (q.length < CHAT_SEARCH_MIN_CHARS) return [];
  const out: string[] = [];
  for (const m of messages) {
    if (m.id.startsWith("temp-")) continue;
    const text = m.content_text;
    if (!text) continue;
    if (fold(text).includes(q)) out.push(m.id);
  }
  return out;
}

/** Move through `total` results with wrap-around. -1 = previous, 1 = next. */
export function stepIndex(current: number, total: number, dir: 1 | -1): number {
  if (total <= 0) return 0;
  return (current + dir + total) % total;
}
