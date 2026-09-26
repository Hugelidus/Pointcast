// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { UI_ATTRIBUTE } from "@pointcast/core";
import { createIndicator } from "./indicator";

const selector = `[${UI_ATTRIBUTE}]`;

describe("createIndicator", () => {
  afterEach(() => {
    for (const element of document.querySelectorAll(selector)) element.remove();
  });

  it("shows a single REC badge marked as pointcast UI", () => {
    const indicator = createIndicator(document);
    indicator.show();
    indicator.show();

    const hosts = document.querySelectorAll(selector);
    expect(hosts).toHaveLength(1);
    const badge = hosts[0]?.shadowRoot?.querySelector(".rec");
    expect(badge?.textContent).toBe("REC");
    expect(hosts[0]?.shadowRoot?.querySelector("style")?.textContent).toContain("pointer-events: none");
  });

  it("removes the badge on hide and can show it again", () => {
    const indicator = createIndicator(document);
    indicator.show();
    indicator.hide();
    expect(document.querySelector(selector)).toBeNull();
    indicator.show();
    expect(document.querySelectorAll(selector)).toHaveLength(1);
  });

  it("recreates the badge if the page removed it", () => {
    const indicator = createIndicator(document);
    indicator.show();
    document.querySelector(selector)?.remove();
    indicator.show();
    expect(document.querySelectorAll(selector)).toHaveLength(1);
  });
});
