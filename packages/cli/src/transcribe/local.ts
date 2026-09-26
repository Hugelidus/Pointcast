import { pipeline, env, Tensor } from "@huggingface/transformers";
import type { AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";
import type { Word, WordsFile } from "@pointcast/core";
import { CliError } from "../errors";
import { pickLanguage, requireConfidentLanguage, speechStartSample, type LanguageGuess } from "./language";
import { dropReemittedWords } from "./monotonic";
import type { TranscribeOptions, TranscriptionEngine } from "./types";

export interface LocalEngineOptions {
  /** A multilingual Whisper ONNX repo id, e.g. "onnx-community/whisper-base". */
  model?: string;
  /** ONNX intra/inter-op thread count. Left unset, onnxruntime picks its own default. */
  threads?: number;
  /** Seconds per chunk for audio longer than this; 0 disables chunking. */
  chunkLengthS?: number;
  /** Overlap between consecutive chunks in seconds. Defaults to chunkLengthS / 6 (the library's own default). */
  strideLengthS?: number;
}

/**
 * Xenova/whisper-base, not an onnx-community equivalent: word-level timestamps need
 * cross-attentions in the ONNX export (`_extract_token_timestamps` in the library), and at
 * least onnx-community/whisper-tiny's export omits them ("Model outputs must contain cross
 * attentions to extract timestamps" — confirmed by hand while wiring this up). The Xenova
 * org's whisper exports were built for transformers.js from the start and do include them.
 *
 * Why base (scripts/bench/results.json, 2026-09-26, 152 s Spanish fixture, 4 threads): 93 % of
 * words right, word starts within 165 ms median / 265 ms p90, transcribed in 24 s. That meets
 * plan step 3's "under 60 s" with room to spare. tiny is less accurate (87 %); small (96 %,
 * 66 s) and large-v3-turbo (96 %, 122 s) miss the budget and do not time words any better.
 */
const DEFAULT_MODEL = "Xenova/whisper-base";

/** Matches the library's own "long audio" example (docs comment in automatic-speech-recognition.d.ts). */
const DEFAULT_CHUNK_LENGTH_S = 30;

/** Whisper's input window: 30 s at 16 kHz. Language detection looks at one window. */
const WHISPER_WINDOW_SAMPLES = 30 * 16000;

/**
 * The parts of the pipeline that language detection needs. The library's public types do not
 * describe calling the model directly, so this names only what is used.
 */
interface WhisperParts {
  processor: (audio: Float32Array) => Promise<{ input_features: unknown }>;
  model: ((inputs: { input_features: unknown; decoder_input_ids: Tensor }) => Promise<{ logits: Tensor }>) & {
    generation_config: { decoder_start_token_id: number; lang_to_id?: Record<string, number> | null };
  };
}

/**
 * Runs Whisper locally via @huggingface/transformers (D1: local by default, no API key,
 * audio never leaves the machine). One instance loads its model once and reuses it across
 * `transcribe()` calls, since model load time dominates for anything shorter than a couple
 * of minutes (see the benchmark report in scripts/bench/transcribe.ts's output).
 */
export class LocalTranscriptionEngine implements TranscriptionEngine {
  readonly name: string;
  private readonly modelId: string;
  private readonly threads?: number;
  private readonly chunkLengthS: number;
  private readonly strideLengthS?: number;
  private pipelinePromise?: Promise<AutomaticSpeechRecognitionPipeline>;

  constructor(options: LocalEngineOptions = {}) {
    this.modelId = options.model ?? DEFAULT_MODEL;
    this.threads = options.threads;
    this.chunkLengthS = options.chunkLengthS ?? DEFAULT_CHUNK_LENGTH_S;
    this.strideLengthS = options.strideLengthS;
    this.name = `local:${this.modelId}`;
  }

  private async getPipeline(): Promise<AutomaticSpeechRecognitionPipeline> {
    if (!this.pipelinePromise) {
      if (this.threads && this.threads > 0) {
        // env.backends.onnx.wasm.numThreads is the only thread knob transformers.js exposes
        // for the WASM backend (used when onnxruntime-node's native binary is unavailable for
        // the host platform/arch). The knob that actually applies on a normal Node install —
        // onnxruntime-node — is the session_options passed to pipeline() below. `wasm` itself
        // is a readonly reference (always present once the onnx backend module loads) — only
        // its own fields can be assigned, so we guard rather than replace the object.
        if (env.backends.onnx.wasm) {
          env.backends.onnx.wasm.numThreads = this.threads;
        }
      }
      this.pipelinePromise = pipeline("automatic-speech-recognition", this.modelId, {
        session_options:
          this.threads && this.threads > 0
            ? { executionProviders: ["cpu"], intraOpNumThreads: this.threads, interOpNumThreads: this.threads }
            : undefined,
      });
    }
    return this.pipelinePromise;
  }

  /**
   * Forces the model to load without transcribing anything. Exposed so callers that need to
   * report load time and transcription time separately (scripts/bench/transcribe.ts) can time
   * them apart — `transcribe()` alone conflates "first call loads the model" with "then it runs".
   */
  async preload(): Promise<void> {
    await this.getPipeline();
  }

  async transcribe(samples: Float32Array, opts: TranscribeOptions): Promise<WordsFile> {
    if (opts.prompt) {
      warnPromptUnsupportedOnce();
    }

    const asr = await this.getPipeline();
    // Never let the library fall back to English silently (see language.ts).
    const language = opts.language ?? requireConfidentLanguage(await this.detectLanguage(asr, samples));
    const output = (await asr(samples, {
      return_timestamps: "word",
      chunk_length_s: this.chunkLengthS,
      stride_length_s: this.strideLengthS,
      language,
      task: "transcribe",
    })) as { text: string; chunks?: { text: string; timestamp: [number, number | null] }[] };

    const words: Word[] = (output.chunks ?? []).map((chunk) => ({
      text: chunk.text,
      start: secondsToMs(chunk.timestamp[0]),
      // The final word of a chunk can have a null end timestamp (Whisper did not predict
      // one before generation stopped); fall back to its start rather than leaving it out.
      end: secondsToMs(chunk.timestamp[1] ?? chunk.timestamp[0]),
    }));

    return {
      schemaVersion: 1,
      engine: this.name,
      language,
      // Chunked long-form output can repeat the overlap between chunks (monotonic.ts).
      words: dropReemittedWords(words),
    };
  }

  /**
   * Scores Whisper's language tokens once: the encoder on the first 30 s of speech, then one
   * decoder step after the start-of-transcript token, whose prediction is the language.
   * Costs under a second with whisper-base, much less than the transcription itself.
   */
  private async detectLanguage(asr: AutomaticSpeechRecognitionPipeline, samples: Float32Array): Promise<LanguageGuess> {
    const { processor, model } = asr as unknown as WhisperParts;
    const { decoder_start_token_id: startToken, lang_to_id: languageTokens } = model.generation_config;
    if (!languageTokens) {
      throw new CliError(`${this.modelId} cannot detect the spoken language. Pass it with --language.`);
    }
    const from = speechStartSample(samples);
    const { input_features } = await processor(samples.subarray(from, from + WHISPER_WINDOW_SAMPLES));
    const decoder_input_ids = new Tensor("int64", BigInt64Array.from([BigInt(startToken)]), [1, 1]);
    const { logits } = await model({ input_features, decoder_input_ids });
    // logits: [batch 1, positions 1, vocabulary]; the scores of the last position are at the end.
    const vocabulary = logits.dims.at(-1) ?? 0;
    const data = logits.data as Float32Array;
    const offset = data.length - vocabulary;
    const scores = new Map<string, number>();
    for (const [token, id] of Object.entries(languageTokens)) {
      scores.set(token, data[offset + id] ?? Number.NEGATIVE_INFINITY);
    }
    return pickLanguage(scores);
  }
}

function secondsToMs(seconds: number): number {
  return Math.round(seconds * 1000);
}

// Warn at most once per process: transcribing a whole session directory can call
// transcribe() many times, and the cause (a library limitation, not a user mistake) does
// not change between calls.
let warnedPromptUnsupported = false;
function warnPromptUnsupportedOnce(): void {
  if (warnedPromptUnsupported) return;
  warnedPromptUnsupported = true;
  // Printed because docs/decisions.md D1 promises this prompt: the user should know when it is
  // not applied. @huggingface/transformers 4.3 declares Whisper's prompt_ids but does not
  // implement them (no WhisperProcessor.get_prompt_ids, and generate() ignores the option).
  console.warn(
    "[pointcast] note: the local engine cannot use the captured element texts as Whisper's initial prompt " +
      "(not supported by @huggingface/transformers yet), so rare UI labels may be misspelled. " +
      "--engine openai uses them.",
  );
}
