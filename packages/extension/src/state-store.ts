import { browser } from "wxt/browser";
import {
  EVENT_COUNT_KEY,
  LAST_EVENT_KEY,
  parseLastEvent,
  parseState,
  STATE_KEY,
  type RecorderState,
} from "./recorder-state";

/** chrome.storage.session: in memory, survives service worker restarts, cleared with the browser (D6). */
const area = browser.storage.session;

export async function readState(): Promise<RecorderState> {
  const stored = await area.get(STATE_KEY);
  return parseState(stored[STATE_KEY]);
}

/** Only the service worker writes the state; other contexts read it and follow onChanged. */
export async function writeState(state: RecorderState): Promise<void> {
  await area.set({ [STATE_KEY]: state });
}

export async function readEventCount(): Promise<number> {
  const stored = await area.get(EVENT_COUNT_KEY);
  const count = stored[EVENT_COUNT_KEY];
  return typeof count === "number" ? count : 0;
}

export async function writeEventCount(count: number): Promise<void> {
  await area.set({ [EVENT_COUNT_KEY]: count });
}

export async function readLastEvent(): Promise<string | undefined> {
  const stored = await area.get(LAST_EVENT_KEY);
  return parseLastEvent(stored[LAST_EVENT_KEY]);
}

/** The count and the event that produced it, in one write: the popup never shows one without the other. */
export async function writeCapturedEvent(count: number, lastEvent: string): Promise<void> {
  await area.set({ [EVENT_COUNT_KEY]: count, [LAST_EVENT_KEY]: lastEvent });
}

/** A new recording starts with nothing captured: no count, and no summary left from the previous one. */
export async function resetCapturedEvents(): Promise<void> {
  await area.set({ [EVENT_COUNT_KEY]: 0, [LAST_EVENT_KEY]: null });
}

export interface StoredChanges {
  state?: RecorderState;
  eventCount?: number;
  /** Present when it changed; null when it was cleared (a new recording started). */
  lastEvent?: string | null;
}

/** Calls `onChange` with whatever changed in the recorder keys; returns an unsubscribe function. */
export function watchStore(onChange: (changes: StoredChanges) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== "session") return;
    const result: StoredChanges = {};
    const state = changes[STATE_KEY];
    const count = changes[EVENT_COUNT_KEY];
    const lastEvent = changes[LAST_EVENT_KEY];
    if (state) result.state = parseState(state.newValue);
    if (count) result.eventCount = typeof count.newValue === "number" ? count.newValue : 0;
    if (lastEvent) result.lastEvent = parseLastEvent(lastEvent.newValue) ?? null;
    if (state || count || lastEvent) onChange(result);
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}
