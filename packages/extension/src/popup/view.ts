import { SESSIONS_FOLDER } from "@pointcast/core";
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

/** mm:ss, or h:mm:ss past one hour. Negative input (clock skew) shows as zero. */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}
