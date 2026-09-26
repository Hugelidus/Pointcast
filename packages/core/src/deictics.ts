/**
 * Deictic words ("this", "here", "esto", "aquí"...) are the words that need a pointing
 * gesture to make sense. Fusion anchors events to them first (decision D4).
 */

/**
 * Lowercase, strip accents and punctuation, trim.
 * Whisper tokens arrive as " Esto," or "Aquí." — comparing them against a list only works
 * after removing everything that is not a letter or a digit. Accents are stripped too
 * because transcription engines are inconsistent about them ("aqui" vs "aquí").
 */
export function normalizeWord(text: string): string {
  return (
    text
      .toLowerCase()
      // NFD splits "í" into "i" + a combining accent mark (\p{M}), which we then drop.
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^\p{L}\p{N}]+/gu, "")
  );
}

/** Spanish deictics, already normalized (no accents). */
export const DEICTICS_ES: readonly string[] = [
  "esto",
  "eso",
  "este",
  "esta",
  "estos",
  "estas",
  "ese",
  "esa",
  "esos",
  "esas",
  "aquel",
  "aquella",
  "aquello",
  "aquellos",
  "aquellas",
  "aqui",
  "ahi",
  "alli",
  "aca",
];

/** English deictics, already normalized. */
export const DEICTICS_EN: readonly string[] = ["this", "that", "these", "those", "here", "there"];

/**
 * Default list: both languages at once. The lists do not collide with ordinary words of
 * the other language, so the union works without knowing the transcript language, and a
 * bilingual speaker ("this botón") is still covered.
 */
export const DEFAULT_DEICTICS: readonly string[] = [...DEICTICS_ES, ...DEICTICS_EN];

/** Build a lookup set from a list, normalizing entries so users may write "aquí" in config. */
export function deicticSet(list: readonly string[] = DEFAULT_DEICTICS): ReadonlySet<string> {
  return new Set(list.map(normalizeWord).filter((word) => word !== ""));
}

const DEFAULT_SET = deicticSet(DEFAULT_DEICTICS);

/**
 * Words that only look like deictics once accents are stripped. "está" (the verb "is") is
 * one of the most frequent Spanish words and becomes "esta" ("this") after normalization.
 * The accent is the only difference, and engines do write it for this verb, so we check
 * these forms before stripping accents. Compared lowercase, punctuation removed, accents kept.
 */
const ACCENTED_NON_DEICTICS: ReadonlySet<string> = new Set(["está"]);

/** True when the word (raw engine text) is a deictic according to the given list or set. */
export function isDeictic(
  word: string,
  list: readonly string[] | ReadonlySet<string> = DEFAULT_SET,
): boolean {
  const set = list instanceof Set ? list : deicticSet(list as readonly string[]);
  // NFC so that "está" typed as "a" + combining accent compares equal to the precomposed form.
  const accented = word.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "");
  if (ACCENTED_NON_DEICTICS.has(accented)) return false;
  const normalized = normalizeWord(word);
  return normalized !== "" && set.has(normalized);
}
