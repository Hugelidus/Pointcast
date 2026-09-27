import { oneLine, truncate } from "../markdown";
import type { CapturedEvent, CodeFrame, ElementInfo, ResolvedLocation, SessionFile } from "../schema";
import { cleanPath, codeChain } from "./chain";

/**
 * Resolves pointed elements to code locations: pure, with file access injected, so every route
 * (CLI and MCP on the local repo, the extension through the dev server, GitHub) runs the same
 * rules. The rules are Stage 0's repo lookup, which is what passed the bar
 * (docs/eval/stage0-code-pointer-2026-09-27.md, "P-chain-repo"); keep them as they are unless an
 * evaluation says otherwise. Silence beats a wrong location: anything ambiguous yields nothing.
 */

/** Reads project source for the resolver. */
export interface SourceReader {
  /**
   * Contents of a project-relative file ("src/lib/More.svelte", forward slashes), or undefined
   * when it does not exist or cannot be read. The reader maps the path onto its source: a repo
   * root, a monorepo package prefix, a dev server or GitHub URL. A throw counts as unreadable.
   */
  read(path: string): Promise<string | undefined>;
}

/** Where the source was read, stamped on every ResolvedLocation. */
export type SourceVia = ResolvedLocation["via"];

/**
 * Code locations for one element, [] or exactly one, from its chain (`renderedBy`):
 * 1. its literal, the selected text or else its visible text (then the word runs between numbers,
 *    "Active Now" in "Active Now +573"), written as a code literal exactly once in exactly one
 *    chain file -> "text". Found more than once: nothing, and no further step;
 * 2. else its label, once in the chain files -> "text";
 * 3. else its link's href (not "#…"), once across the chain files and the data modules they
 *    import (one hop), pointing at the element's text next to it when it is there -> "data"
 *    outside the chain (the Chats badge: `badge: '3'` in sidebar-data.ts), "text" inside.
 * Only chain files and their direct imports are read: never a search of the whole project.
 * Each location carries its `snippet` (sourceSnippet), taken from the lines already read, except
 * for a sensitive element: its source line could hold the very text D8 keeps out of a session.
 */
export async function resolveElement(
  element: ElementInfo,
  reader: SourceReader,
  via: SourceVia,
  selectedText?: string,
): Promise<ResolvedLocation[]> {
  const chain = new Map<string, string[]>();
  for (const file of chainFiles(element)) {
    const source = await readSource(reader, file);
    if (source !== undefined) chain.set(file, splitLines(source));
  }
  if (chain.size === 0) return [];
  const at = (kind: ResolvedLocation["kind"], hit: Hit, files: ReadonlyMap<string, string[]> = chain): ResolvedLocation[] => {
    const snippet = element.sensitive ? undefined : sourceSnippet(files.get(hit.file) ?? [], hit.line);
    return [{ kind, file: hit.file, line: hit.line, via, ...(snippet === undefined ? {} : { snippet }) }];
  };

  const text = selectedText ?? element.text;
  for (const phrase of phrases(text)) {
    const hits = hitsIn(chain, literalPattern(phrase));
    if (hits.length === 1) return at("text", hits[0]);
    if (hits.length > 1) return [];
  }

  if (element.label) {
    const hits = hitsIn(chain, new RegExp(escapeRegExp(element.label)));
    if (hits.length === 1) return at("text", hits[0]);
  }

  const href = HREF.exec(element.html)?.[1] ?? HREF.exec(element.selector)?.[1];
  if (href !== undefined) {
    const pool = new Map([...chain, ...(await importedData(chain, reader))]);
    const hits = hitsIn(pool, new RegExp(`["'\`]${escapeRegExp(href)}["'\`]`));
    if (hits.length === 1) {
      const hit = hits[0];
      // In a data file the element's own text is usually a line or two away, in the same entry.
      const lines = pool.get(hit.file) ?? [];
      const near: number[] = [];
      if (text.trim() !== "") {
        const pattern = literalPattern(text.trim());
        for (let i = Math.max(0, hit.line - 4); i < Math.min(lines.length, hit.line + 3); i++) {
          if (pattern.test(lines[i])) near.push(i + 1);
        }
      }
      return at(chain.has(hit.file) ? "text" : "data", { file: hit.file, line: near.length === 1 ? near[0] : hit.line }, pool);
    }
  }
  return [];
}

/**
 * A copy of the session with `ElementInfo.resolved` set for every element that has a chain and
 * whose chain files could be read, and a `snippet` on each `renderedBy` frame with a line whose
 * file was read (not for sensitive elements, D8); nothing is mutated and nothing else is read. An element keeps what it had when
 * none of its chain files was readable (e.g. resolved earlier through another route), and loses
 * `resolved` when the source was read and nothing unambiguous was found.
 */
export async function resolveSession(session: SessionFile, reader: SourceReader, via: SourceVia): Promise<SessionFile> {
  const cached = cachingReader(reader);
  const events = await Promise.all(
    session.events.map(async (event): Promise<CapturedEvent> => {
      const files = chainFiles(event.element);
      const sources = await Promise.all(files.map((file) => cached.read(file)));
      if (sources.every((source) => source === undefined)) return event;
      const resolved = await resolveElement(event.element, cached, via, event.selection?.text);
      const read = new Map<string, string[]>();
      files.forEach((file, i) => {
        const source = sources[i];
        if (source !== undefined) read.set(file, splitLines(source));
      });
      const { resolved: _previous, ...element } = event.element;
      if (Array.isArray(element.renderedBy) && !element.sensitive) element.renderedBy = withSnippets(element.renderedBy, read);
      return { ...event, element: resolved.length > 0 ? { ...element, resolved } : element };
    }),
  );
  return { ...session, events };
}

/** Whether the source a reader sees is the project a session was recorded on. */
export interface ProjectMatch {
  /**
   * false: none of the files named by the session's chains could be read, so the session is
   * probably from another project (or the reader's root is wrong); worth a warning. true: at
   * least one could. undefined: the session names no files (no `renderedBy`), nothing to check.
   */
  matches: boolean | undefined;
  /** Every project-relative file the session's chains name, in order of first appearance. */
  files: string[];
  /** The subset the reader could read. */
  readable: string[];
}

export async function projectMatch(session: SessionFile, reader: SourceReader): Promise<ProjectMatch> {
  const files = [...new Set(session.events.flatMap((event) => chainFiles(event.element)))];
  const sources = await Promise.all(files.map((file) => readSource(reader, file)));
  const readable = files.filter((_, i) => sources[i] !== undefined);
  return { matches: files.length === 0 ? undefined : readable.length > 0, files, readable };
}

/**
 * A reader that reads each path at most once (the same chain files recur across a session's
 * elements) and turns a throw into "unreadable". Share one between projectMatch and
 * resolveSession to avoid reading twice over a network.
 */
export function cachingReader(reader: SourceReader): SourceReader {
  const cache = new Map<string, Promise<string | undefined>>();
  return {
    read(path) {
      let source = cache.get(path);
      if (source === undefined) {
        source = readSource(reader, path);
        cache.set(path, source);
      }
      return source;
    },
  };
}

/** Longest snippet kept and rendered (CodeFrame.snippet, ResolvedLocation.snippet). */
export const MAX_SNIPPET_CHARS = 200;

/** A line shorter than this says little alone ("Export", "badge: '3',"): its neighbours come with it. */
const SHORT_LINE_CHARS = 16;

/**
 * The source at a 1-based line, as the spec quotes it: the line, whitespace-collapsed, plus the
 * lines just before and after it (when not blank) if it is shorter than SHORT_LINE_CHARS, cut to
 * MAX_SNIPPET_CHARS. undefined for a blank line or a line past the end.
 */
export function sourceSnippet(lines: readonly string[], line: number): string | undefined {
  const own = oneLine(lines[line - 1] ?? "");
  if (own === "") return undefined;
  const text =
    own.length >= SHORT_LINE_CHARS
      ? own
      : [lines[line - 2], own, lines[line]]
          .map((around) => oneLine(around ?? ""))
          .filter((around) => around !== "")
          .join(" ");
  return truncate(text, MAX_SNIPPET_CHARS);
}

// ------------------------------------------------------------------------------------ internals

/**
 * renderedBy with a fresh `snippet` on each frame with a line whose file was read; any other frame
 * is kept as it was. Paths are matched the way chainFiles builds them.
 */
function withSnippets(frames: readonly CodeFrame[], read: ReadonlyMap<string, string[]>): CodeFrame[] {
  return frames.map((frame) => {
    if (typeof frame !== "object" || frame === null || typeof frame.file !== "string") return frame;
    const path = safePath(cleanPath(frame.file));
    const lines = path === undefined ? undefined : read.get(path);
    if (lines === undefined) return frame;
    const { snippet: _previous, ...rest } = frame;
    const line = frame.line;
    const snippet = typeof line === "number" && Number.isInteger(line) && line > 0 ? sourceSnippet(lines, line) : undefined;
    return snippet === undefined ? rest : { ...rest, snippet };
  });
}

interface Hit {
  file: string;
  line: number;
}

/** A non-fragment href in the element's HTML, else in its selector (a[href="/chats"] > span). */
const HREF = /href="([^"#][^"]*)"/;

/** Data modules followed by the one import hop: script and JSON, not components. */
const DATA_EXTENSIONS = new Set(["ts", "js", "mjs", "cjs", "json"]);

/** Unique chain files that are safe to hand to a reader, innermost first. */
function chainFiles(element: ElementInfo): string[] {
  return [...new Set(codeChain(element).flatMap((frame) => safePath(frame.file) ?? []))];
}

/**
 * Only paths inside the project reach a reader: a session can come from someone else, and its
 * renderedBy is page-controlled dev data, so "../../.ssh/id_rsa" or a URL is refused here too.
 */
function safePath(path: string): string | undefined {
  const clean = path.replace(/\\/g, "/").replace(/^(\.?\/)+/, "");
  if (clean === "" || clean.includes("\0") || /^[a-z][a-z\d+.-]*:/i.test(clean)) return undefined;
  return clean.split("/").some((segment) => segment === "..") ? undefined : clean;
}

async function readSource(reader: SourceReader, path: string): Promise<string | undefined> {
  try {
    const source = await reader.read(path);
    return typeof source === "string" ? source : undefined;
  } catch {
    return undefined;
  }
}

function splitLines(source: string): string[] {
  return source.split(/\r?\n/);
}

/** Every line matching the pattern, skipping import lines, across the given files in order. */
function hitsIn(files: ReadonlyMap<string, string[]>, pattern: RegExp): Hit[] {
  const hits: Hit[] = [];
  for (const [file, lines] of files) {
    lines.forEach((line, i) => {
      if (pattern.test(line) && !/^\s*import\b/.test(line)) hits.push({ file, line: i + 1 });
    });
  }
  return hits;
}

/**
 * The literal and its word runs between numbers and signs: "Active Now +573 +201 since last hour"
 * -> itself, "Active Now", "since last hour". The whole text is tried first.
 */
function phrases(text: string): string[] {
  const whole = text.replace(/\s+/g, " ").trim();
  if (whole === "") return [];
  const out = [whole];
  for (const run of whole.split(/\s*[+$€%]?[\d.,]+[%kKM]?\s*/)) {
    const phrase = run.trim();
    if (phrase.length >= 2 && phrase !== whole) out.push(phrase);
  }
  return [...new Set(out)].filter((phrase) => phrase.length <= 80);
}

/**
 * The text as a code literal: bounded by a quote, `>`, `=`, `:` or whitespace before and a quote,
 * `<`, `,` or the line end after, so "Users" does not match "mapUsers". Whitespace inside matches
 * any whitespace (JSX text wraps).
 */
function literalPattern(text: string): RegExp {
  const body = escapeRegExp(text).replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[>"'\`=:]\\s*|\\s)${body}(\\s*[<"'\`,]|\\s*$)`);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The data modules the chain files import directly (one hop), read through the reader.
 *
 * An extensionless specifier ("./Dashboard") is tried as ".ts", then ".js" (importCandidates):
 * on a Vite dev server, a component that only exists as "Dashboard.tsx" is still served at
 * "Dashboard.js?raw" (Vite's own resolver falls back through its extension list), so the ".js"
 * guess "succeeds" with the exact bytes of a file already in the chain. That is an alias, not a
 * second file, and must not be added: it would make an unambiguous href look like it hit twice
 * (see resolve.test.ts, "does not mistake a dev server's aliased extension for a second file").
 */
async function importedData(chain: ReadonlyMap<string, string[]>, reader: SourceReader): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  const knownContent = new Set([...chain.values()].map((lines) => lines.join("\n")));
  for (const [file, lines] of chain) {
    for (const specifier of importSpecifiers(lines)) {
      for (const candidate of importCandidates(file, specifier)) {
        if (chain.has(candidate) || found.has(candidate)) break;
        const source = await readSource(reader, candidate);
        if (source === undefined) continue;
        const candidateLines = splitLines(source);
        if (knownContent.has(candidateLines.join("\n"))) continue;
        found.set(candidate, candidateLines);
        knownContent.add(candidateLines.join("\n"));
        break;
      }
    }
  }
  return found;
}

function importSpecifiers(lines: readonly string[]): string[] {
  const specifiers: string[] = [];
  for (const line of lines) {
    for (const match of line.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

/**
 * Files an import may point at, in the order to try: relative specifiers, plus the "@/" and "~/"
 * (src/) and "$lib" (src/lib) aliases Stage 0 followed. Bare package imports are never followed.
 * An import with an extension is followed only to a data module (DATA_EXTENSIONS).
 */
function importCandidates(from: string, specifier: string): string[] {
  let base: string | undefined;
  if (specifier.startsWith(".")) base = joinPath(from, specifier);
  else if (/^[@~]\//.test(specifier)) base = `src/${specifier.slice(2)}`;
  else if (specifier === "$lib" || specifier.startsWith("$lib/")) base = `src/lib${specifier.slice(4)}`;
  const safe = base === undefined ? undefined : safePath(base);
  if (safe === undefined) return [];
  const extension = /\.([a-z\d]+)$/i.exec(safe.slice(safe.lastIndexOf("/") + 1))?.[1]?.toLowerCase();
  if (extension === undefined) return [".ts", ".js", "/index.ts", "/index.js"].map((suffix) => safe + suffix);
  return DATA_EXTENSIONS.has(extension) && !safe.endsWith(".d.ts") ? [safe] : [];
}

/** "src/a/b.ts" + "../c" -> "src/c"; undefined when the specifier climbs out of the project. */
function joinPath(from: string, specifier: string): string | undefined {
  const parts = from.split("/").slice(0, -1);
  for (const segment of specifier.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return undefined;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join("/");
}
