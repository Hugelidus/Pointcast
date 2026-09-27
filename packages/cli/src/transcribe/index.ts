import {
  LocalTranscriptionEngine,
  TranscriptionError,
  type TranscribeOptions,
  type TranscriptionEngine,
} from "@pointcast/transcribe";
import type { WordsFile } from "@pointcast/core";
import { CliError } from "../errors";
import { OpenAiTranscriptionEngine, type OpenAiEngineOptions } from "./openai";

export type { TranscribeOptions, TranscriptionEngine } from "@pointcast/transcribe";
export { OpenAiTranscriptionEngine, type OpenAiEngineOptions } from "./openai";

export type EngineName = "local" | "openai";

/** Options accepted by the CLI's `--engine`/`--model`/`--threads` flags (packages/cli/src/index.ts). */
export interface CreateEngineOptions {
  model?: string;
  threads?: number;
}

/** Picks and constructs an engine by the name the CLI's `--engine` flag accepts. */
export function createEngine(engineName: EngineName, options: CreateEngineOptions = {}): TranscriptionEngine {
  switch (engineName) {
    case "local":
      return new CliLocalEngine(new LocalTranscriptionEngine({ model: options.model, threads: options.threads }));
    case "openai": {
      const openaiOpts: OpenAiEngineOptions = { model: options.model };
      return new OpenAiTranscriptionEngine(openaiOpts);
    }
    default: {
      const exhaustive: never = engineName;
      throw new Error(`Unknown transcription engine: ${exhaustive as string}`);
    }
  }
}

/**
 * The shared local engine speaks to any interface; this adds what only the CLI says: which flag
 * fixes a language problem, and the note about the unsupported prompt.
 */
class CliLocalEngine implements TranscriptionEngine {
  readonly name: string;

  constructor(private readonly engine: LocalTranscriptionEngine) {
    this.name = engine.name;
  }

  async transcribe(samples: Float32Array, opts: TranscribeOptions): Promise<WordsFile> {
    if (opts.prompt) warnPromptUnsupportedOnce();
    try {
      return await this.engine.transcribe(samples, opts);
    } catch (error) {
      if (!(error instanceof TranscriptionError)) throw error;
      throw new CliError(
        error.code === "language-uncertain"
          ? `${error.message} Pass it with --language (e.g. --language es) or set POINTCAST_LANGUAGE. Nothing was written.`
          : `${error.message} Pass it with --language.`,
      );
    }
  }
}

// Warn at most once per process: transcribing a whole session directory can call
// transcribe() many times, and the cause (a library limitation, not a user mistake) does
// not change between calls.
let warnedPromptUnsupported = false;
function warnPromptUnsupportedOnce(): void {
  if (warnedPromptUnsupported) return;
  warnedPromptUnsupported = true;
  // Printed because docs/decisions.md D1 promises this prompt: the user should know when it is
  // not applied (see LocalTranscriptionEngine's doc comment for why it is not).
  console.warn(
    "[pointcast] note: the local engine cannot use the captured element texts as Whisper's initial prompt " +
      "(not supported by @huggingface/transformers yet), so rare UI labels may be misspelled. " +
      "--engine openai uses them.",
  );
}
