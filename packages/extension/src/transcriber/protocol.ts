import type { WordsFile } from "@pointcast/core";
import type { TranscriptionErrorCode, TranscriptionProgress } from "@pointcast/transcribe";

/**
 * Messages between the offscreen document and the transcription worker it spawns for one job
 * (client.ts). The worker is terminated after every job: ONNX Runtime's WASM memory (about 1 GB
 * for whisper-base) is only given back to the system when the worker goes away.
 */

/** Everything the worker needs; it has no extension APIs, so the offscreen document fills this in. */
export interface TranscribeJob {
  type: "transcribe";
  /** 16 kHz mono PCM, sample 0 being t0. */
  samples: Float32Array;
  /** The user's choice; undefined means detect it. */
  language?: string;
  /** Used when detection is unsure: the language of the previous session. */
  fallbackLanguage?: string;
  threads: number;
  /** URL prefix of the ONNX Runtime files the extension ships (public/ort/). */
  wasmPaths: string;
  remoteHost?: string;
  remotePathTemplate?: string;
}

/** Set when auto-detection was unsure and another language was used instead (language.ts). */
export interface LanguageFallback {
  /** What detection thought, and how sure it was (0..1). */
  guess: { code: string; probability: number };
  /** The language the transcript was made in. */
  used: string;
  /** "last-used": the previous session's language; "best-guess": there was none, so the guess. */
  reason: "last-used" | "best-guess";
}

export interface TranscribeDone {
  type: "done";
  words: WordsFile;
  fallback?: LanguageFallback;
  /** Model download or cache read plus session creation, in ms. */
  loadMs: number;
  /** Language detection and transcription, in ms. */
  transcribeMs: number;
}

export type WorkerMessage =
  | { type: "progress"; progress: TranscriptionProgress }
  | TranscribeDone
  | { type: "error"; message: string; code?: TranscriptionErrorCode };
