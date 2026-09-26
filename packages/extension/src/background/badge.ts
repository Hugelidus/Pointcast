import { browser } from "wxt/browser";
import type { RecorderState } from "../recorder-state";

const BADGE_BY_STATUS: Record<RecorderState["status"], { text: string; color: string }> = {
  idle: { text: "", color: "#5f6368" },
  starting: { text: "…", color: "#5f6368" },
  recording: { text: "REC", color: "#d93025" },
  // Converting and saving takes a moment on long sessions; show that work is still going on.
  stopping: { text: "…", color: "#5f6368" },
};

export async function showBadge(state: RecorderState): Promise<void> {
  const { text, color } = BADGE_BY_STATUS[state.status];
  await browser.action.setBadgeBackgroundColor({ color });
  await browser.action.setBadgeText({ text });
}
