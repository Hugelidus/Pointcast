// @vitest-environment jsdom
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { COMPONENT_ATTRIBUTE, parseComponentInfo, requestComponent } from "./component-bridge";
import { describeElement } from "./describe";
import { installComponentBridge, readComponent } from "./framework-main";

/**
 * jsdom has one JS world, so the MAIN-world bridge and the isolated-world caller share it here;
 * the protocol only uses the DOM (an event and an attribute), which is what both worlds share
 * in Chrome. Framework data is faked with the same property shapes the dev builds set.
 */
function page(html: string, bridge = true): Document {
  const dom = new JSDOM(`<body>${html}</body>`, { url: "http://localhost:5173/" });
  if (bridge) installComponentBridge(dom.window as unknown as Window);
  return dom.window.document;
}

function el(doc: Document, css: string): Element {
  const found = doc.querySelector(css);
  if (found === null) throw new Error(`no element for ${css}`);
  return found;
}

function setProp(target: object, key: string, value: unknown): void {
  (target as Record<string, unknown>)[key] = value;
}

describe("Vue 3", () => {
  it("names the owning component and its file (script setup has __name)", () => {
    const doc = page('<div id="row"><button>Delete</button></div>');
    const instance = { type: { __name: "OrderRow", __file: "src/components/OrderRow.vue" }, parent: null };
    setProp(el(doc, "#row"), "__vueParentComponent", instance);
    setProp(el(doc, "button"), "__vueParentComponent", instance);
    expect(requestComponent(el(doc, "button"))).toEqual({
      framework: "vue",
      name: "OrderRow",
      file: "src/components/OrderRow.vue",
    });
  });

  it("skips anonymous instances and falls back to the file name", () => {
    const doc = page("<span>x</span>");
    const named = { type: { __file: "/app/src/Toolbar.vue" }, parent: null };
    setProp(el(doc, "span"), "__vueParentComponent", { type: {}, parent: named });
    expect(readComponent(el(doc, "span"))).toEqual({ framework: "vue", name: "Toolbar", file: "/app/src/Toolbar.vue" });
  });

  // PRIVACY (D8): Vue dev builds report __file as an absolute path on this machine, which used
  // to reach session.json and the rendered spec verbatim (the leak this test guards against).
  it("normalizes an absolute __file to a project-relative path", () => {
    const doc = page('<div id="row"><button>Delete</button></div>');
    const instance = {
      type: { __name: "LineChart", __file: "C:/Users/hugob/Desktop/my-app/src/components/va-charts/chart-types/LineChart.vue" },
      parent: null,
    };
    setProp(el(doc, "button"), "__vueParentComponent", instance);
    expect(requestComponent(el(doc, "button"))).toEqual({
      framework: "vue",
      name: "LineChart",
      file: "src/components/va-charts/chart-types/LineChart.vue",
    });
  });
});

describe("Svelte", () => {
  it("converts Svelte 4's 0-based positions (loc has char) to 1-based", () => {
    const doc = page("<p>hi</p>");
    setProp(el(doc, "p"), "__svelte_meta", { loc: { file: "src/lib/Card.svelte", line: 11, column: 4, char: 200 } });
    expect(requestComponent(el(doc, "p"))).toEqual({
      framework: "svelte",
      name: "Card",
      file: "src/lib/Card.svelte",
      line: 12,
      column: 5,
    });
  });

  it("keeps Svelte 5's 1-based lines as they are", () => {
    const doc = page("<p>hi</p>");
    setProp(el(doc, "p"), "__svelte_meta", { loc: { file: "src/routes/+page.svelte", line: 3, column: 0 } });
    expect(readComponent(el(doc, "p"))).toMatchObject({ framework: "svelte", name: "+page", line: 3 });
  });

  // PRIVACY (D8): same leak as Vue's __file, via Svelte's own source map location.
  it("normalizes an absolute POSIX home path to a project-relative path", () => {
    const doc = page("<p>hi</p>");
    setProp(el(doc, "p"), "__svelte_meta", { loc: { file: "/home/hugo/project/src/lib/Card.svelte", line: 11, column: 4, char: 200 } });
    expect(requestComponent(el(doc, "p"))).toMatchObject({ file: "src/lib/Card.svelte" });
  });
});

describe("React", () => {
  function OrdersTable(): null {
    return null;
  }

  it("walks the fiber up to the nearest named component, with _debugSource when present", () => {
    const doc = page("<table><tr><td>3</td></tr></table>");
    const component = { type: OrdersTable, return: null };
    const host = {
      type: "td",
      _debugOwner: component,
      _debugSource: { fileName: "src/OrdersTable.tsx", lineNumber: 42, columnNumber: 9 },
      return: { type: "tr", return: component },
    };
    setProp(el(doc, "td"), "__reactFiber$abc123", host);
    expect(requestComponent(el(doc, "td"))).toEqual({
      framework: "react",
      name: "OrdersTable",
      file: "src/OrdersTable.tsx",
      line: 42,
      column: 9,
    });
  });

  it("reads forwardRef and memo names; React 19 dev (no _debugSource) gives the name only", () => {
    const doc = page("<button>Save</button>");
    const memo = { $$typeof: "memo", type: { $$typeof: "forward_ref", render: function SaveButton() {} } };
    setProp(el(doc, "button"), "__reactFiber$x", { type: "button", _debugOwner: null, return: { type: memo, return: null } });
    expect(readComponent(el(doc, "button"))).toEqual({ framework: "react", name: "SaveButton" });
  });

  it("ignores production builds, whose fibers have no _debugOwner and minified names", () => {
    const doc = page("<button>Save</button>");
    setProp(el(doc, "button"), "__reactFiber$x", { type: "button", return: { type: function t() {}, return: null } });
    expect(readComponent(el(doc, "button"))).toBeUndefined();
  });

  // PRIVACY (D8): same leak as Vue's __file, via React's _debugSource.fileName.
  it("normalizes an absolute _debugSource.fileName to a project-relative path", () => {
    const doc = page("<table><tr><td>3</td></tr></table>");
    const component = { type: OrdersTable, return: null };
    const host = {
      type: "td",
      _debugOwner: component,
      _debugSource: { fileName: "C:\\Users\\hugob\\project\\src\\OrdersTable.tsx", lineNumber: 42, columnNumber: 9 },
      return: { type: "tr", return: component },
    };
    setProp(el(doc, "td"), "__reactFiber$abc123", host);
    expect(requestComponent(el(doc, "td"))).toEqual({
      framework: "react",
      name: "OrdersTable",
      file: "src/OrdersTable.tsx",
      line: 42,
      column: 9,
    });
  });
});

describe("the bridge", () => {
  it("answers nothing when no framework data is there, and leaves no attribute behind", () => {
    const doc = page("<button>Plain</button>");
    const button = el(doc, "button");
    expect(requestComponent(button)).toBeUndefined();
    expect(button.hasAttribute(COMPONENT_ATTRIBUTE)).toBe(false);
  });

  it("is silent without the MAIN-world script (production site): no component, no error", () => {
    const doc = page("<button>Plain</button>", false);
    setProp(el(doc, "button"), "__svelte_meta", { loc: { file: "src/A.svelte", line: 1, column: 0 } });
    expect(requestComponent(el(doc, "button"))).toBeUndefined();
  });

  it("removes the result attribute, so the page and the captured html never see it", () => {
    const doc = page("<p>hi</p>");
    setProp(el(doc, "p"), "__svelte_meta", { loc: { file: "src/A.svelte", line: 1, column: 0 } });
    const info = describeElement(el(doc, "p"));
    expect(info.component).toMatchObject({ framework: "svelte", file: "src/A.svelte" });
    expect(info.html).toBe("<p>hi</p>");
    expect(el(doc, "p").hasAttribute(COMPONENT_ATTRIBUTE)).toBe(false);
  });

  it("does not bubble to app listeners", () => {
    const doc = page('<div id="app"><p>hi</p></div>');
    let seen = 0;
    el(doc, "#app").addEventListener("pointcast:component-request", () => seen++);
    requestComponent(el(doc, "p"));
    expect(seen).toBe(0);
  });

  it("answers for an element inside an open shadow root", () => {
    const doc = page("<x-card></x-card>");
    const root = el(doc, "x-card").attachShadow({ mode: "open" });
    root.innerHTML = "<button>Buy</button>";
    const button = root.querySelector("button") as Element;
    setProp(button, "__vueParentComponent", { type: { name: "BuyButton" }, parent: null });
    expect(requestComponent(button)).toEqual({ framework: "vue", name: "BuyButton" });
  });

  it("survives framework internals that throw", () => {
    const doc = page("<p>hi</p>");
    Object.defineProperty(el(doc, "p"), "__vueParentComponent", {
      get() {
        throw new Error("boom");
      },
    });
    expect(requestComponent(el(doc, "p"))).toBeUndefined();
  });
});

describe("parseComponentInfo (the attribute is untrusted page input)", () => {
  it("keeps only known fields with the right types, bounded", () => {
    const json = JSON.stringify({
      framework: "Vue",
      name: "A".repeat(500),
      file: "src/A.vue",
      line: 3,
      column: 2.5,
      props: { password: "hunter2" },
    });
    const info = parseComponentInfo(json);
    expect(info).toEqual({ framework: "vue", name: "A".repeat(80), file: "src/A.vue", line: 3 });
  });

  it("rejects garbage and answers without a name or file", () => {
    expect(parseComponentInfo("not json")).toBeUndefined();
    expect(parseComponentInfo("[1,2]")).toBeUndefined();
    expect(parseComponentInfo('{"framework":"react"}')).toBeUndefined();
    expect(parseComponentInfo('{"name":"X"}')).toBeUndefined();
  });

  // PRIVACY (D8): the attribute is untrusted page input, written either by our own MAIN-world
  // script (which already normalizes) or, in principle, by a malicious page bypassing it — this
  // parser must not let an absolute path through either way.
  it("normalizes an absolute file path even when it did not go through framework-main.ts", () => {
    const json = JSON.stringify({
      framework: "vue",
      name: "Evil",
      file: "C:/Users/hugob/Desktop/my-app/src/components/Evil.vue",
    });
    expect(parseComponentInfo(json)).toEqual({
      framework: "vue",
      name: "Evil",
      file: "src/components/Evil.vue",
    });
  });
});
