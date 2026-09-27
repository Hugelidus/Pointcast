import { listenFor } from "../../messages";
import { Recorder } from "../../offscreen/recorder";
import { runProcessing } from "../../offscreen/run-processing";

const recorder = new Recorder((job) => {
  runProcessing(job).catch((error: unknown) => console.error("[pointcast] processing failed", error));
});
listenFor("offscreen", (message) => recorder.handle(message));
