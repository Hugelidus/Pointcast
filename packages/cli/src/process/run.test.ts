import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runProcess } from "./run";

/**
 * `fixtures/sessions/e2e-es`'s `words.json` was produced by a real run of the local engine
 * (`Xenova/whisper-base`) against its committed `audio.wav` (see this package's README-less
 * history in the task report; regenerate with
 * `pnpm --filter pointcast start -- transcribe fixtures/sessions/e2e-es --language es`).
 * Because it is already there, `runProcess` below never has to construct a transcription
 * engine — `--force` is what's needed to exercise that path, and that is the slow test
 * (run.slow.test.ts), which really loads a model and is skipped unless POINTCAST_SLOW=1.
 */
const FIXTURE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/sessions/e2e-es");

describe("runProcess against fixtures/sessions/e2e-es (no model loaded)", () => {
  let sessionDir: string;

  beforeEach(() => {
    // Copy into a scratch directory: runProcess writes words.json (when it transcribes) and
    // session.md next to the session, and the committed fixture must never be mutated by a test.
    sessionDir = mkdtempSync(join(tmpdir(), "pointcast-cli-process-"));
    cpSync(FIXTURE_DIR, sessionDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(sessionDir, { recursive: true, force: true });
  });

  it("skips transcription when words.json is already present", async () => {
    const result = await runProcess({ sessionDir, engine: "local", force: false, toStdout: false });

    expect(result.transcribed).toBe(false);
    expect(result.words.engine).toBe("local:Xenova/whisper-base");
  });

  it("anchors both 'esto' markers to the right events", async () => {
    const result = await runProcess({ sessionDir, engine: "local", force: false, toStdout: false });

    // First "Esto" (word 0) carries e1 (the "Quantity" header selection).
    expect(result.markdown).toMatch(/Esto \*\[00:01 · th «Quantity» · e1\]\*/);
    // Second "esto" (word 10) is where the whole rapid-fire burst that follows it in the
    // recording (e2..e10 — Export, two Deletes, Customers twice, View orders, SPA demo,
    // Reports, Status) lands: e3 (the Delete click landing squarely inside the word's own
    // span) is the deictic match, and every other burst member shares its anchor there —
    // it is one merged marker, not ten scattered ones (D4's burst rule).
    const secondEstoMarker = result.markdown.match(/además esto \*(\[[^\n]*\])\*/);
    expect(secondEstoMarker).not.toBeNull();
    const marker = secondEstoMarker![1];
    for (const id of ["e2", "e3", "e4", "e5", "e6", "e7", "e8", "e9", "e10"]) {
      expect(marker).toContain(id);
    }
  });

  it("lists Export with its source in the appendix", async () => {
    const result = await runProcess({ sessionDir, engine: "local", force: false, toStdout: false });

    expect(result.markdown).toMatch(/### e2 · button «Export»/);
    expect(result.markdown).toContain("source: `src/components/Toolbar.tsx:8` (ancestor +1)");
  });

  it("reports the fusion breakdown and the output size", async () => {
    const result = await runProcess({ sessionDir, engine: "local", force: false, toStdout: false });

    expect(result.summary).toEqual({ total: 10, deictic: 10, time: 0, standalone: 0 });
    expect(result.summaryLine).toBe("10 events (10 deictic, 0 time, 0 standalone)");
    expect(result.chars).toBe(result.markdown.length);
    expect(result.chars).toBeGreaterThan(0);
    expect(result.tokens).toBe(Math.ceil(result.chars / 4));
  });

  it("writes session.md next to the session by default", async () => {
    const result = await runProcess({ sessionDir, engine: "local", force: false, toStdout: false });

    expect(result.sessionMdPath).toBe(join(sessionDir, "session.md"));
    expect(existsSync(result.sessionMdPath!)).toBe(true);
    expect(readFileSync(result.sessionMdPath!, "utf8")).toBe(result.markdown);
  });

  it("does not write session.md when toStdout is set", async () => {
    const result = await runProcess({ sessionDir, engine: "local", force: false, toStdout: true });

    expect(result.sessionMdPath).toBeUndefined();
    expect(existsSync(join(sessionDir, "session.md"))).toBe(false);
  });
});
