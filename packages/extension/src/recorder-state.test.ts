import { describe, expect, it } from "vitest";
import { IDLE_STATE, isRecording, parseState } from "./recorder-state";

describe("parseState", () => {
  it("falls back to idle for missing or malformed values", () => {
    expect(parseState(undefined)).toEqual(IDLE_STATE);
    expect(parseState(null)).toEqual(IDLE_STATE);
    expect(parseState({ status: "paused" })).toEqual(IDLE_STATE);
  });

  it("keeps a valid state as is", () => {
    const state = { status: "recording", t0: 1000 };
    expect(parseState(state)).toBe(state);
    expect(isRecording(parseState(state))).toBe(true);
  });
});
