import type { TranscriptionProgress } from "@pointcast/transcribe";
import type { TranscribeDone, TranscribeJob, WorkerMessage } from "./protocol";

/**
 * Whisper gets half the logical cores, at most 8: in the spike 8 threads were only 12 % faster
 * than 4 (38 s vs 43 s for 152 s of audio), and the user keeps working while it runs.
 */
export function transcriptionThreads(hardwareConcurrency: number): number {
  return Math.min(8, Math.max(1, Math.floor(hardwareConcurrency / 2)));
}

export interface WorkerJobOptions {
  /** Epoch ms after which the job is abandoned and the worker terminated. */
  deadline: number;
  onProgress: (progress: TranscriptionProgress) => void;
}

/**
 * Runs one transcription in a fresh module worker and terminates it afterwards, whatever
 * happens: ONNX Runtime keeps its WASM memory (about 1 GB with whisper-base) until the worker
 * goes away, so a worker kept between sessions would hold it all day.
 *
 * The deadline is enforced here, in the offscreen document, and not in the worker: a worker
 * busy in WASM cannot run its own timers, but it can always be terminated from outside.
 */
export function transcribeInWorker(job: Omit<TranscribeJob, "type">, options: WorkerJobOptions): Promise<TranscribeDone> {
  // Vite bundles the worker from this URL (with transformers.js inside) as a module worker.
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const result = new Promise<TranscribeDone>((resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error("Transcription took too long and was stopped.")),
      Math.max(0, options.deadline - Date.now()),
    );
    worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.type === "progress") options.onProgress(data.progress);
      else if (data.type === "done") resolve(data);
      else reject(new Error(data.message));
    };
    // A script that fails to load or an uncaught error; the message is often empty then.
    worker.onerror = (event) => reject(new Error(event.message || "The transcription worker failed to start."));
  });
  const message: TranscribeJob = { type: "transcribe", ...job };
  worker.postMessage(message);
  return result.finally(() => {
    clearTimeout(timer);
    worker.terminate();
  });
}
