import { projectRelativePath, type ComponentInfo } from "@pointcast/core";
import { COMPONENT_ATTRIBUTE, COMPONENT_REQUEST_EVENT } from "./component-bridge";
import { composedParent } from "./dom";

/**
 * MAIN-world half of the component bridge (protocol in component-bridge.ts). Runs in the page's
 * own JS world, where framework dev data on DOM nodes is visible. It only reads: names, file
 * paths and positions leave this file, never props, state or anything else a component holds.
 * Every framework is optional; missing or unexpected internals mean "no answer", never an error.
 */

// Framework internals are untyped by nature; each reader checks every field it uses.
type Loose = Record<string, unknown> | undefined;

function asObject(value: unknown): Loose {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** "src/components/OrderRow.vue" → "OrderRow": what Vue and Svelte call a component by default. */
function baseName(file: string): string | undefined {
  return str(file.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, ""));
}

/**
 * Dev builds sometimes report a component's file as an absolute path on this machine (Vue's
 * `__file`, a Svelte source map, React's `_debugSource`), which would leak the user's home
 * directory and username into session.json and the rendered spec (D8, PRIVACY). Every file that
 * leaves this module goes through this first.
 */
function normalizeFile(file: string | undefined): string | undefined {
  return file === undefined ? undefined : projectRelativePath(file);
}

function withoutUndefined(info: ComponentInfo): ComponentInfo {
  return Object.fromEntries(Object.entries(info).filter(([, v]) => v !== undefined)) as unknown as ComponentInfo;
}

// -------------------------------------------------------------------------------------- Vue

/**
 * Vue 3 dev builds put the owning component instance on each element it renders. The nearest
 * instance with a name or file is the component the user means (skips anonymous wrappers).
 */
function readVue(el: Element): ComponentInfo | undefined {
  let instance = asObject((el as unknown as Record<string, unknown>).__vueParentComponent);
  for (let depth = 0; instance !== undefined && depth < 20; depth++) {
    const type = asObject(instance.type);
    const file = normalizeFile(str(type?.__file));
    const name = str(type?.name) ?? str(type?.__name) ?? (file ? baseName(file) : undefined);
    if (name !== undefined || file !== undefined) return withoutUndefined({ framework: "vue", name, file });
    instance = asObject(instance.parent);
  }
  return undefined;
}

// ----------------------------------------------------------------------------------- Svelte

/**
 * Svelte dev builds tag each element with where it is written in the .svelte file. Svelte 4
 * reports 0-based lines and columns and also sets `char`; Svelte 5 reports 1-based lines and
 * has no `char`. The output is always 1-based, like "file:line:col" source attributes.
 */
function readSvelte(el: Element): ComponentInfo | undefined {
  const loc = asObject(asObject((el as unknown as Record<string, unknown>).__svelte_meta)?.loc);
  const file = normalizeFile(str(loc?.file));
  if (loc === undefined || file === undefined) return undefined;
  const zeroBased = "char" in loc;
  const line = num(loc.line);
  const column = num(loc.column);
  return withoutUndefined({
    framework: "svelte",
    name: baseName(file),
    file,
    line: line === undefined ? undefined : line + (zeroBased ? 1 : 0),
    column: column === undefined ? undefined : column + (zeroBased ? 1 : 0),
  });
}

// ------------------------------------------------------------------------------------ React

function fiberOf(el: Element): Loose {
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
  return key === undefined ? undefined : asObject((el as unknown as Record<string, unknown>)[key]);
}

/** Display name of a component type: function/class, forwardRef ({render}) or memo ({type}). */
function reactName(type: unknown, depth = 0): string | undefined {
  if (typeof type === "function") {
    const fn = type as { displayName?: unknown; name?: unknown };
    return str(fn.displayName) ?? str(fn.name);
  }
  const object = asObject(type);
  if (object === undefined || depth > 3) return undefined;
  return str(object.displayName) ?? reactName(object.render, depth + 1) ?? reactName(object.type, depth + 1);
}

/**
 * React keeps a fiber on every element it renders, in production too, where component names
 * are minified. `_debugOwner` exists on fibers of development builds only, so it tells a real
 * name ("OrdersTable") from a minified one ("t"). File and line come from `_debugSource`, which
 * React up to 18 fills from the JSX dev transform; React 19 dropped it, so only the name remains.
 */
function readReact(el: Element): ComponentInfo | undefined {
  const hostFiber = fiberOf(el);
  if (hostFiber === undefined || !("_debugOwner" in hostFiber)) return undefined;
  const source = asObject(hostFiber._debugSource);
  let fiber: Loose = asObject(hostFiber.return);
  for (let depth = 0; fiber !== undefined && depth < 50; depth++) {
    const name = reactName(fiber.type);
    if (name !== undefined) {
      return withoutUndefined({
        framework: "react",
        name,
        // Where this element's JSX is written: inside the component named above.
        file: normalizeFile(str(source?.fileName)),
        line: num(source?.lineNumber),
        column: num(source?.columnNumber),
      });
    }
    fiber = asObject(fiber.return);
  }
  return undefined;
}

// ------------------------------------------------------------------------------------ public

/** The component that rendered `el` or its nearest rendered ancestor, from any framework. */
export function readComponent(el: Element): ComponentInfo | undefined {
  for (let current: Element | null = el, depth = 0; current !== null && depth < 30; current = composedParent(current), depth++) {
    try {
      const info = readVue(current) ?? readSvelte(current) ?? readReact(current);
      if (info !== undefined) return info;
    } catch {
      // A getter in some framework's internals threw: treat it as "not this framework".
    }
  }
  return undefined;
}

const INSTALLED = Symbol.for("pointcast.componentBridge");

/** Answers component requests from the isolated content script; installing twice is a no-op. */
export function installComponentBridge(win: Window): void {
  const flags = win as unknown as Record<symbol, boolean>;
  if (flags[INSTALLED]) return;
  flags[INSTALLED] = true;
  win.addEventListener(
    COMPONENT_REQUEST_EVENT,
    (event) => {
      // composedPath()[0] is the element even inside an open shadow root; target is retargeted.
      const el = event.composedPath()[0] as Element | undefined;
      if (el === undefined || typeof el.setAttribute !== "function") return;
      const info = readComponent(el);
      if (info !== undefined) el.setAttribute(COMPONENT_ATTRIBUTE, JSON.stringify(info));
    },
    true,
  );
}
