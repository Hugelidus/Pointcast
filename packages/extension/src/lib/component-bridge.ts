import { projectRelativePath, type ComponentInfo } from "@pointcast/core";

/**
 * Isolated-world half of the component bridge.
 *
 * Frameworks keep their dev data in JS properties of DOM nodes (__vueParentComponent,
 * __svelte_meta, React fibers). The content script runs in Chrome's isolated world, which shares
 * the DOM but not those properties, so a small MAIN-world script (framework-main.ts) reads them.
 *
 * Protocol, fully synchronous because dispatchEvent runs every listener before it returns:
 * 1. The isolated side removes any stale COMPONENT_ATTRIBUTE from the element and dispatches a
 *    plain `Event(COMPONENT_REQUEST_EVENT, { composed: true })` on it. It does not bubble, so app
 *    listeners on ancestors never see it; composed lets the capture-phase listener on window
 *    receive it from inside shadow roots.
 * 2. The MAIN-world listener takes the element from `composedPath()[0]`, reads the framework
 *    data and, when it finds any, writes it as JSON into COMPONENT_ATTRIBUTE.
 * 3. The isolated side reads the attribute, removes it and validates the shape.
 * Strings, not objects, cross the boundary: a CustomEvent's detail object is not shared between
 * worlds. No MAIN-world script (production site, not registered) simply means no attribute.
 */
export const COMPONENT_REQUEST_EVENT = "pointcast:component-request";
export const COMPONENT_ATTRIBUTE = "data-pointcast-component";

const MAX_NAME = 80;
const MAX_FILE = 300;

function shortString(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value !== "" ? value.slice(0, max) : undefined;
}

function positiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

/**
 * Keeps only the ComponentInfo fields, with the right types and bounded sizes. Page scripts can
 * write the attribute too, so its content is untrusted input: nothing but names and positions
 * may come through.
 */
export function parseComponentInfo(json: string): ComponentInfo | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (typeof raw !== "object" || raw === null) return undefined;
  const data = raw as Record<string, unknown>;
  const framework = shortString(data.framework, 20);
  if (framework === undefined) return undefined;
  const info: ComponentInfo = { framework: framework.toLowerCase() };
  const name = shortString(data.name, MAX_NAME);
  // Normalized again here (framework-main.ts already does it): the attribute is untrusted page
  // input, so a page that bypasses the MAIN-world script and writes it directly must not be able
  // to smuggle an absolute path (D8, PRIVACY) past this parser.
  const rawFile = shortString(data.file, MAX_FILE);
  const file = rawFile === undefined ? undefined : projectRelativePath(rawFile);
  const line = positiveInteger(data.line);
  const column = positiveInteger(data.column);
  if (name !== undefined) info.name = name;
  if (file !== undefined) info.file = file;
  if (line !== undefined) info.line = line;
  if (line !== undefined && column !== undefined) info.column = column;
  return info.name !== undefined || info.file !== undefined ? info : undefined;
}

/** Asks the MAIN-world script which component rendered `el`; undefined when nobody answers. */
export function requestComponent(el: Element): ComponentInfo | undefined {
  el.removeAttribute(COMPONENT_ATTRIBUTE);
  // The element's own realm's Event: jsdom test windows and the page are separate realms.
  const EventClass = el.ownerDocument.defaultView?.Event ?? Event;
  el.dispatchEvent(new EventClass(COMPONENT_REQUEST_EVENT, { bubbles: false, composed: true }));
  const json = el.getAttribute(COMPONENT_ATTRIBUTE);
  if (json === null) return undefined;
  el.removeAttribute(COMPONENT_ATTRIBUTE);
  return parseComponentInfo(json);
}
