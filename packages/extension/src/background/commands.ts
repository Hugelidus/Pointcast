import { browser } from "wxt/browser";
import { sendMessage, type CommandResult } from "../messages";
import { toggleCommand, type RecorderState } from "../recorder-state";
import { formatSessionId, nextFreeSessionId } from "../session-id";
import { readState, resetCapturedEvents, writeCapturedEvent, writeEventCount, writeState } from "../state-store";
import { showBadge } from "./badge";
import { attachToOpenTabs } from "./content-scripts";
import { closeOffscreenDocument, ensureOffscreenDocument, hasOffscreenDocument } from "./offscreen-document";
import { downloadsOutcome, sessionIdsInHistory, startSessionDownloads } from "./session-downloads";

/**
 * The service worker's command handlers. Each one reads the state from storage, acts, and
 * writes the new state back: nothing survives in variables between events (D6).
 */

/** getUserMedia and the recorder start take well under a second; this only catches a hang. */
export const START_TIMEOUT_MS = 20_000;
/**
 * Stopping decodes and resamples the whole recording, which takes seconds even for an hour of
 * audio. Chrome ends a service worker event that runs for 5 minutes, so give up before that.
 */
export const STOP_TIMEOUT_MS = 180_000;

async function setState(state: RecorderState): Promise<void> {
  await writeState(state);
  await showBadge(state);
}

/** Back to idle, keeping where the last session went so the popup can still show it. */
function idle(
  previous: RecorderState,
  outcome: { lastSessionId?: string; error?: string; warning?: string } = {},
): RecorderState {
  const lastSessionId = outcome.lastSessionId ?? previous.lastSessionId;
  return {
    status: "idle",
    ...(lastSessionId ? { lastSessionId } : {}),
    ...(outcome.error ? { error: outcome.error } : {}),
    ...(outcome.warning ? { warning: outcome.warning } : {}),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Rejects when the recorder does not answer in time, so the state can never stay busy forever. */
function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The recorder did not ${what} in time.`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function startRecording(): Promise<CommandResult> {
  const state = await readState();
  if (state.status !== "idle") return { ok: false, error: `Cannot start while ${state.status}.` };

  await setState({ ...idle(state), status: "starting" });
  await resetCapturedEvents();
  // Every local tab gets a live content script before the recording is reported as started:
  // a tab opened before the extension was (re)loaded would otherwise capture nothing (D6).
  // Runs alongside the recorder start, so it normally adds no delay (at most ATTACH_TIMEOUT_MS,
  // for a tab that cannot answer). It never rejects: a tab that cannot be attached does not
  // stop the recording, and the popup shows the active tab's status.
  const attaching = attachToOpenTabs();
  try {
    await ensureOffscreenDocument();
    const result = await withTimeout(sendMessage({ to: "offscreen", type: "recorder-start" }), START_TIMEOUT_MS, "start");
    if (!result) throw new Error("The recorder did not answer.");
    if (!result.ok) {
      await closeOffscreenDocument();
      await setState(idle(state, { error: result.error }));
      // The grant must come from a visible extension page; the offscreen document cannot prompt (D6).
      if (result.reason === "microphone-denied") {
        await browser.tabs.create({ url: browser.runtime.getURL("/permission.html") });
      }
      return { ok: false, error: result.error };
    }
    await attaching;
    await setState({ status: "recording", t0: result.t0 });
    return { ok: true };
  } catch (error) {
    const message = errorMessage(error);
    await closeOffscreenDocument().catch(() => undefined);
    await setState(idle(state, { error: message }));
    return { ok: false, error: message };
  }
}

/** A folder name no earlier session used, from the downloads history and the last saved id. */
async function chooseSessionId(state: RecorderState): Promise<string> {
  const base = formatSessionId(new Date(state.t0 ?? Date.now()));
  const taken = await sessionIdsInHistory(base).catch(() => new Set<string>());
  if (state.lastSessionId) taken.add(state.lastSessionId);
  return nextFreeSessionId(base, taken);
}

export async function stopRecording(): Promise<CommandResult> {
  const state = await readState();
  if (state.status !== "recording") return { ok: false, error: `Cannot stop while ${state.status}.` };

  // The id is stored before asking the recorder, so a restarted service worker can resume
  // this stop with the same folder name (recoverInterruptedTransition).
  const stopping: RecorderState = { ...state, status: "stopping", sessionId: await chooseSessionId(state) };
  await setState(stopping);
  return saveRecording(stopping);
}

/** Asks the recorder for the files and starts their downloads; state must be "stopping" with a sessionId. */
async function saveRecording(state: RecorderState): Promise<CommandResult> {
  try {
    const result = await withTimeout(
      sendMessage({
        to: "offscreen",
        type: "recorder-stop",
        extensionVersion: browser.runtime.getManifest().version,
        sessionId: state.sessionId ?? formatSessionId(new Date(state.t0 ?? Date.now())),
      }),
      STOP_TIMEOUT_MS,
      "finish saving",
    );
    if (!result) throw new Error("The recorder did not answer.");
    if (!result.ok) throw new Error(result.error);
    const pendingDownloads = await startSessionDownloads(result);
    await writeEventCount(result.eventCount);
    await setState({
      ...state,
      status: "stopping",
      sessionId: result.sessionId,
      pendingDownloads,
      ...(result.warning ? { warning: result.warning } : {}),
    });
    // Small files may complete before their ids were stored, i.e. before onChanged could
    // recognise them as ours, so check once right away.
    await finishSessionIfSaved();
    return { ok: true };
  } catch (error) {
    // Also the path when the offscreen document is gone (e.g. it crashed): sendMessage then
    // rejects with "Receiving end does not exist", and the state goes back to idle.
    const message = errorMessage(error);
    await closeOffscreenDocument().catch(() => undefined);
    await setState(idle(state, { error: message }));
    return { ok: false, error: message };
  }
}

/**
 * Ends the session once every download has finished. Called after the downloads start and on
 * every downloads.onChanged event; it is idempotent, so a race between the two is harmless.
 * The offscreen document must stay open until then: it owns the blob URLs being downloaded.
 */
export async function finishSessionIfSaved(): Promise<void> {
  const state = await readState();
  if (state.status !== "stopping" || !state.pendingDownloads || !state.sessionId) return;
  const outcome = await downloadsOutcome(state.pendingDownloads);
  if (outcome === "in-progress") return;
  await closeOffscreenDocument();
  await setState(
    outcome === "complete"
      ? idle(state, { lastSessionId: state.sessionId, ...(state.warning ? { warning: state.warning } : {}) })
      : idle(state, { error: `Saving session ${state.sessionId} failed; see chrome://downloads.` }),
  );
}

/**
 * Runs once when the service worker starts, before it handles any message.
 *
 * "starting" and "stopping" are only left by the code that entered them, which awaits the
 * offscreen document. If Chrome stopped the service worker during that wait, the new instance
 * would find the state busy forever: the popup's button stays disabled and Record is refused
 * until the browser restarts. A new instance means the old one is gone, so a busy state here
 * is always interrupted: resume what can be resumed, and otherwise go back to idle.
 */
export async function recoverInterruptedTransition(): Promise<void> {
  const state = await readState();
  if (state.status === "starting") {
    // The recorder may hold the microphone without anyone knowing: close it.
    await closeOffscreenDocument().catch(() => undefined);
    await setState(idle(state, { error: "Recording did not start because the extension was restarted. Press Record again." }));
    return;
  }
  if (state.status !== "stopping") return;
  if (state.pendingDownloads) {
    await finishSessionIfSaved();
    return;
  }
  if (await hasOffscreenDocument()) {
    // The recorder answers a repeated stop with the same files, so the session is not lost.
    await saveRecording(state);
    return;
  }
  await setState(idle(state, { error: "The recording was lost: the extension was restarted while saving it." }));
}

/**
 * The keyboard shortcut: the same command the popup's Record/Stop button sends in this state
 * (toggleCommand), so a start still opens the permission page when the microphone is denied.
 */
export async function toggleRecording(): Promise<CommandResult> {
  return toggleCommand(await readState()) === "stop" ? stopRecording() : startRecording();
}

/** The offscreen document reports each accepted event; the popup shows the count and the last event. */
export async function recordEventCount(count: number, lastEvent: string): Promise<void> {
  // Written under their own keys, so this cannot race with the status changes above.
  if ((await readState()).status === "recording") await writeCapturedEvent(count, lastEvent);
}
