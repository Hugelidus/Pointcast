import { SESSIONS_FOLDER } from "@pointcast/core";
import { LOCAL_HOSTS } from "../hosts";
import type { TabCapture } from "../messages";
import type { RecorderState } from "../recorder-state";

/** What the popup shows for a given state: pure, so it is unit-tested without a browser. */
export interface PopupView {
  statusText: string;
  buttonText: "Record" | "Stop";
  buttonEnabled: boolean;
  message: { text: string; isError: boolean } | null;
}

const STATUS_TEXT: Record<RecorderState["status"], string> = {
  idle: "Idle",
  starting: "Starting…",
  recording: "Recording",
  stopping: "Saving…",
};

export function popupView(state: RecorderState): PopupView {
  const busy = state.status === "starting" || state.status === "stopping";
  let message: PopupView["message"] = null;
  if (state.error) message = { text: state.error, isError: true };
  else if (state.status === "idle" && state.lastSessionId) {
    const saved = `Saved to Downloads/${SESSIONS_FOLDER}/${state.lastSessionId}/`;
    message = state.warning ? { text: `${saved} ${state.warning}`, isError: true } : { text: saved, isError: false };
  }
  return {
    statusText: STATUS_TEXT[state.status],
    buttonText: state.status === "recording" || state.status === "stopping" ? "Stop" : "Record",
    buttonEnabled: !busy,
    message,
  };
}

/**
 * "Last: button «Export» · Alt+click" while recording, so the user can confirm a gesture landed
 * without opening the files; null (hidden) otherwise. `lastEvent` is the recorder's summary.
 */
export function lastEventText(state: RecorderState, lastEvent: string | undefined): string | null {
  return state.status === "recording" && lastEvent ? `Last: ${lastEvent}` : null;
}

/**
 * The line about the Record/Stop keyboard shortcut. `shortcut` is the binding Chrome reports for
 * the command (chrome.commands.getAll): "" when there is none, because the user removed it or
 * another extension already had the suggested keys; undefined when it is not known, which hides
 * the line.
 */
export function shortcutHint(shortcut: string | undefined): string | null {
  if (shortcut === undefined) return null;
  if (shortcut === "") return "No keyboard shortcut for Record/Stop: set one in chrome://extensions/shortcuts.";
  return `${shortcut} starts or stops recording without opening this popup.`;
}

/** mm:ss, or h:mm:ss past one hour. Negative input (clock skew) shows as zero. */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/** What the popup says about the active tab, so a recording that captures nothing never goes unnoticed. */
export interface TabCaptureView {
  text: string;
  /**
   * ok: the tab is captured. warning: it is not, but nothing is being recorded.
   * error: it is not, while a recording is starting or running. muted: not known yet.
   */
  tone: "ok" | "warning" | "error" | "muted";
}

/** `capture` is undefined until the service worker has checked the tab. */
export function tabCaptureView(capture: TabCapture | undefined, state: RecorderState): TabCaptureView {
  if (!capture) return { text: "Checking this tab…", tone: "muted" };
  const missed: TabCaptureView["tone"] = state.status === "recording" || state.status === "starting" ? "error" : "warning";
  switch (capture.status) {
    case "attached":
      return state.status === "recording"
        ? { text: "Capturing this tab.", tone: "ok" }
        : { text: "This tab will be captured when you record.", tone: "ok" };
    case "not-local":
      return {
        text: `This tab is not captured: pointcast only runs on local dev hosts (${LOCAL_HOSTS.join(", ")}), not on file:// pages or remote sites.`,
        tone: missed,
      };
    case "unavailable":
      return {
        text: `This tab is not captured: pointcast could not attach to it (${capture.error}). Reload the page.`,
        tone: missed,
      };
  }
}
