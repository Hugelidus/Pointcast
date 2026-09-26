import { describe, expect, it } from "vitest";
import { DEFAULT_DEICTICS, DEICTICS_EN, DEICTICS_ES, isDeictic, normalizeWord } from "./deictics";

describe("normalizeWord", () => {
  it.each([
    ["Esto,", "esto"],
    ["Aquí", "aqui"],
    [" This.", "this"],
    ["¿Ahí?", "ahi"],
    ["«Allí»", "alli"],
    ["  acá...  ", "aca"],
    ["I'd", "id"],
    ["", ""],
    ["...", ""],
  ])("%j -> %j", (input, expected) => {
    expect(normalizeWord(input)).toBe(expected);
  });
});

describe("deictic lists", () => {
  it("are stored normalized, so lookups never depend on accents", () => {
    for (const word of [...DEICTICS_ES, ...DEICTICS_EN]) {
      expect(normalizeWord(word)).toBe(word);
    }
  });

  it("default list is the union of Spanish and English", () => {
    expect(new Set(DEFAULT_DEICTICS)).toEqual(new Set([...DEICTICS_ES, ...DEICTICS_EN]));
  });
});

describe("isDeictic", () => {
  it("recognizes Spanish and English deictics with punctuation and accents", () => {
    for (const word of [" Esto,", "aquí.", "Aquella", " these", "THERE!", "ahí"]) {
      expect(isDeictic(word)).toBe(true);
    }
  });

  it("rejects ordinary words", () => {
    for (const word of [" tabla", "the", "estoy", "they", ""]) {
      expect(isDeictic(word)).toBe(false);
    }
  });

  it('does not confuse the verb "está" with the deictic "esta"', () => {
    expect(isDeictic(" está")).toBe(false);
    expect(isDeictic("Está,")).toBe(false);
    expect(isDeictic(" esta")).toBe(true);
    // Old orthography marks the pronoun with an accent: still a deictic.
    expect(isDeictic(" ésta")).toBe(true);
  });

  it("accepts a custom list, normalizing its entries", () => {
    const list = ["Voilà", "ceci"];
    expect(isDeictic(" voila,", list)).toBe(true);
    expect(isDeictic("Ceci", list)).toBe(true);
    expect(isDeictic("this", list)).toBe(false);
  });

  it("recognizes uppercase accented Spanish deictics", () => {
    expect(isDeictic("AQUÍ")).toBe(true);
    expect(isDeictic(" ¡ESTO!")).toBe(true);
  });

  it('does not treat "that\'s" as the deictic "that"', () => {
    // The apostrophe is stripped, not replaced with a break: "that's" -> "thats", which is
    // not "that". A contraction only counts if the caller explicitly adds "thats" to the list.
    expect(isDeictic("that's")).toBe(false);
    expect(isDeictic("That's,")).toBe(false);
    expect(isDeictic("that's", ["thats"])).toBe(true);
  });
});
