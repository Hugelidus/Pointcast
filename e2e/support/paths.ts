import { fileURLToPath } from "node:url";
import path from "node:path";

export const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** Output of `wxt build` (run by `pnpm e2e` before the tests). */
export const EXTENSION_DIR = path.join(REPO_ROOT, "packages", "extension", ".output", "chrome-mv3");

/** Spoken Spanish fixture from scripts/tts; a generated tone is used when it is missing. */
export const FIXTURE_WAV = path.join(REPO_ROOT, "fixtures", "audio", "es-short.wav");

/** Two ports prove that the host match patterns do not pin a port (D8). */
export const PORT_A = 5511;
export const PORT_B = 5512;
