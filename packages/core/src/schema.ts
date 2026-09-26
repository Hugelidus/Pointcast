/**
 * Data contract between the extension (producer) and the CLI (consumer).
 * See docs/session-format.md for the prose version. All times are integer milliseconds.
 */

/**
 * Version of the session package format (session.json).
 * Bump it on any breaking change to these types.
 */
export const SCHEMA_VERSION = 1;

/** Milliseconds relative to t0, the moment the audio recorder actually started. */
export type Ms = number;

/**
 * How the user pointed at something.
 * - point:  Alt+click; the click is cancelled, so the app does not react.
 * - click:  plain click; the app reacts normally.
 * - select: drag (or double-click) text selection.
 */
export type Gesture = "point" | "click" | "select";

/** Location in the app's source code, read from an attribute such as data-source="src/App.tsx:12:5". */
export interface SourceRef {
  file: string;
  line?: number;
  column?: number;
  /** Attribute the value was read from, e.g. "data-source". */
  attribute: string;
  /** 0 = the element itself, 1 = its parent, and so on. */
  distance: number;
}

/** Everything captured about one DOM element. Already sanitized: nothing sensitive may reach this object. */
export interface ElementInfo {
  /** Lowercase tag name. */
  tag: string;
  /** Visible text, whitespace-collapsed and trimmed. Empty string when redacted. */
  text: string;
  /** Human label: aria-label, associated <label>, title, placeholder or alt. */
  label?: string;
  /** Extra context that pays off: the column header for a table cell, the form for a submit button. */
  hint?: string;
  /** CSS selector, unique in the document at capture time when selectorUnique is true. */
  selector: string;
  selectorUnique: boolean;
  /** Readable landmark path, e.g. "main › section#orders › table › thead › th[3]". */
  path: string;
  /** Sanitized, structurally trimmed outerHTML (capture budget, not render budget). */
  html: string;
  source?: SourceRef;
  /** True when the element or an ancestor is sensitive; text and html are redacted. */
  sensitive?: boolean;
}

export interface SelectionInfo {
  /** Selected text, trimmed. Empty string when redacted. */
  text: string;
  /** Present only when the common container is too large to be useful (e.g. <main>). */
  start?: ElementInfo;
  end?: ElementInfo;
}

/** An event as produced by the content script, before the recorder assigns ids and relative times. */
export interface CapturedEventDraft {
  gesture: Gesture;
  /** Epoch ms (Date.now()) when the gesture started: pointerdown/mousedown for selections, the click for clicks. */
  atStart: number;
  /** Epoch ms when the gesture ended: mouseup for selections; equals atStart for clicks. */
  atEnd: number;
  /** location.href at capture time. */
  url: string;
  /** Target element for clicks; common container of the selection for selections. */
  element: ElementInfo;
  selection?: SelectionInfo;
}

/** An event as stored in session.json. */
export interface CapturedEvent {
  /** "e1", "e2", ... in capture order. */
  id: string;
  gesture: Gesture;
  tStart: Ms;
  tEnd: Ms;
  url: string;
  element: ElementInfo;
  selection?: SelectionInfo;
}

/** Contents of session.json. */
export interface SessionFile {
  schemaVersion: typeof SCHEMA_VERSION;
  /** Also the folder name, e.g. "2026-09-26_18-30-05". */
  id: string;
  /** ISO 8601 wall-clock time of t0. */
  startedAt: string;
  /** Date.now() at the recorder's start event. Event and word times are relative to it. */
  t0: number;
  durationMs: Ms;
  audio: {
    /** File name relative to the session folder. */
    file: string;
    format: "wav";
    sampleRate: number;
    channels: number;
  };
  recorder: {
    extensionVersion: string;
    userAgent: string;
  };
  events: CapturedEvent[];
}

/** One transcribed word. */
export interface Word {
  /** Text as produced by the engine; may carry punctuation and a leading space. */
  text: string;
  /** Relative to the start of the audio, which is t0. */
  start: Ms;
  end: Ms;
  /** Engine confidence in [0, 1] when available. */
  probability?: number;
}

/** Contents of words.json, written next to session.json by the CLI. */
export interface WordsFile {
  schemaVersion: 1;
  /** Engine and model, e.g. "transformers.js:onnx-community/whisper-base". */
  engine: string;
  /** ISO 639-1 code, e.g. "es". */
  language?: string;
  words: Word[];
}
