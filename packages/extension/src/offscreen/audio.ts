import { AUDIO_FILE } from "./session-file";
import { encodeWavPcm16, mixToMono } from "./wav";

export interface WavExport {
  wav: Blob;
  durationMs: number;
}

/**
 * Converts the MediaRecorder output (WebM/Opus at 48 kHz) into 16 kHz mono PCM16 WAV.
 *
 * An OfflineAudioContext does both jobs: decodeAudioData decodes the compressed stream and
 * resamples it to the context's own sample rate (Chrome uses a high-quality sinc resampler).
 * Unlike a regular AudioContext it never opens an output device, so nothing can be heard.
 */
export async function recordingToWav(recording: Blob): Promise<WavExport> {
  const { sampleRate } = AUDIO_FILE;
  let samples: Float32Array = new Float32Array(0);
  // An empty blob (stop pressed within the first moments) cannot be decoded; it is a valid,
  // zero-length session rather than an error.
  if (recording.size > 0) {
    const context = new OfflineAudioContext(1, 1, sampleRate);
    const decoded = await context.decodeAudioData(await recording.arrayBuffer());
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
    samples = mixToMono(channels);
  }
  return {
    wav: new Blob([encodeWavPcm16(samples, sampleRate)], { type: "audio/wav" }),
    durationMs: Math.round((samples.length * 1000) / sampleRate),
  };
}
