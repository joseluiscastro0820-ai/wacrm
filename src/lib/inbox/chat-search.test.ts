import { describe, expect, it } from "vitest";
import { findMatches, stepIndex } from "./chat-search";

const msgs = [
  { id: "a", content_text: "Hola, quiero el Café grande" },
  { id: "b", content_text: "Perfecto" },
  { id: "temp-1", content_text: "cafe pendiente" },
  { id: "c", content_text: null },
  { id: "d", content_text: "otro CAFE por favor" },
];

describe("findMatches", () => {
  it("finds case- and accent-insensitive matches in order", () => {
    expect(findMatches(msgs, "cafe")).toEqual(["a", "d"]);
  });
  it("ignores too-short queries", () => {
    expect(findMatches(msgs, "c")).toEqual([]);
    expect(findMatches(msgs, "  ")).toEqual([]);
  });
  it("skips temp and empty messages", () => {
    expect(findMatches(msgs, "pendiente")).toEqual([]);
  });
});

describe("stepIndex", () => {
  it("wraps around", () => {
    expect(stepIndex(0, 3, -1)).toBe(2);
    expect(stepIndex(2, 3, 1)).toBe(0);
    expect(stepIndex(1, 3, 1)).toBe(2);
  });
  it("handles empty", () => {
    expect(stepIndex(0, 0, 1)).toBe(0);
  });
});
