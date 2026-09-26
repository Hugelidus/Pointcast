/**
 * Recorder state machine, shared by the service worker (the only writer), the popup and
 * the content scripts (readers). It lives in chrome.storage.session, never in variables,
 * because Chrome stops the service worker after ~30 s idle (D6).
 *
 *   idle ──start──▶ starting ──recorder started──▶ recording ──stop──▶ stopping ──files saved──▶ idle
 *     ▲                │ (microphone denied / error)                     │ (error)
 *     └────────────────┴─────────────────────────────────────────────────┘
 */

export type RecorderStatus = "idle" | "starting" | "recording" | "stopping";

export interface RecorderState {
  status: RecorderStatus;
  /** Date.now() at the MediaRecorder start event; set while recording and stopping. */
  t0?: number;
  /** Folder name of the session being saved; known once the recorder has stopped. */
  sessionId?: string;
  /** chrome.downloads ids of the files being saved; the session ends when all complete. */
  pendingDownloads?: number[];
  /** Last session saved successfully, so the popup can say where it went. */
  lastSessionId?: string;
  /** Human-readable reason of the last failure, shown in the popup. */
  error?: string;
  /** Problem with a session that was still saved (e.g. audio kept only as the raw recording). */
  warning?: string;
}

/** chrome.storage.session key holding the RecorderState. */
export const STATE_KEY = "recorder";

/**
 * chrome.storage.session key holding the number of events captured in the current session.
 * It is a separate key on purpose: the offscreen document reports counts while the popup
 * may be stopping the recording, and two read-modify-write cycles on one object would
 * overwrite each other's changes (e.g. a late count putting "recording" back after "stopping").
 */
export const EVENT_COUNT_KEY = "eventCount";

/**
 * chrome.storage.session key holding a one-line summary of the last captured event
 * ("button «Export» · Alt+click"), written together with the count; null after a new recording
 * started. Built by the recorder from the sanitized event (offscreen/event-summary.ts).
 */
export const LAST_EVENT_KEY = "lastEvent";

export const IDLE_STATE: RecorderState = { status: "idle" };

/** Storage may hold anything (or nothing, after a browser restart); fall back to idle. */
export function parseState(value: unknown): RecorderState {
  if (typeof value !== "object" || value === null) return IDLE_STATE;
  const status = (value as { status?: unknown }).status;
  const valid: readonly unknown[] = ["idle", "starting", "recording", "stopping"];
  return valid.includes(status) ? (value as RecorderState) : IDLE_STATE;
}

export function isRecording(state: RecorderState): boolean {
  return state.status === "recording";
}

/**
 * The command the Record/Stop button sends in this state, and so also the keyboard shortcut.
 * In a busy state the service worker refuses a start, so neither path can start a second recording.
 */
export function toggleCommand(state: RecorderState): "start" | "stop" {
  return state.status === "recording" ? "stop" : "start";
}

/** The stored summary, or undefined when there is none (cleared, never set, or malformed). */
export function parseLastEvent(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}
