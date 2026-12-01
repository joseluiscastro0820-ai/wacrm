import { describe, expect, it } from "vitest"
import {
  buildTimeline,
  str,
  upsertById,
  type TimelineEvent,
  type TimelineNote,
} from "./timeline"

const msg = (id: string, created_at: string) => ({ id, created_at })
const note = (id: string, created_at: string): TimelineNote => ({
  id,
  created_at,
  note_text: "n",
  user_id: null,
})
const ev = (id: string, created_at: string): TimelineEvent => ({
  id,
  created_at,
  type: "ai_paused",
  payload: {},
  actor_user_id: null,
})

describe("buildTimeline", () => {
  it("interleaves messages, notes and events by created_at", () => {
    const out = buildTimeline(
      [msg("m1", "2026-01-01T10:00:00Z"), msg("m2", "2026-01-01T10:10:00Z")],
      [note("n1", "2026-01-01T10:05:00Z")],
      [ev("e1", "2026-01-01T10:07:00Z")],
    )
    expect(out.map((i) => i.id)).toEqual(["m1", "n1", "e1", "m2"])
    expect(out.map((i) => i.kind)).toEqual(["message", "note", "event", "message"])
  })

  it("keeps a stable order on equal timestamps: message, event, note", () => {
    const t = "2026-01-01T10:00:00Z"
    const out = buildTimeline([msg("m", t)], [note("n", t)], [ev("e", t)])
    expect(out.map((i) => i.id)).toEqual(["m", "e", "n"])
  })

  it("hides notes/events older than `since` (unloaded history)", () => {
    const out = buildTimeline(
      [msg("m1", "2026-01-02T00:00:00Z")],
      [note("old", "2026-01-01T00:00:00Z"), note("new", "2026-01-02T01:00:00Z")],
      [ev("oldE", "2026-01-01T12:00:00Z")],
      "2026-01-02T00:00:00Z",
    )
    expect(out.map((i) => i.id)).toEqual(["m1", "new"])
  })

  it("shows everything when since is null", () => {
    const out = buildTimeline([], [note("a", "2020-01-01T00:00:00Z")], [], null)
    expect(out).toHaveLength(1)
  })

  it("handles empty input", () => {
    expect(buildTimeline([], [], [])).toEqual([])
  })
})

describe("upsertById", () => {
  it("appends new rows and replaces existing ones", () => {
    const a = [{ id: "1", v: 1 }]
    expect(upsertById(a, { id: "2", v: 2 })).toHaveLength(2)
    expect(upsertById(a, { id: "1", v: 9 })).toEqual([{ id: "1", v: 9 }])
  })
})

describe("str", () => {
  it("returns non-empty strings only", () => {
    expect(str("x")).toBe("x")
    expect(str("  ")).toBeNull()
    expect(str(3)).toBeNull()
    expect(str(null)).toBeNull()
  })
})
