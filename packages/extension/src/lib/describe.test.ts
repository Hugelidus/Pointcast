// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { describeElement, findSource, readablePath } from "./describe";
import { loadPlayground } from "./test-utils/playground";

const index = loadPlayground("index.html").window.document;
const q = (css: string, doc: Document = index): Element => {
  const found = doc.querySelector(css);
  if (found === null) throw new Error(`no element for ${css}`);
  return found;
};

describe("describeElement on the playground", () => {
  it("reports Export with its source on the parent (plan step 7)", () => {
    expect(describeElement(q("#export-btn"))).toEqual({
      tag: "button",
      text: "Export",
      selector: "#export-btn",
      selectorUnique: true,
      path: "main › section#orders › button#export-btn",
      html: '<button type="button" id="export-btn" class="primary Toolbar_export__3xKz1"><svg/> Export</button>',
      source: { file: "src/components/Toolbar.tsx", line: 8, attribute: "data-source", distance: 1 },
    });
  });

  it("describes a column header with the readable path of D3", () => {
    const info = describeElement(q("#orders-table thead th:nth-child(3)"));
    expect(info).toMatchObject({
      tag: "th",
      text: "Quantity",
      path: "main › section#orders › table#orders-table › thead › tr › th[3]",
      html: "<th>Quantity</th>",
      selectorUnique: true,
    });
    expect(info.hint).toBeUndefined();
  });

  it("gives table cells their column header as hint", () => {
    const cell = q("#orders-table tbody tr:nth-child(2) td:nth-child(3)");
    expect(describeElement(cell)).toMatchObject({ text: "1", hint: "Quantity" });
  });

  it("gives submit buttons their form as hint", () => {
    expect(describeElement(q("#settings-form button"))).toMatchObject({ text: "Save", hint: "form#settings-form" });
    expect(describeElement(q("#export-btn")).hint).toBeUndefined(); // type="button"
  });

  it("reads labels from aria-label, aria-labelledby and <label for>", () => {
    expect(describeElement(q('[aria-label="More actions"]'))).toMatchObject({ text: "⋯", label: "More actions" });
    expect(describeElement(q("#orders")).label).toBe("Orders");
    expect(describeElement(q("#display-name"))).toMatchObject({ text: "", label: "Display name" });
  });

  it("names landmarks without generated ids", () => {
    expect(describeElement(q('[aria-label="More actions"]')).path).toBe("main › section#orders › button«More actions»");
    expect(readablePath(q("#orders-table tbody tr:nth-child(3) button"))).toBe(
      "main › section#orders › table#orders-table › tbody › tr[3] › td[5] › button",
    );
    expect(readablePath(index.body)).toBe("body");
  });

  it("keeps tag, selector, path and label of sensitive fields but no value", () => {
    const password = q("#password") as HTMLInputElement;
    password.value = "CANARY-7391";
    password.setAttribute("value", "CANARY-7391");
    expect(describeElement(password)).toEqual({
      tag: "input",
      text: "",
      label: "Password",
      selector: "#password",
      selectorUnique: true,
      path: "main › section«Settings» › form#settings-form › input#password",
      html: '<input id="password" name="password" type="password">',
      sensitive: true,
    });
  });

  it("redacts a data-sensitive block and keeps it out of its ancestors' text", () => {
    const note = describeElement(q(".private-note"));
    expect(note).toMatchObject({ text: "", html: '<div class="private-note">[redacted]</div>', sensitive: true });
    const form = JSON.stringify(describeElement(q("#settings-form")));
    expect(form).not.toContain("Private note");
    expect(form).not.toContain("Jane Doe");
    expect(form).not.toContain("Default textarea content");
  });

  // PRIVACY ATTACK (D8): a sensitive field's `text` is blanked, but nothing stopped its own
  // aria-label/title/placeholder/alt — often mirroring the current value in real apps — from
  // being read into `label`, since labelOf() never checked the element's own sensitivity.
  it("never puts a sensitive element's own aria-label/title/placeholder/alt into its label", () => {
    document.body.innerHTML =
      '<input id="a" type="password" aria-label="CANARY-7391">' +
      '<input id="b" autocomplete="cc-number" title="CANARY-7391">' +
      '<input id="c" data-sensitive placeholder="CANARY-7391">' +
      '<input id="d" type="text" alt="CANARY-7391" autocomplete="one-time-code">';
    for (const id of ["a", "b", "c", "d"]) {
      const info = describeElement(document.getElementById(id) as Element);
      expect(info.label, id).not.toBe("CANARY-7391");
      expect(JSON.stringify(info)).not.toContain("CANARY-7391");
    }
  });

  it("still reads label from an element's own aria-label/title when it is not sensitive", () => {
    document.body.innerHTML = '<button id="go" aria-label="Export orders">Go</button>';
    expect(describeElement(document.getElementById("go") as Element).label).toBe("Export orders");
  });

  // PRIVACY ATTACK (D8/D3): the readable path and the CSS selector are always kept for sensitive
  // elements too, and both used to read aria-label straight off the element (or an ancestor)
  // without checking sensitivity — the value would leak through `path`/`selector` even though
  // `text` and `html` were correctly redacted.
  it("never puts a sensitive element's aria-label into its path or selector", () => {
    document.body.innerHTML = '<input id="e" type="password" aria-label="CANARY-7391">';
    const info = describeElement(document.getElementById("e") as Element);
    expect(info.path).not.toContain("CANARY-7391");
    expect(info.selector).not.toContain("CANARY-7391");
  });

  it("never puts a data-sensitive ancestor's aria-label into a descendant's path", () => {
    document.body.innerHTML = '<section data-sensitive aria-label="CANARY-7391"><span id="f">x</span></section>';
    expect(describeElement(document.getElementById("f") as Element).path).not.toContain("CANARY-7391");
  });

  it("finds the nearest source attribute and its distance", () => {
    const other = loadPlayground("other.html").window.document;
    expect(findSource(q("article button", other), ["data-source"])).toEqual({
      file: "src/pages/Customers.tsx",
      line: 21,
      attribute: "data-source",
      distance: 2,
    });
    expect(describeElement(q("#orders-title")).source).toBeUndefined();
  });
});

describe("source parsing", () => {
  function sourceOf(value: string, attributes = ["data-source"]) {
    document.body.innerHTML = `<div data-source="${value}" data-loc="x.vue:1"><b>x</b></div>`;
    return findSource(document.querySelector("b") as Element, attributes);
  }

  it("parses file:line:col", () => {
    expect(sourceOf("src/App.tsx:40:7")).toEqual({ file: "src/App.tsx", line: 40, column: 7, attribute: "data-source", distance: 1 });
  });

  it("keeps Windows drive letters in the file", () => {
    expect(sourceOf("C:/app/src/App.tsx:12")).toMatchObject({ file: "C:/app/src/App.tsx", line: 12 });
  });

  it("keeps a bare file when there is no line", () => {
    expect(sourceOf("src/App.tsx")).toEqual({ file: "src/App.tsx", attribute: "data-source", distance: 1 });
  });

  it("checks the configured attributes in order at each level", () => {
    expect(sourceOf("src/App.tsx:1", ["data-loc", "data-source"])).toMatchObject({ file: "x.vue", attribute: "data-loc" });
  });
});
