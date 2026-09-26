import { describe, expect, it } from "vitest";
import { validateSessionFile } from "./session-file";

function validSession(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id: "2026-01-01_00-00-00",
    startedAt: "2026-01-01T00:00:00.000Z",
    t0: 1,
    durationMs: 1000,
    audio: { file: "audio.wav", format: "wav", sampleRate: 16000, channels: 1 },
    recorder: { extensionVersion: "0.1.0", userAgent: "test" },
    events: [
      {
        id: "e1",
        gesture: "click",
        tStart: 0,
        tEnd: 0,
        url: "http://localhost/",
        element: { tag: "button", text: "Go", selector: "#go", selectorUnique: true, path: "button", html: "<button>Go</button>" },
      },
    ],
  };
}

describe("validateSessionFile", () => {
  it("accepts a well-formed session.json", () => {
    const session = validateSessionFile(validSession(), "session.json");
    expect(session.id).toBe("2026-01-01_00-00-00");
    expect(session.events).toHaveLength(1);
  });

  it("names the field on a schemaVersion mismatch", () => {
    const raw = { ...validSession(), schemaVersion: 2 };
    expect(() => validateSessionFile(raw, "session.json")).toThrowError(/schemaVersion.*must be 1/);
  });

  it("names the field for a missing required top-level field", () => {
    const raw = validSession();
    delete raw.durationMs;
    expect(() => validateSessionFile(raw, "session.json")).toThrowError(/durationMs/);
  });

  it("names the field for a missing nested audio field", () => {
    const raw = validSession();
    raw.audio = { format: "wav", sampleRate: 16000, channels: 1 };
    expect(() => validateSessionFile(raw, "session.json")).toThrowError(/audio\.file/);
  });

  it("rejects an audio.file that points outside the session folder", () => {
    const outside = ["../../../Recordings/meeting.wav", "..\\secret.wav", "/etc/audio.wav", "C:\\x.wav", "C:x.wav", "..", "sub/audio.wav"];
    for (const file of outside) {
      const raw = validSession();
      raw.audio = { file, format: "wav", sampleRate: 16000, channels: 1 };
      expect(() => validateSessionFile(raw, "session.json"), file).toThrowError(/audio\.file.*without any path/);
    }
  });

  it("names the field for a malformed event", () => {
    const raw = validSession();
    raw.events = [{ id: "e1", gesture: "not-a-gesture", tStart: 0, tEnd: 0, url: "x", element: {} }];
    expect(() => validateSessionFile(raw, "session.json")).toThrowError(/events\[0\]\.gesture/);
  });

  it("rejects a non-object root", () => {
    expect(() => validateSessionFile(null, "session.json")).toThrowError();
    expect(() => validateSessionFile("nope", "session.json")).toThrowError();
  });
});
