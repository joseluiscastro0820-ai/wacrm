import { describe, expect, it } from "vitest"
import { buildSnippet, escapeLike } from "./message-search"

describe("escapeLike", () => {
  it("escapes %, _ and backslash", () => {
    expect(escapeLike("50%_off\\x")).toBe("50\\%\\_off\\\\x")
  })
  it("leaves normal text alone", () => {
    expect(escapeLike("diadema")).toBe("diadema")
  })
})

describe("buildSnippet", () => {
  it("highlights the first case-insensitive match", () => {
    const s = buildSnippet("Hola, quiero una DIADEMA negra", "diadema", 40)
    expect(s.match).toBe("DIADEMA")
    expect(s.before).toBe("Hola, quiero una ")
    expect(s.after).toBe(" negra")
  })

  it("trims long text around the match with ellipses", () => {
    const text = "a".repeat(100) + " precio " + "b".repeat(100)
    const s = buildSnippet(text, "precio", 10)
    expect(s.match).toBe("precio")
    expect(s.before.startsWith("…")).toBe(true)
    expect(s.after.endsWith("…")).toBe(true)
  })

  it("collapses whitespace and newlines", () => {
    const s = buildSnippet("linea1\n\nlinea2   valor", "valor", 40)
    expect(s.before).toBe("linea1 linea2 ")
  })

  it("falls back to the start of the text without a match", () => {
    const s = buildSnippet("sin coincidencia", "zzz", 5)
    expect(s.match).toBe("")
    expect(s.after).toBe("sin coinci")
  })
})
