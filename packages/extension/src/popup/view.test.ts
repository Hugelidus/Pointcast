import { describe, expect, it } from "vitest";
import { formatElapsed, lastEventText, popupView, shortcutHint, tabCaptureView } from "./view";

describe("popupView", () => {
  it("offers Record when idle and Stop while recording", () => {
    expect(popupView({ status: "idle" })).toMatchObject({ buttonText: "Record", buttonEnabled: true, message: null });
    expect(popupView({ status: "recording", t0: 1 })).toMatchObject({
      statusText: "Recording",
      buttonText: "Stop",
      buttonEnabled: true,
    });
  });

  it("disables the button during transitions", () => {
    expect(popupView({ status: "starting" }).buttonEnabled).toBe(false);
    expect(popupView({ status: "stopping", t0: 1 }).buttonEnabled).toBe(false);
  });

  it("tells where the last session was saved, unless there is an error", () => {
    expect(popupView({ status: "idle", lastSessionId: "2026-09-26_18-30-05" }).message).toEqual({
      text: "Saved to Downloads/pointcast/2026-09-26_18-30-05/",
      isError: false,
    });
    expect(popupView({ status: "idle", lastSessionId: "x", error: "Boom" }).message).toEqual({
      text: "Boom",
      isError: true,
    });
  });

  it("shows a warning about a session that was saved anyway", () => {
    expect(popupView({ status: "idle", lastSessionId: "x", warning: "Audio kept as audio.webm." }).message).toEqual({
      text: "Saved to Downloads/pointcast/x/ Audio kept as audio.webm.",
      isError: true,
    });
  });
});

describe("tabCaptureView", () => {
  const idle = { status: "idle" } as const;
  const recording = { status: "recording", t0: 1 } as const;

  it("says the tab is being checked until the service worker answers", () => {
    expect(tabCaptureView(undefined, idle)).toEqual({ text: "Checking this tab…", tone: "muted" });
  });

  it("confirms a tab with a live content script", () => {
    expect(tabCaptureView({ status: "attached" }, idle)).toEqual({
      text: "This tab will be captured when you record.",
      tone: "ok",
    });
    expect(tabCaptureView({ status: "attached" }, recording)).toEqual({ text: "Capturing this tab.", tone: "ok" });
  });

  it("explains that other hosts are never captured, as an error while recording", () => {
    const view = tabCaptureView({ status: "not-local" }, idle);
    expect(view.text).toBe(
      "This tab is not captured: pointcast only runs on local dev hosts (localhost, *.localhost, 127.0.0.1, [::1], *.test), not on file:// pages or remote sites.",
    );
    expect(view.tone).toBe("warning");
    expect(tabCaptureView({ status: "not-local" }, recording).tone).toBe("error");
    expect(tabCaptureView({ status: "not-local" }, { status: "starting" }).tone).toBe("error");
  });

  it("shows why a local tab could not be attached", () => {
    const capture = { status: "unavailable", error: "Frame with ID 0 is showing error page" } as const;
    expect(tabCaptureView(capture, recording)).toEqual({
      text: "This tab is not captured: pointcast could not attach to it (Frame with ID 0 is showing error page). Reload the page.",
      tone: "error",
    });
    expect(tabCaptureView(capture, idle).tone).toBe("warning");
  });
});

describe("lastEventText", () => {
  it("shows the last captured element while recording", () => {
    expect(lastEventText({ status: "recording", t0: 1 }, "button «Export» · Alt+click")).toBe(
      "Last: button «Export» · Alt+click",
    );
  });

  it("shows nothing before the first event, or when not recording", () => {
    expect(lastEventText({ status: "recording", t0: 1 }, undefined)).toBeNull();
    for (const status of ["idle", "starting", "stopping"] as const) {
      expect(lastEventText({ status }, "button «Export» · Alt+click")).toBeNull();
    }
  });
});

describe("shortcutHint", () => {
  it("names the binding as Chrome reports it: localized, per platform, or as the user changed it", () => {
    expect(shortcutHint("Alt+Shift+S")).toBe("Alt+Shift+S starts or stops recording without opening this popup.");
    expect(shortcutHint("Alt+Mayús+S")).toBe("Alt+Mayús+S starts or stops recording without opening this popup.");
    expect(shortcutHint("⌥⇧S")).toBe("⌥⇧S starts or stops recording without opening this popup.");
  });

  it("says where to set one when the command has no binding", () => {
    expect(shortcutHint("")).toBe("No keyboard shortcut for Record/Stop: set one in chrome://extensions/shortcuts.");
  });

  it("hides the line when the command is unknown", () => {
    expect(shortcutHint(undefined)).toBeNull();
  });
});

describe("formatElapsed", () => {
  it("formats minutes and seconds, and hours when needed", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(65_999)).toBe("01:05");
    expect(formatElapsed(3_723_000)).toBe("1:02:03");
    expect(formatElapsed(-500)).toBe("00:00");
  });
});
