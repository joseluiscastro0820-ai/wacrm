/**
 * Desktop keyboard shortcuts for the inbox list. Pure so the rules (never
 * hijack typing, never steal browser combos) are unit-tested.
 *
 *   /            focus the search box
 *   Alt + Down   next conversation in the visible list
 *   Alt + Up     previous conversation
 *   Esc          (inside the search box) clear it and leave the box
 */

export type ShortcutAction = "focus-search" | "next" | "prev"

export interface KeyLike {
  key: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

export interface TargetLike {
  tagName?: string
  isContentEditable?: boolean
}

/** True when the keystroke is going into a text field (don't hijack it). */
export function isTypingTarget(target: TargetLike | null | undefined): boolean {
  if (!target) return false
  if (target.isContentEditable) return true
  const tag = (target.tagName ?? "").toUpperCase()
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
}

export function resolveShortcut(
  e: KeyLike,
  typing: boolean,
): ShortcutAction | null {
  // Alt+Arrow works even while typing: it has no text-editing meaning.
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    if (e.key === "ArrowDown") return "next"
    if (e.key === "ArrowUp") return "prev"
    return null
  }
  if (typing) return null
  if (e.key === "/" && !e.altKey && !e.ctrlKey && !e.metaKey) {
    return "focus-search"
  }
  return null
}

/**
 * Id of the conversation to open next/previous. With nothing active, "next"
 * opens the first and "prev" the last. Stops at the ends (no wrap-around).
 */
export function neighborId(
  ids: string[],
  activeId: string | null | undefined,
  dir: "next" | "prev",
): string | null {
  if (ids.length === 0) return null
  const i = activeId ? ids.indexOf(activeId) : -1
  if (i === -1) return dir === "next" ? ids[0] : ids[ids.length - 1]
  const j = dir === "next" ? i + 1 : i - 1
  return j >= 0 && j < ids.length ? ids[j] : ids[i]
}
