import type { ElementInfo, SourceRef } from "@pointcast/core";
import { requestComponent } from "./component-bridge";
import { composedParent, isShadowRoot } from "./dom";
import { isGeneratedId } from "./noise";
import { DEFAULT_DESCRIBE_OPTIONS, type DescribeOptions } from "./options";
import { redactPersonalText } from "./personal";
import { isSensitive, sanitizeHtml } from "./sanitize";
import { buildComposedSelector } from "./selector";
import { collapseWhitespace, truncate, visibleText } from "./text";

const MAX_TEXT = 200;
const MAX_PATH_LABEL = 40;
const MAX_PATH_SEGMENTS = 10;

/**
 * Ancestors worth naming in the readable path: page landmarks plus the structure that says
 * where something sits in a list or table (row 3, column 5).
 */
const PATH_TAGS = new Set([
  "main", "nav", "header", "footer", "aside", "section", "article", "form", "dialog", "fieldset",
  "details", "figure", "table", "thead", "tbody", "tfoot", "tr", "td", "th", "ul", "ol", "menu", "li",
]);

function stableId(el: Element): string | undefined {
  const id = el.getAttribute("id");
  return id !== null && !isGeneratedId(id) ? id : undefined;
}

// ---------------------------------------------------------------------------------- label

function textOf(el: Element, options: DescribeOptions): string {
  return isSensitive(el, options) ? "" : visibleText(el, options, MAX_TEXT);
}

/**
 * Accessible-name sources in the order a screen reader would use them (roughly).
 *
 * PRIVACY (D8): aria-label/title/placeholder/alt are read straight off `el`'s own attributes,
 * and real apps sometimes set them to the field's current value (a masked-value tooltip, an
 * accessible name built from what was typed). aria-labelledby and `labels` are safe as-is
 * because they resolve to *another* element's text through `textOf`, which already blanks it
 * when that element is sensitive — but el's own attributes carry no such check by themselves,
 * so a sensitive el must skip them here.
 */
function labelOf(el: Element, options: DescribeOptions): string | undefined {
  const sensitive = isSensitive(el, options);
  const candidates: (() => string | null | undefined)[] = [
    () => (sensitive ? undefined : el.getAttribute("aria-label")),
    () => {
      const ids = el.getAttribute("aria-labelledby")?.split(/\s+/) ?? [];
      // ids are scoped to the element's tree: the shadow root when it sits inside one.
      const root = el.getRootNode() as Document | ShadowRoot;
      const scope = typeof root.getElementById === "function" ? root : el.ownerDocument;
      return ids
        .map((id) => scope.getElementById(id))
        .map((ref) => (ref === null ? "" : textOf(ref, options)))
        .join(" ");
    },
    () => {
      // `labels` exists on labelable elements only (input, select, textarea, button, …).
      const labels = (el as Partial<HTMLInputElement>).labels;
      return labels ? Array.from(labels, (label) => textOf(label, options)).join(" ") : undefined;
    },
    () => (sensitive ? undefined : el.getAttribute("title")),
    () => (sensitive ? undefined : el.getAttribute("placeholder")),
    () => (sensitive ? undefined : el.getAttribute("alt")),
  ];
  for (const candidate of candidates) {
    const value = collapseWhitespace(candidate() ?? "");
    if (value !== "") return truncate(value, MAX_TEXT);
  }
  return undefined;
}

// ----------------------------------------------------------------------------------- hint

/** Header text of the column `cell` is in, from the table's first header row. */
function columnHeader(cell: HTMLTableCellElement, options: DescribeOptions): string | undefined {
  const table = cell.closest("table");
  const row = cell.parentElement as HTMLTableRowElement | null;
  if (table === null || row === null) return undefined;
  const headerRow =
    table.tHead?.rows[0] ?? Array.from(table.rows).find((r) => r.querySelector(":scope > th") !== null);
  if (headerRow === undefined || headerRow === row) return undefined;

  // Column position counts colspans, so it survives merged header cells.
  let column = 0;
  for (const previous of Array.from(row.cells)) {
    if (previous === cell) break;
    column += previous.colSpan;
  }
  let start = 0;
  for (const header of Array.from(headerRow.cells)) {
    if (column < start + header.colSpan) return textOf(header, options) || undefined;
    start += header.colSpan;
  }
  return undefined;
}

function isSubmitButton(el: Element): boolean {
  const type = el.getAttribute("type")?.toLowerCase();
  if (el.localName === "button") return type === null || type === undefined || type === "submit";
  return el.localName === "input" && (type === "submit" || type === "image");
}

/** Which form a submit button submits, as a grep key: form#id, form[name=…] or form«label». */
function formHint(button: Element, options: DescribeOptions): string | undefined {
  const form = (button as HTMLButtonElement).form ?? button.closest("form");
  if (form === null) return undefined;
  const id = stableId(form);
  if (id !== undefined) return `form#${id}`;
  const name = form.getAttribute("name");
  if (name) return `form[name=${name}]`;
  // PRIVACY (D8): a form marked (or nested in) data-sensitive could have its aria-label set to
  // something built from its content; skip straight to the bare fallback instead.
  const label = isSensitive(form, options) ? null : form.getAttribute("aria-label");
  return label ? `form«${truncate(label, MAX_PATH_LABEL)}»` : "form";
}

function hintOf(el: Element, options: DescribeOptions): string | undefined {
  if (el.localName === "td" || el.localName === "th") return columnHeader(el as HTMLTableCellElement, options);
  if (isSubmitButton(el)) return formHint(el, options);
  return undefined;
}

// ----------------------------------------------------------------------------------- path

function pathSegment(el: Element, options: DescribeOptions): string {
  const id = stableId(el);
  if (id !== undefined) return `${el.localName}#${id}`;
  // PRIVACY (D8): the path is kept even for sensitive elements, so a sensitive segment (or one
  // inside a sensitive subtree) must not spell out its aria-label — it can hold the value itself
  // (an accessible name built from the field's content), unlike a plain id or class name.
  const label = isSensitive(el, options) ? "" : collapseWhitespace(el.getAttribute("aria-label") ?? "");
  if (label !== "") return `${el.localName}«${truncate(label, MAX_PATH_LABEL)}»`;

  const role = el.getAttribute("role");
  let segment = role ? `${el.localName}[role=${role}]` : el.localName;
  // parentNode, not parentElement: a direct child of a shadow root has siblings too.
  const parent = el.parentNode as ParentNode | null;
  const sameTag = parent === null ? [] : Array.from(parent.children).filter((c) => c.localName === el.localName);
  if (sameTag.length > 1) segment += `[${sameTag.indexOf(el) + 1}]`;
  return segment;
}

function isPathLandmark(el: Element): boolean {
  if (PATH_TAGS.has(el.localName) || stableId(el) !== undefined || el.hasAttribute("aria-label")) return true;
  const role = el.getAttribute("role");
  return role !== null && role !== "presentation" && role !== "none";
}

/** Marks where the path enters a shadow tree: "my-card › #shadow-root › button". */
const SHADOW_BOUNDARY = "#shadow-root";

/**
 * Readable landmark path, e.g. "main › section#orders › table#orders-table › thead › tr › th[3]".
 * Crosses open shadow roots: the host is always named, followed by "#shadow-root", because the
 * boundary tells the agent the element lives inside a web component.
 */
export function readablePath(el: Element, options: DescribeOptions = DEFAULT_DESCRIBE_OPTIONS): string {
  const segments: string[] = [];
  let isHost = false;
  for (let current: Element | null = el; current !== null; ) {
    if (current !== el && (current.localName === "body" || current.localName === "html")) break;
    if (current === el || isHost || isPathLandmark(current)) segments.unshift(pathSegment(current, options));
    isHost = current.parentElement === null && isShadowRoot(current.parentNode);
    if (isHost) segments.unshift(SHADOW_BOUNDARY);
    current = composedParent(current);
  }
  if (segments.length > MAX_PATH_SEGMENTS) {
    // Keep the outermost landmark and the part nearest the element; the middle adds little.
    segments.splice(1, segments.length - MAX_PATH_SEGMENTS + 1, "…");
  }
  return segments.join(" › ");
}

// --------------------------------------------------------------------------------- source

/**
 * Parses "file:line[:col]"; a value without a trailing line number is kept as a file only.
 * A trailing ":tag" is ignored: code-inspector-plugin writes "src/App.vue:12:5:div".
 */
function parseSource(value: string, attribute: string, distance: number): SourceRef {
  const match = /^(.+?):(\d+)(?::(\d+))?(?::[A-Za-z][\w.-]*)?$/.exec(value.trim());
  if (match === null) return { file: value.trim(), attribute, distance };
  const [, file = "", line, column] = match;
  return {
    file,
    line: Number(line),
    ...(column === undefined ? {} : { column: Number(column) }),
    attribute,
    distance,
  };
}

/** Source location from the element or its nearest ancestor carrying a source attribute (D9). */
export function findSource(el: Element, sourceAttributes: readonly string[]): SourceRef | undefined {
  let distance = 0;
  for (let current: Element | null = el; current !== null; current = composedParent(current), distance++) {
    for (const attribute of sourceAttributes) {
      const value = current.getAttribute(attribute);
      if (value) return parseSource(value, attribute, distance);
    }
  }
  return undefined;
}

// ------------------------------------------------------------------------------- describe

/**
 * Personal-data redaction over every free-text field (CaptureOptions.redactPersonalData).
 * A selector that changed no longer matches the page, so it stops claiming to be unique.
 */
function redactPersonal(info: ElementInfo): ElementInfo {
  const selector = redactPersonalText(info.selector);
  return {
    ...info,
    text: redactPersonalText(info.text),
    ...(info.label !== undefined ? { label: redactPersonalText(info.label) } : {}),
    ...(info.hint !== undefined ? { hint: redactPersonalText(info.hint) } : {}),
    selector,
    selectorUnique: info.selectorUnique && selector === info.selector,
    path: redactPersonalText(info.path),
    html: redactPersonalText(info.html),
  };
}

/**
 * Everything the session keeps about one element: grep keys for the agent (text, label, hint,
 * path, source, component) and a selector for machines (D3). Already sanitized (D8): sensitive
 * elements keep tag, selector, path and label, with empty text and redacted html.
 */
export function describeElement(el: Element, options: Partial<DescribeOptions> = {}): ElementInfo {
  const settings: DescribeOptions = { ...DEFAULT_DESCRIBE_OPTIONS, ...options };
  const sensitive = isSensitive(el, settings);
  const text = sensitive ? "" : visibleText(el, settings, MAX_TEXT);
  const label = labelOf(el, settings);
  const hint = hintOf(el, settings);
  const { selector, unique } = buildComposedSelector(el, {
    sourceAttributes: settings.sourceAttributes,
    sensitiveAttribute: settings.sensitiveAttribute,
  });
  const source = findSource(el, settings.sourceAttributes);
  // Names and file positions only (component-bridge.ts), so it is kept for sensitive elements too.
  const component = requestComponent(el);

  const info: ElementInfo = {
    tag: el.localName,
    text,
    // A label equal to the text would only repeat it in the Markdown.
    ...(label !== undefined && label !== text ? { label } : {}),
    ...(hint !== undefined ? { hint } : {}),
    selector,
    selectorUnique: unique,
    path: readablePath(el, settings),
    html: sanitizeHtml(el, settings),
    ...(source !== undefined ? { source } : {}),
    ...(component !== undefined ? { component } : {}),
    ...(sensitive ? { sensitive: true } : {}),
  };
  return settings.redactPersonalData ? redactPersonal(info) : info;
}
