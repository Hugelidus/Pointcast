export type { TranscribeOptions, TranscriptionEngine } from "./types";
export { LocalTranscriptionEngine, type LocalEngineOptions } from "./local";
export { OpenAiTranscriptionEngine, type OpenAiEngineOptions } from "./openai";

import { LocalTranscriptionEngine, type LocalEngineOptions } from "./local";
import { OpenAiTranscriptionEngine, type OpenAiEngineOptions } from "./openai";
import type { TranscriptionEngine } from "./types";

export type EngineName = "local" | "openai";

/** Options accepted by the CLI's `--engine`/`--model`/`--threads` flags (packages/cli/src/index.ts). */
export interface CreateEngineOptions {
  model?: string;
  threads?: number;
}

/** Picks and constructs an engine by the name the CLI's `--engine` flag accepts. */
export function createEngine(engineName: EngineName, options: CreateEngineOptions = {}): TranscriptionEngine {
  switch (engineName) {
    case "local": {
      const localOpts: LocalEngineOptions = { model: options.model, threads: options.threads };
      return new LocalTranscriptionEngine(localOpts);
    }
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
