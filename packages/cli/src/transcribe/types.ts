import type { WordsFile } from "@pointcast/core";

/** Options common to every transcription engine. */
export interface TranscribeOptions {
  /** ISO 639-1 code, e.g. "es". When omitted, the local engine detects it on the first speech
   * (after skipping the leading silence every recording starts with, see D1) and refuses to
   * guess when unsure; OpenAI-compatible servers detect it themselves. */
  language?: string;
  /** Free-form hint text (e.g. the visible labels of captured elements) to bias vocabulary.
   * Not every engine can honor this — see each engine's own doc comment. */
  prompt?: string;
}

/**
 * A transcription backend. `packages/cli/src/index.ts` selects one by name; both engines
 * produce the same `WordsFile` shape so fusion (packages/core) never has to know which
 * engine ran (D1: the API engine exists for people who want speed/quality over locality,
 * not to add a second data shape).
 */
export interface TranscriptionEngine {
  /** Short identifier, e.g. "local:onnx-community/whisper-base" — stored verbatim in WordsFile.engine. */
  name: string;
  transcribe(samples: Float32Array, opts: TranscribeOptions): Promise<WordsFile>;
}
