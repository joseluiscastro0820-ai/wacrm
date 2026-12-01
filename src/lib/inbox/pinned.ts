/**
 * Pinned chats stay on top of the conversation list. Pinned rows are ordered
 * by pin time (most recently pinned first); the rest keep their incoming
 * order (the list is already sorted by last message).
 */
export interface Pinnable {
  pinned_at?: string | null
}

export function isPinned(c: Pinnable): boolean {
  return !!c.pinned_at
}

export function sortPinnedFirst<T extends Pinnable>(list: T[]): T[] {
  if (!list.some(isPinned)) return list
  const pinned = list
    .filter(isPinned)
    .sort(
      (a, b) =>
        new Date(b.pinned_at as string).getTime() -
        new Date(a.pinned_at as string).getTime(),
    )
  const rest = list.filter((c) => !isPinned(c))
  return [...pinned, ...rest]
}
