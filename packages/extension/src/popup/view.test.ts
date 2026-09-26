import { describe, expect, it } from "vitest";
import { formatElapsed, popupView } from "./view";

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

describe("formatElapsed", () => {
  it("formats minutes and seconds, and hours when needed", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(65_999)).toBe("01:05");
    expect(formatElapsed(3_723_000)).toBe("1:02:03");
    expect(formatElapsed(-500)).toBe("00:00");
  });
});
