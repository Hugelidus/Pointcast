/**
 * Typed message protocol between the extension contexts.
 *
 *   popup ───────── start / stop ─────────────▶ service worker ── recorder-start / recorder-stop ──▶ offscreen
 *   content script ─ get-state ───────────────▶ service worker ◀── event-count ───────────────────── offscreen
 *   content script ─ capture-event (draft) ───────────────────────────────────────────────────────▶ offscreen
 *
 * Every message is sent with chrome.runtime.sendMessage, which delivers it to ALL extension
 * pages and the service worker (never back to the sender). The `to` field says which context
 * must answer; every other listener ignores the message and, crucially, does not reply,
 * because the first reply wins.
 */
import { browser } from "wxt/browser";
import type { CapturedEventDraft } from "@pointcast/core";
import type { RecorderState } from "./recorder-state";

/** Answer to a user command (popup buttons). */
export type CommandResult = { ok: true } | { ok: false; error: string };

export type BackgroundMessage =
  | { to: "background"; type: "start" }
  | { to: "background"; type: "stop" }
  | { to: "background"; type: "get-state" }
  /** Sent by the offscreen document after it accepts an event. */
  | { to: "background"; type: "event-count"; count: number };

export type OffscreenMessage =
  | { to: "offscreen"; type: "recorder-start" }
  /**
   * extensionVersion travels with the message: offscreen documents cannot read the manifest.
   * sessionId is chosen by the service worker, which can check the downloads history for a
   * folder with the same name (two sessions started within the same second).
   */
  | { to: "offscreen"; type: "recorder-stop"; extensionVersion: string; sessionId: string }
  | { to: "offscreen"; type: "capture-event"; draft: CapturedEventDraft };

export type Message = BackgroundMessage | OffscreenMessage;

export type RecorderStartResult =
  | { ok: true; t0: number }
  /** "microphone-denied" tells the service worker to open the permission page. */
  | { ok: false; reason: "microphone-denied" | "error"; error: string };

/**
 * Both files are handed over as blob: URLs created by the offscreen document. Offscreen
 * documents only have chrome.runtime (no chrome.downloads), and runtime messages are JSON,
 * so the bytes cannot travel to the service worker cheaply. A blob URL is a short string that
 * chrome.downloads can fetch, because it belongs to the same extension origin. It stays valid
 * while the offscreen document is open, so the service worker closes the document only after
 * both downloads complete.
 */
export type RecorderStopResult =
  | {
      ok: true;
      sessionId: string;
      audioUrl: string;
      /** "audio.wav" normally; the raw recording's name when it could not be converted. */
      audioFileName: string;
      sessionUrl: string;
      durationMs: number;
      eventCount: number;
      /** Something the user should know although the session was saved (e.g. audio problems). */
      warning?: string;
    }
  | { ok: false; error: string };

/** `id` is the event id assigned by the recorder ("e1", ...). Rejected when not recording. */
export type CaptureEventResult = { accepted: true; id: string } | { accepted: false };

interface ResponseByType {
  start: CommandResult;
  stop: CommandResult;
  "get-state": RecorderState;
  "event-count": null;
  "recorder-start": RecorderStartResult;
  "recorder-stop": RecorderStopResult;
  "capture-event": CaptureEventResult;
}

export type ResponseOf<M extends Message> = ResponseByType[M["type"]];

type Target = Message["to"];
type MessageTo<T extends Target> = Extract<Message, { to: T }>;

/**
 * Resolves to `undefined` when the receiver failed while handling the message; rejects when
 * nobody is listening (e.g. "Receiving end does not exist" if the offscreen document is gone).
 */
export function sendMessage<M extends Message>(message: M): Promise<ResponseOf<M> | undefined> {
  return browser.runtime.sendMessage(message) as Promise<ResponseOf<M> | undefined>;
}

function isMessageTo<T extends Target>(target: T, value: unknown): value is MessageTo<T> {
  return typeof value === "object" && value !== null && (value as { to?: unknown }).to === target;
}

/**
 * Registers the handler for all messages addressed to `target`.
 * Uses sendResponse + `return true` (keep the channel open for an async answer) because
 * that is the form every Chrome version supports; returning a Promise from the listener is not.
 */
export function listenFor<T extends Target>(
  target: T,
  handle: (message: MessageTo<T>) => Promise<ResponseOf<MessageTo<T>>>,
): void {
  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (!isMessageTo(target, message)) return false;
    handle(message).then(sendResponse, (error: unknown) => {
      console.error(`[pointcast] ${target} failed to handle "${message.type}"`, error);
      sendResponse(undefined);
    });
    return true;
  });
}
