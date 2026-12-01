/** Helpers for searching inside message bodies from the inbox list. */

export const MESSAGE_SEARCH_MIN_CHARS = 3
export const MESSAGE_SEARCH_LIMIT = 30

/** Escape LIKE wildcards so user input is matched literally. */
export function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, (ch) => "\\" + ch)
}

export interface Snippet {
  before: string
  match: string
  after: string
}

/**
 * Cut a short window of `text` around the first case-insensitive match of
 * `query`, so a long message shows just the relevant part. When there is no
 * match (shouldn't happen for hits) the start of the text is returned.
 */
export function buildSnippet(text: string, query: string, radius = 40): Snippet {
  const flat = text.replace(/\s+/g, " ").trim()
  const q = query.trim()
  const idx = q ? flat.toLowerCase().indexOf(q.toLowerCase()) : -1
  if (idx === -1) {
    return { before: "", match: "", after: flat.slice(0, radius * 2) }
  }
  const start = Math.max(0, idx - radius)
  const end = Math.min(flat.length, idx + q.length + radius)
  return {
    before: (start > 0 ? "…" : "") + flat.slice(start, idx),
    match: flat.slice(idx, idx + q.length),
    after: flat.slice(idx + q.length, end) + (end < flat.length ? "…" : ""),
  }
}
