import { listenFor } from "../../messages";
import { Recorder } from "../../offscreen/recorder";

const recorder = new Recorder();
listenFor("offscreen", (message) => recorder.handle(message));
