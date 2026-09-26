import { renderAppendix } from "./appendix";
import { formatClock } from "./describe";
import { fuse, type FuseOptions } from "./fuse";
import { escapeMarkdown, inlineText } from "./markdown";
import type { CapturedEvent, SessionFile, WordsFile } from "./schema";
import { renderTranscript } from "./transcript";

export interface RenderOptions {
  /** Passed to fuse(); missing fields use DEFAULT_FUSE_OPTIONS. */
  fuse: Partial<FuseOptions>;
  /** Target length of one element's part of an inline marker (D5: ~80 chars). */
  markerBudget: number;
  /** Maximum length of each element's HTML in the appendix (D5: 300 chars). */
  htmlBudget: number;
  /** Maximum length of each selected text in the appendix. */
  selectionBudget: number;
  /** A gap between words at least this long starts a new transcript paragraph. */
  paragraphPauseMs: number;
}

export const DEFAULT_RENDER_OPTIONS: Readonly<RenderOptions> = {
  fuse: {},
  markerBudget: 80,
  htmlBudget: 300,
  selectionBudget: 300,
  paragraphPauseMs: 2000,
};

/**
 * The Markdown spec for a coding agent: header, transcript with inline pointing markers,
 * and an appendix with one entry per element. Pure and deterministic: the same session,
 * words and options always produce the same string.
 */
export function renderMarkdown(
  session: SessionFile,
  words: WordsFile,
  options: Partial<RenderOptions> = {},
): string {
  const opts: RenderOptions = { ...DEFAULT_RENDER_OPTIONS, ...options };
  const { placements } = fuse(session.events, words.words, opts.fuse);

  const eventsById = new Map<string, CapturedEvent>(session.events.map((e) => [e.id, e]));
  // Placements come in time order; the appendix lists elements in that order too.
  const eventsInTimeOrder = placements.flatMap((p) => eventsById.get(p.eventId) ?? []);

  const blocks = [
    ...header(session, words),
    "## Transcript",
    ...renderTranscript(words.words, eventsById, placements, opts),
    "## Appendix",
    ...renderAppendix(eventsInTimeOrder, placements, words.words, opts),
  ];
  return `${blocks.join("\n\n")}\n`;
}

/**
 * Rough token count for the CLI's size report: ~4 characters per token is the usual rule of
 * thumb for English with GPT/Claude-style tokenizers. Good enough to watch the budget, not
 * for billing.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function header(session: SessionFile, words: WordsFile): string[] {
  const count = session.events.length;
  const language = words.language ? ` (${inlineText(words.language)})` : "";
  return [
    `# pointcast session ${inlineText(session.id)}`,
    [
      formatStartedAt(session.startedAt),
      formatClock(session.durationMs),
      `${count} ${count === 1 ? "event" : "events"}`,
      `transcript: ${inlineText(words.engine)}${language}`,
    ].join(" · "),
    "Pointing gestures appear inline as *[time · element · source · id]*; the Appendix details each element. " +
      'An id like "e2 ×5" means the same element was pointed at 5 times — the Appendix lists every one. ' +
      'The time becomes a range ("00:26–00:29") when a marker\'s events span more than 1 s.',
  ];
}

/** "2026-09-26T16:30:05.123Z" -> "2026-09-26 16:30 UTC". Anything unexpected is shown as is. */
function formatStartedAt(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(
    iso,
  );
  if (!match) return inlineText(iso);
  const zone = match[3] === "Z" ? " UTC" : match[3] ? ` ${match[3]}` : "";
  return escapeMarkdown(`${match[1]} ${match[2]}${zone}`);
}
