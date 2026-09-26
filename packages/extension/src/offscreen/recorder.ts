import type { CapturedEventDraft } from "@pointcast/core";
import {
  sendMessage,
  type CaptureEventResult,
  type OffscreenMessage,
  type RecorderStartResult,
  type RecorderStopResult,
} from "../messages";
import { formatElapsed } from "../popup/view";
import { recordingToWav } from "./audio";
import { EventLog } from "./event-log";
import { summarizeEvent } from "./event-summary";
import { MicrophoneDeniedError, MicrophoneRecording } from "./microphone-recording";
import { AUDIO_FILE, RAW_AUDIO_FILE_NAME, buildSessionFile } from "./session-file";

interface ActiveSession {
  recording: MicrophoneRecording;
  log: EventLog;
}

/**
 * The recorder that lives in the offscreen document. Unlike the service worker, this document
 * stays alive for the whole session, so keeping the session in memory here is safe (D6).
 */
export class Recorder {
  #active: ActiveSession | null = null;
  /**
   * The answer to the last stop. If the service worker is restarted while it waits for that
   * answer, the new instance asks again and gets the same files instead of "Not recording"
   * (the blob URLs stay valid while this document is open).
   */
  #lastStop: Promise<RecorderStopResult> | null = null;

  handle(message: OffscreenMessage): Promise<RecorderStartResult | RecorderStopResult | CaptureEventResult> {
    switch (message.type) {
      case "recorder-start":
        return this.#start();
      case "recorder-stop":
        return this.#stop(message.extensionVersion, message.sessionId);
      case "capture-event":
        return Promise.resolve(this.#capture(message.draft));
    }
  }

  async #start(): Promise<RecorderStartResult> {
    if (this.#active) return { ok: false, reason: "error", error: "Already recording" };
    try {
      const recording = await MicrophoneRecording.start();
      this.#active = { recording, log: new EventLog(recording.t0) };
      this.#lastStop = null;
      return { ok: true, t0: recording.t0 };
    } catch (error) {
      const reason = error instanceof MicrophoneDeniedError ? "microphone-denied" : "error";
      return { ok: false, reason, error: errorMessage(error) };
    }
  }

  #stop(extensionVersion: string, sessionId: string): Promise<RecorderStopResult> {
    const active = this.#active;
    if (!active) return this.#lastStop ?? Promise.resolve({ ok: false, error: "Not recording" });
    // Detach first so drafts that arrive while the audio is being converted are rejected
    // instead of landing in a session.json that is already being written.
    this.#active = null;
    this.#lastStop = this.#save(active, extensionVersion, sessionId);
    return this.#lastStop;
  }

  async #save(active: ActiveSession, extensionVersion: string, sessionId: string): Promise<RecorderStopResult> {
    const { recording, log } = active;
    const stoppedAt = Date.now();
    try {
      const compressed = await recording.stop();
      const warnings: string[] = [];
      const endedAt = recording.endedEarlyAt;
      if (endedAt !== undefined) {
        warnings.push(
          `The microphone stopped by itself ${formatElapsed(endedAt - recording.t0)} into the recording ` +
            "(disconnected or turned off?); there is no audio after that point.",
        );
      }

      // Capture faithfully: the events matter as much as the audio, so a recording the browser
      // cannot decode (e.g. a truncated WebM after a recorder error) must not throw them away.
      let audio: { url: string; fileName: string; durationMs: number };
      try {
        const { wav, durationMs } = await recordingToWav(compressed);
        audio = { url: URL.createObjectURL(wav), fileName: AUDIO_FILE.file, durationMs };
      } catch (error) {
        audio = {
          url: URL.createObjectURL(compressed),
          fileName: RAW_AUDIO_FILE_NAME,
          // No decoded audio to measure: fall back to the wall clock.
          durationMs: Math.max(0, (endedAt ?? stoppedAt) - recording.t0),
        };
        warnings.push(
          `The audio could not be converted to WAV (${errorMessage(error)}). The events were saved, and the raw ` +
            `recording is ${RAW_AUDIO_FILE_NAME}: convert it with "ffmpeg -i ${RAW_AUDIO_FILE_NAME} -ar 16000 -ac 1 ${AUDIO_FILE.file}".`,
        );
      }

      const session = buildSessionFile({
        id: sessionId,
        t0: recording.t0,
        durationMs: audio.durationMs,
        events: log.events,
        extensionVersion,
        userAgent: navigator.userAgent,
      });
      const json = new Blob([JSON.stringify(session, null, 2)], { type: "application/json" });
      return {
        ok: true,
        sessionId: session.id,
        audioUrl: audio.url,
        audioFileName: audio.fileName,
        sessionUrl: URL.createObjectURL(json),
        durationMs: audio.durationMs,
        eventCount: session.events.length,
        ...(warnings.length > 0 ? { warning: warnings.join(" ") } : {}),
      };
    } catch (error) {
      return { ok: false, error: `Could not save the recording: ${errorMessage(error)}` };
    }
  }

  #capture(draft: CapturedEventDraft): CaptureEventResult {
    if (!this.#active) return { accepted: false };
    const event = this.#active.log.add(draft);
    // Fire and forget: the count and the summary are only for the popup; losing one update is harmless.
    sendMessage({
      to: "background",
      type: "event-count",
      count: this.#active.log.events.length,
      lastEvent: summarizeEvent(event),
    }).catch(() => undefined);
    return { accepted: true, id: event.id };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
