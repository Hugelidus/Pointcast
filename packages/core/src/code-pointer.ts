import { codeSpan, escapeMarkdown } from "./markdown";
import { cleanPath, codeChain, type ChainFrame } from "./resolve/chain";
import type { ElementInfo, ResolvedLocation } from "./schema";

/**
 * The code pointer lines of one element, without list markers: the chain Stage 0 tested
 * ("P-chain-repo", docs/eval/stage0-code-pointer-2026-09-27.md) and the resolved locations.
 *
 *   code: `<a>` inside `src/lib/More.svelte:18` ← `<More>` at `src/lib/ChartWidget.svelte:27` ← …
 *   text at: `src/lib/ChartWidget.svelte:27`
 *
 * Frames go innermost first, from the element's own instance outwards: `<Tag> at file:line`, or
 * `in file` when the framework gives no line (Vue); a library component is named by its package
 * ("flowbite-svelte `<TabItem>`"), never by its node_modules path. The first frame says "inside"
 * instead of "at" when it is the element's own tag in a shared component: the resolver found the
 * element's literal outside that file (at an instance further out, or in a data file), so that
 * file renders every instance and is not the one to edit.
 *
 * [] without renderedBy and resolved: sessions recorded before them render exactly as before.
 */
export function codePointerLines(element: ElementInfo): string[] {
  const chain = codeChain(element);
  const resolved = Array.isArray(element.resolved) ? element.resolved.filter(isLocation) : [];
  const lines: string[] = [];
  if (chain.length > 0) {
    const shared =
      chain.length > 1 &&
      chain[0].host &&
      resolved.length > 0 &&
      resolved.every((location) => cleanPath(location.file) !== chain[0].file);
    lines.push(`code: ${chain.map((frame, i) => frameText(frame, element.tag, i === 0 && shared)).join(" ← ")}`);
  }
  // cleanPath (D8, as for component and source paths): a hand-edited session still renders safely.
  for (const location of resolved) {
    lines.push(`${location.kind === "data" ? "data" : "text"} at: ${codeSpan(`${cleanPath(location.file)}:${location.line}`)}`);
  }
  return lines;
}

/** "flowbite-svelte `<TabItem>` at `src/lib/Stats.svelte:55`", "`<p>` in `src/X.vue`". */
function frameText(frame: ChainFrame, tag: string, inside: boolean): string {
  const name = frame.host ? `<${tag}>` : frame.component === undefined ? undefined : `<${frame.component}>`;
  const what = [
    ...(frame.pkg === undefined ? [] : [escapeMarkdown(frame.pkg)]),
    name === undefined ? "component" : codeSpan(name),
  ].join(" ");
  const where = frame.line === undefined ? frame.file : `${frame.file}:${frame.line}`;
  return `${what} ${inside ? "inside" : frame.line === undefined ? "in" : "at"} ${codeSpan(where)}`;
}

function isLocation(value: unknown): value is ResolvedLocation {
  const location = value as ResolvedLocation;
  return (
    typeof value === "object" &&
    value !== null &&
    typeof location.file === "string" &&
    location.file !== "" &&
    Number.isInteger(location.line) &&
    location.line > 0
  );
}
