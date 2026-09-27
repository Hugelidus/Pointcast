import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { SESSIONS_FOLDER } from "@pointcast/core";
import { CliError } from "../errors";
import { downloadsDir } from "./downloads-dir";

export interface ResolveSessionDirOptions {
  /** The `[session-dir]` positional, if the user gave one. Takes priority over everything else. */
  explicit?: string;
  /** `--dir`. */
  dirFlag?: string;
  /** `POINTCAST_DIR`. */
  envDir?: string;
  /** Injected for tests; defaults to the user's Downloads folder (downloads-dir.ts). */
  downloadsDir?: string;
}

export interface ResolvedSessionDir {
  dir: string;
  /** How it was chosen, printed by the CLI so a surprising pick is easy to spot. */
  reason: string;
}

/**
 * "YYYY-MM-DD_HH-mm-ss", optionally "-N" when two sessions started in the same second
 * (the extension's session-id.ts). Local time of the recording's start.
 */
const SESSION_ID = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})(?:-(\d+))?$/;

interface Candidate {
  name: string;
  /** Epoch ms used for ordering. */
  time: number;
  /** Same-second order ("-2" = 2); 1 for a plain id. */
  sequence: number;
  byName: boolean;
}

function fromSessionId(name: string): Omit<Candidate, "name"> | undefined {
  const match = SESSION_ID.exec(name);
  if (match === null) return undefined;
  const [, year, month, day, hour, minute, second, sequence] = match.map(Number);
  const time = new Date(year!, month! - 1, day!, hour!, minute!, second!).getTime();
  return { time, sequence: Number.isNaN(sequence) ? 1 : sequence!, byName: true };
}

/** Options shared by `resolveSessionDir` and `mcp`'s `list_sessions`/`get_session` tools. */
export interface ResolveSessionsBaseOptions {
  dirFlag?: string;
  envDir?: string;
  /** Injected for tests; defaults to the user's Downloads folder (downloads-dir.ts). */
  downloadsDir?: string;
}

/** Advice printed (or thrown) whenever the sessions folder can't be found or is empty. */
const NO_SESSIONS_HINT =
  "Pass a session directory, or point --dir / POINTCAST_DIR at the pointcast folder inside the folder " +
  "where Chrome saves downloads (chrome://settings/downloads).";

/** `--dir` / `POINTCAST_DIR` / `<Downloads>/pointcast`, in that order — shared by every command
 * that looks at "the sessions folder" instead of one explicit directory. */
export function resolveSessionsBase(options: ResolveSessionsBaseOptions): string {
  return options.dirFlag ?? options.envDir ?? path.join(options.downloadsDir ?? downloadsDir(), SESSIONS_FOLDER);
}

/**
 * Every session folder directly under `base`, newest first (same ordering as
 * `resolveSessionDir`'s "latest" pick: by the recording time in the folder name, falling back to
 * mtime for a renamed folder). Throws the same friendly errors `resolveSessionDir` did when
 * `base` does not exist or has no session folders — `list_sessions` and `get_session` want that
 * error to look identical to the one `process` already gives.
 */
export async function listSessionDirs(base: string): Promise<string[]> {
  const entries = await readdir(base, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    throw new CliError(`No session directory given and ${base} does not exist (${error.code}). ${NO_SESSIONS_HINT}`);
  });

  const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  if (names.length === 0) throw new CliError(`No session folders found in ${base}. ${NO_SESSIONS_HINT}`);

  const candidates: Candidate[] = await Promise.all(
    names.map(
      async (name) =>
        ({ name, ...(fromSessionId(name) ?? { time: (await stat(path.join(base, name))).mtimeMs, sequence: 1, byName: false }) }) satisfies Candidate,
    ),
  );
  // Newest first; the name breaks the remaining ties so the result is deterministic.
  candidates.sort((a, b) => b.time - a.time || b.sequence - a.sequence || b.name.localeCompare(a.name));
  return candidates.map((c) => path.join(base, c.name));
}

/**
 * Resolves the session directory `pointcast process` should read: the explicit argument if
 * given, else the latest session in `--dir` / `POINTCAST_DIR` / `<Downloads>/pointcast`.
 *
 * "Latest" comes from the folder name, which is the recording's start time. A folder's mtime
 * is not reliable: processing an older session writes words.json and session.md into it, which
 * makes it the "newest" folder, and a later plain `pointcast process` would silently redo the
 * old session. mtime is only the fallback for folders with other names.
 */
export async function resolveSessionDir(options: ResolveSessionDirOptions): Promise<ResolvedSessionDir> {
  if (options.explicit) return { dir: path.resolve(options.explicit), reason: "given as argument" };

  const base = resolveSessionsBase(options);
  const dirs = await listSessionDirs(base);
  const latestName = path.basename(dirs[0]!);
  return {
    dir: dirs[0]!,
    reason: fromSessionId(latestName)
      ? `latest session in ${base} (by the recording time in its name)`
      : `most recently modified folder in ${base} (its name is not a session id)`,
  };
}
