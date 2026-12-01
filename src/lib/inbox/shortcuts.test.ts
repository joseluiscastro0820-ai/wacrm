import { describe, expect, it } from "vitest"
import { isTypingTarget, neighborId, resolveShortcut } from "./shortcuts"

const key = (k: string, mods: Partial<Record<string, boolean>> = {}) => ({
  key: k,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...mods,
})

describe("isTypingTarget", () => {
  it("detects text fields and contenteditable", () => {
    expect(isTypingTarget({ tagName: "INPUT" })).toBe(true)
    expect(isTypingTarget({ tagName: "textarea" })).toBe(true)
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true)
  })
  it("is false for other elements and null", () => {
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})

describe("resolveShortcut", () => {
  it("/ focuses search when not typing", () => {
    expect(resolveShortcut(key("/"), false)).toBe("focus-search")
  })
  it("/ is left alone while typing (it's a character)", () => {
    expect(resolveShortcut(key("/"), true)).toBeNull()
  })
  it("Alt+Arrow navigates, even while typing", () => {
    expect(resolveShortcut(key("ArrowDown", { altKey: true }), true)).toBe("next")
    expect(resolveShortcut(key("ArrowUp", { altKey: true }), false)).toBe("prev")
  })
  it("does not steal other Alt/Ctrl/Meta combos", () => {
    expect(resolveShortcut(key("ArrowDown", { altKey: true, ctrlKey: true }), false)).toBeNull()
    expect(resolveShortcut(key("/", { ctrlKey: true }), false)).toBeNull()
    expect(resolveShortcut(key("ArrowLeft", { altKey: true }), false)).toBeNull()
  })
})

describe("neighborId", () => {
  const ids = ["a", "b", "c"]
  it("moves next/prev", () => {
    expect(neighborId(ids, "a", "next")).toBe("b")
    expect(neighborId(ids, "c", "prev")).toBe("b")
  })
  it("stops at the ends", () => {
    expect(neighborId(ids, "c", "next")).toBe("c")
    expect(neighborId(ids, "a", "prev")).toBe("a")
  })
  it("with nothing active: next=first, prev=last", () => {
    expect(neighborId(ids, null, "next")).toBe("a")
    expect(neighborId(ids, undefined, "prev")).toBe("c")
    expect(neighborId(ids, "zzz", "next")).toBe("a")
  })
  it("empty list gives null", () => {
    expect(neighborId([], "a", "next")).toBeNull()
  })
})
