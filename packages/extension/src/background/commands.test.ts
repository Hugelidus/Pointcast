import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Message, RecorderStopResult } from "../messages";
import type { RecorderState } from "../recorder-state";
import { formatSessionId } from "../session-id";

/** In-memory stand-ins for the Chrome APIs the service worker uses. */
const fake = vi.hoisted(() => {
  const storage = new Map<string, unknown>();
  const downloads = new Map<number, { id: number; filename: string; state: string }>();
  return {
    storage,
    downloads,
    offscreenOpen: false,
    sendMessage: vi.fn<(message: Message) => Promise<unknown>>(),
    /** Resolves the pending attachToOpenTabs() call. */
    finishAttaching: undefined as (() => void) | undefined,
    attachToOpenTabs: vi.fn<() => Promise<unknown[]>>(),
  };
});

vi.mock("wxt/browser", () => ({
  browser: {
    storage: {
      session: {
        get: async (key: string) => (fake.storage.has(key) ? { [key]: fake.storage.get(key) } : {}),
        set: async (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) fake.storage.set(key, value);
        },
      },
    },
    runtime: { getManifest: () => ({ version: "0.1.0" }), getURL: (path: string) => path },
    tabs: { create: vi.fn() },
    downloads: {
      download: async ({ filename }: { filename: string }) => {
        const id = fake.downloads.size + 1;
        fake.downloads.set(id, { id, filename: `C:\\Users\\me\\Downloads\\${filename.replace(/\//g, "\\")}`, state: "complete" });
        return id;
      },
      search: async (query: { id?: number; filenameRegex?: string }) => {
        const items = [...fake.downloads.values()];
        if (query.id !== undefined) return items.filter((item) => item.id === query.id);
        const pattern = new RegExp(query.filenameRegex ?? "");
        return items.filter((item) => pattern.test(item.filename));
      },
    },
  },
}));
vi.mock("../messages", () => ({ sendMessage: (message: Message) => fake.sendMessage(message) }));
vi.mock("./badge", () => ({ showBadge: async () => undefined }));
vi.mock("./content-scripts", () => ({ attachToOpenTabs: () => fake.attachToOpenTabs() }));
vi.mock("./offscreen-document", () => ({
  hasOffscreenDocument: async () => fake.offscreenOpen,
  ensureOffscreenDocument: async () => {
    fake.offscreenOpen = true;
  },
  closeOffscreenDocument: async () => {
    fake.offscreenOpen = false;
  },
}));

const commands = await import("./commands");
const { browser } = await import("wxt/browser");

const T0 = new Date(2026, 8, 26, 18, 30, 5, 500).getTime();
const BASE_ID = formatSessionId(new Date(T0));

const state = (): RecorderState => fake.storage.get("recorder") as RecorderState;

function recorderStops(extra: Partial<Extract<RecorderStopResult, { ok: true }>> = {}): void {
  fake.sendMessage.mockImplementation(async (message) => {
    if (message.type !== "recorder-stop") return undefined;
    return {
      ok: true,
      sessionId: message.sessionId,
      audioUrl: "blob:audio",
      audioFileName: "audio.wav",
      sessionUrl: "blob:session",
      durationMs: 1000,
      eventCount: 2,
      ...extra,
    } satisfies RecorderStopResult;
  });
}

beforeEach(() => {
  fake.storage.clear();
  fake.downloads.clear();
  fake.offscreenOpen = false;
  fake.sendMessage.mockReset();
  fake.attachToOpenTabs.mockReset();
  fake.attachToOpenTabs.mockResolvedValue([]);
  vi.mocked(browser.tabs.create).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("stopRecording", () => {
  it("saves both files under the timestamp id and returns to idle", async () => {
    fake.storage.set("recorder", { status: "recording", t0: T0 });
    fake.offscreenOpen = true;
    recorderStops();

    expect(await commands.stopRecording()).toEqual({ ok: true });
    expect(state()).toEqual({ status: "idle", lastSessionId: BASE_ID });
    expect(fake.offscreenOpen).toBe(false);
  });

  it("picks a new folder when a session in the same second already used the id", async () => {
    fake.downloads.set(99, { id: 99, filename: `C:\\Users\\me\\Downloads\\pointcast\\${BASE_ID}\\audio.wav`, state: "complete" });
    fake.storage.set("recorder", { status: "recording", t0: T0 });
    recorderStops();

    await commands.stopRecording();
    const stop = fake.sendMessage.mock.calls.map(([message]) => message).find((message) => message.type === "recorder-stop");
    expect(stop).toMatchObject({ sessionId: `${BASE_ID}-2` });
    expect(state().lastSessionId).toBe(`${BASE_ID}-2`);
    expect([...fake.downloads.values()].map((item) => item.filename).filter((name) => name.includes(`${BASE_ID}-2`))).toHaveLength(2);
  });

  it("keeps the recorder's warning for the popup", async () => {
    fake.storage.set("recorder", { status: "recording", t0: T0 });
    recorderStops({ audioFileName: "audio.webm", warning: "Audio kept as audio.webm." });

    await commands.stopRecording();
    expect(state()).toEqual({ status: "idle", lastSessionId: BASE_ID, warning: "Audio kept as audio.webm." });
    expect([...fake.downloads.values()].some((item) => item.filename.endsWith("audio.webm"))).toBe(true);
  });

  it("does not stay in 'stopping' when the recorder never answers", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fake.storage.set("recorder", { status: "recording", t0: T0 });
    fake.offscreenOpen = true;
    fake.sendMessage.mockImplementation(() => new Promise(() => undefined));

    const result = commands.stopRecording();
    await vi.advanceTimersByTimeAsync(commands.STOP_TIMEOUT_MS);
    expect(await result).toEqual({ ok: false, error: "The recorder did not finish saving in time." });
    expect(state().status).toBe("idle");
    expect(fake.offscreenOpen).toBe(false);
  });
});

describe("startRecording", () => {
  it("reports recording only after every local tab was attached", async () => {
    fake.sendMessage.mockResolvedValue({ ok: true, t0: T0 });
    fake.attachToOpenTabs.mockImplementation(
      () => new Promise((resolve) => (fake.finishAttaching = () => resolve([{ status: "attached" }]))),
    );

    const result = commands.startRecording();
    await vi.waitFor(() => expect(fake.sendMessage).toHaveBeenCalledWith({ to: "offscreen", type: "recorder-start" }));
    // Attaching started with the recorder, not after it, and the recorder is already running.
    expect(fake.attachToOpenTabs).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(state().status).toBe("starting");

    fake.finishAttaching?.();
    expect(await result).toEqual({ ok: true });
    expect(state()).toEqual({ status: "recording", t0: T0 });
  });

  it("records even when some tabs could not be attached", async () => {
    fake.sendMessage.mockResolvedValue({ ok: true, t0: T0 });
    fake.attachToOpenTabs.mockResolvedValue([{ status: "unavailable", error: "Frame with ID 0 is showing error page" }]);

    expect(await commands.startRecording()).toEqual({ ok: true });
    expect(state().status).toBe("recording");
  });

  it("does not stay in 'starting' when the recorder never answers", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fake.sendMessage.mockImplementation(() => new Promise(() => undefined));

    const result = commands.startRecording();
    await vi.advanceTimersByTimeAsync(commands.START_TIMEOUT_MS);
    expect(await result).toMatchObject({ ok: false });
    expect(state().status).toBe("idle");
  });

  it("starts with no events: the count and the previous recording's last event are cleared", async () => {
    fake.storage.set("eventCount", 7);
    fake.storage.set("lastEvent", "button «Export» · Alt+click");
    fake.sendMessage.mockResolvedValue({ ok: true, t0: T0 });

    await commands.startRecording();
    expect(fake.storage.get("eventCount")).toBe(0);
    expect(fake.storage.get("lastEvent")).toBeNull();
  });
});

describe("recordEventCount", () => {
  it("stores the count and the last event together while recording", async () => {
    fake.storage.set("recorder", { status: "recording", t0: T0 });
    await commands.recordEventCount(3, "th «Quantity» · selection");
    expect(fake.storage.get("eventCount")).toBe(3);
    expect(fake.storage.get("lastEvent")).toBe("th «Quantity» · selection");
  });

  it("ignores a late report once the recording is being saved", async () => {
    fake.storage.set("recorder", { status: "stopping", t0: T0 });
    await commands.recordEventCount(3, "th «Quantity» · selection");
    expect(fake.storage.has("eventCount")).toBe(false);
    expect(fake.storage.has("lastEvent")).toBe(false);
  });
});

describe("toggleRecording (keyboard shortcut)", () => {
  it("starts when idle and stops while recording, like the popup's button", async () => {
    fake.sendMessage.mockResolvedValue({ ok: true, t0: T0 });
    expect(await commands.toggleRecording()).toEqual({ ok: true });
    expect(state()).toEqual({ status: "recording", t0: T0 });

    recorderStops();
    expect(await commands.toggleRecording()).toEqual({ ok: true });
    expect(state()).toEqual({ status: "idle", lastSessionId: BASE_ID });
    expect(fake.sendMessage.mock.calls.map(([message]) => message.type)).toEqual(["recorder-start", "recorder-stop"]);
  });

  it("opens the permission page when the microphone is denied, like the popup's Record", async () => {
    fake.sendMessage.mockResolvedValue({ ok: false, reason: "microphone-denied", error: "Permission denied" });

    expect(await commands.toggleRecording()).toEqual({ ok: false, error: "Permission denied" });
    expect(browser.tabs.create).toHaveBeenCalledWith({ url: "/permission.html" });
    expect(state()).toEqual({ status: "idle", error: "Permission denied" });
  });

  it("changes nothing while starting or saving", async () => {
    for (const busy of [{ status: "starting" }, { status: "stopping", t0: T0, sessionId: BASE_ID }] as RecorderState[]) {
      fake.storage.set("recorder", busy);
      expect(await commands.toggleRecording()).toEqual({ ok: false, error: `Cannot start while ${busy.status}.` });
      expect(state()).toEqual(busy);
    }
    expect(fake.sendMessage).not.toHaveBeenCalled();
  });
});

describe("recoverInterruptedTransition (service worker restarted mid-transition)", () => {
  it("turns a stale 'starting' into idle, closes the offscreen document, and allows Record again", async () => {
    fake.storage.set("recorder", { status: "starting" });
    fake.offscreenOpen = true;

    await commands.recoverInterruptedTransition();
    expect(state()).toMatchObject({ status: "idle", error: expect.stringMatching(/Press Record again/) });
    expect(fake.offscreenOpen).toBe(false);

    fake.sendMessage.mockResolvedValue({ ok: true, t0: T0 });
    expect(await commands.startRecording()).toEqual({ ok: true });
  });

  it("resumes a stop whose answer was lost, with the stored session id", async () => {
    fake.storage.set("recorder", { status: "stopping", t0: T0, sessionId: `${BASE_ID}-3` });
    fake.offscreenOpen = true;
    recorderStops();

    await commands.recoverInterruptedTransition();
    expect(fake.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "recorder-stop", sessionId: `${BASE_ID}-3` }));
    expect(state()).toEqual({ status: "idle", lastSessionId: `${BASE_ID}-3` });
  });

  it("gives up with an error when the recorder is gone", async () => {
    fake.storage.set("recorder", { status: "stopping", t0: T0, sessionId: BASE_ID });

    await commands.recoverInterruptedTransition();
    expect(state()).toMatchObject({ status: "idle", error: expect.stringMatching(/lost/) });
  });

  it("finishes a session whose downloads completed while the worker was stopped", async () => {
    fake.downloads.set(1, { id: 1, filename: "a", state: "complete" });
    fake.downloads.set(2, { id: 2, filename: "b", state: "complete" });
    fake.storage.set("recorder", { status: "stopping", t0: T0, sessionId: BASE_ID, pendingDownloads: [1, 2] });

    await commands.recoverInterruptedTransition();
    expect(state()).toEqual({ status: "idle", lastSessionId: BASE_ID });
  });

  it("leaves idle and recording states alone", async () => {
    for (const current of [{ status: "idle" }, { status: "recording", t0: T0 }] as RecorderState[]) {
      fake.storage.set("recorder", current);
      await commands.recoverInterruptedTransition();
      expect(state()).toEqual(current);
    }
    expect(fake.sendMessage).not.toHaveBeenCalled();
  });
});
