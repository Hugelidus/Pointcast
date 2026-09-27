import { LocalTranscriptionEngine, TranscriptionError } from "@pointcast/transcribe";
import { transcribeWithFallback } from "./language";
import type { TranscribeJob, WorkerMessage } from "./protocol";
import { retryOn429 } from "./retry-fetch";

/**
 * Module worker spawned by the offscreen document for ONE transcription (client.ts). It runs in
 * a worker so the offscreen document stays responsive while Whisper uses every thread it was
 * given. The worker is terminated after the job, which is what frees ONNX Runtime's memory.
 *
 * Code comes only from the extension (MV3 forbids remote code): transformers.js is bundled, and
 * ONNX Runtime's .mjs/.wasm are served from public/ort/ via `wasmPaths`. Model weights are data:
 * they come from Hugging Face the first time and from the Cache API afterwards.
 */

// The extension's tsconfig has the DOM lib, not WebWorker: name only what a worker scope offers.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<TranscribeJob>) => void) | null;
  postMessage(message: WorkerMessage): void;
};

scope.onmessage = async ({ data: job }) => {
  try {
    const engine = new LocalTranscriptionEngine({
      threads: job.threads,
      wasmPaths: job.wasmPaths,
      remoteHost: job.remoteHost,
      remotePathTemplate: job.remotePathTemplate,
      fetch: retryOn429((input, init) => fetch(input, init)),
      onProgress: (progress) => scope.postMessage({ type: "progress", progress }),
    });
    const loadStart = performance.now();
    await engine.preload();
    const transcribeStart = performance.now();
    const { words, fallback } = await transcribeWithFallback(engine, job.samples, job.language, job.fallbackLanguage);
    scope.postMessage({
      type: "done",
      words,
      ...(fallback ? { fallback } : {}),
      loadMs: Math.round(transcribeStart - loadStart),
      transcribeMs: Math.round(performance.now() - transcribeStart),
    });
  } catch (error) {
    // Errors do not survive postMessage as classes: send the code and the message.
    scope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
      ...(error instanceof TranscriptionError ? { code: error.code } : {}),
    });
  }
};
