import { describe, expect, it } from "vitest"
import { isPinned, sortPinnedFirst } from "./pinned"

const c = (id: string, pinned_at?: string | null) => ({ id, pinned_at })

describe("sortPinnedFirst", () => {
  it("returns the same array when nothing is pinned", () => {
    const list = [c("a"), c("b")]
    expect(sortPinnedFirst(list)).toBe(list)
  })

  it("puts pinned first, most recently pinned on top, rest keep order", () => {
    const list = [
      c("a"),
      c("b", "2026-01-01T00:00:00Z"),
      c("c"),
      c("d", "2026-02-01T00:00:00Z"),
    ]
    expect(sortPinnedFirst(list).map((x) => x.id)).toEqual(["d", "b", "a", "c"])
  })

  it("treats null/empty pinned_at as not pinned", () => {
    expect(isPinned(c("a", null))).toBe(false)
    expect(isPinned(c("a", ""))).toBe(false)
    expect(isPinned(c("a", "2026-01-01T00:00:00Z"))).toBe(true)
  })

  it("does not mutate the input", () => {
    const list = [c("a"), c("b", "2026-01-01T00:00:00Z")]
    sortPinnedFirst(list)
    expect(list.map((x) => x.id)).toEqual(["a", "b"])
  })
})
