import { elementKey, eventText, formatClock, shortSource } from "./describe";
import { escapeMarkdown, oneLine, truncate } from "./markdown";
import type { CapturedEvent } from "./schema";

/**
 * Shortest the quoted text may get when the budget is tight: below this the marker stops
 * being greppable, and a slightly longer marker is the better trade.
 */
const MIN_TEXT = 12;

/**
 * Inline marker for one anchor: "*[00:04 · th «Quantity» · Toolbar.tsx:12 · e1]*".
 * Events must be in time order; the clock shows the first one.
 * Several elements on one anchor merge into one bracket separated by "; ", and the same
 * element pointed at twice keeps one descriptor with both ids ("th «Quantity» · e1, e4").
 * The quoted text is trimmed so that each element's part, rendered alone, stays within
 * `budget` characters (D5: ~80); a merged bracket may be longer, one part per element.
 */
export function renderMarker(events: readonly CapturedEvent[], budget: number): string {
  const clock = formatClock(events[0].tStart);
  const groups = new Map<string, CapturedEvent[]>();
  for (const event of events) {
    const key = elementKey(event);
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  const parts = [...groups.values()].map((group) => markerPart(group, clock, budget));
  return `*[${clock} · ${parts.join("; ")}]*`;
}

function markerPart(group: readonly CapturedEvent[], clock: string, budget: number): string {
  const first = group[0];
  const { tag, source } = first.element;
  const text = oneLine(eventText(first));
  const tail = [
    ...(source ? [escapeMarkdown(shortSource(source))] : []),
    group.map((event) => event.id).join(", "),
  ];
  if (text === "") return [tag, ...tail].join(" · ");

  // Length of this part rendered alone with empty quotes: *[00:04 · th «» · e1]*
  const fixed = `*[${clock} · ${[`${tag} «»`, ...tail].join(" · ")}]*`.length;
  const quoted = escapeMarkdown(truncate(text, Math.max(MIN_TEXT, budget - fixed)));
  return [`${tag} «${quoted}»`, ...tail].join(" · ");
}
