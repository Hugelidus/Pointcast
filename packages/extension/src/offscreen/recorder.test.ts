import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CapturedEventDraft, SessionFile } from "@pointcast/core";
import type { RecorderStopResult } from "../messages";

const T0 = 1_790_000_000_000;

const microphone = vi.hoisted(() => ({
  endedEarlyAt: undefined as number | undefined,
  stop: async () => new Blob(["webm bytes"], { type: "audio/webm" }),
}));
const audio = vi.hoisted(() => ({ recordingToWav: vi.fn() }));

vi.mock("../messages", () => ({ sendMessage: vi.fn(async () => null) }));
vi.mock("./audio", () => audio);
vi.mock("./microphone-recording", () => ({
  MicrophoneDeniedError: class extends Error {},
  MicrophoneRecording: {
    start: async () => ({
      t0: T0,
      get endedEarlyAt() {
        return microphone.endedEarlyAt;
      },
      stop: () => microphone.stop(),
    }),
  },
}));

const { Recorder } = await import("./recorder");
const { sendMessage } = await import("../messages");

const draft: CapturedEventDraft = {
  gesture: "point",
  atStart: T0 + 1500,
  atEnd: T0 + 1500,
  url: "http://localhost:5511/",
  element: { tag: "button", text: "Export", selector: "#export", selectorUnique: true, path: "button", html: "<button>Export</button>" },
};

async function recordOneEvent() {
  const recorder = new Recorder();
  await recorder.handle({ to: "offscreen", type: "recorder-start" });
  await recorder.handle({ to: "offscreen", type: "capture-event", draft });
  return recorder;
}

const stop = (recorder: InstanceType<typeof Recorder>) =>
  recorder.handle({ to: "offscreen", type: "recorder-stop", extensionVersion: "0.1.0", sessionId: "2026-09-26_18-30-05" }) as Promise<RecorderStopResult>;

async function savedSession(result: RecorderStopResult): Promise<SessionFile> {
  if (!result.ok) throw new Error(result.error);
  return JSON.parse(await (await fetch(result.sessionUrl)).text()) as SessionFile;
}

describe("Recorder capture", () => {
  it("reports the count and a summary of the event it accepted, for the popup", async () => {
    vi.mocked(sendMessage).mockClear();
    const recorder = await recordOneEvent();
    await recorder.handle({ to: "offscreen", type: "capture-event", draft: { ...draft, gesture: "click" } });

    expect(vi.mocked(sendMessage).mock.calls.map(([message]) => message)).toEqual([
      { to: "background", type: "event-count", count: 1, lastEvent: "button «Export» · Alt+click" },
      { to: "background", type: "event-count", count: 2, lastEvent: "button «Export» · click" },
    ]);
  });
});

describe("Recorder stop", () => {
  beforeEach(() => {
    microphone.endedEarlyAt = undefined;
    audio.recordingToWav.mockReset();
    audio.recordingToWav.mockResolvedValue({ wav: new Blob(["RIFF"], { type: "audio/wav" }), durationMs: 4000 });
  });

  it("saves audio.wav and session.json with the id the service worker chose", async () => {
    const result = await stop(await recordOneEvent());
    expect(result).toMatchObject({ ok: true, sessionId: "2026-09-26_18-30-05", audioFileName: "audio.wav", eventCount: 1 });
    expect(result.ok && result.warning).toBeFalsy();
    expect((await savedSession(result)).id).toBe("2026-09-26_18-30-05");
  });

  it("keeps every event and the raw recording when the audio cannot be decoded", async () => {
    audio.recordingToWav.mockRejectedValue(new Error("Unable to decode audio data"));
    const result = await stop(await recordOneEvent());

    expect(result).toMatchObject({ ok: true, audioFileName: "audio.webm", eventCount: 1 });
    expect(result.ok && result.warning).toMatch(/could not be converted.*ffmpeg/);
    const session = await savedSession(result);
    expect(session.events.map((event) => event.id)).toEqual(["e1"]);
    expect(session.durationMs).toBeGreaterThanOrEqual(0);
    if (result.ok) expect(await (await fetch(result.audioUrl)).text()).toBe("webm bytes");
  });

  it("tells the user when the microphone stopped by itself", async () => {
    microphone.endedEarlyAt = T0 + 65_000;
    const result = await stop(await recordOneEvent());
    expect(result.ok && result.warning).toMatch(/stopped by itself 01:05 into the recording/);
  });

  it("answers a repeated stop (service worker restarted mid-stop) with the same files", async () => {
    const recorder = await recordOneEvent();
    const first = await stop(recorder);
    const second = await stop(recorder);
    expect(second).toEqual(first);
    expect(audio.recordingToWav).toHaveBeenCalledTimes(1);
  });

  it("refuses to stop when nothing was ever recorded", async () => {
    expect(await stop(new Recorder())).toEqual({ ok: false, error: "Not recording" });
  });
});
