import { browser } from "wxt/browser";
import { SESSIONS_FOLDER } from "@pointcast/core";
import { SESSION_FILE_NAME } from "../offscreen/session-file";

export interface SessionFileUrls {
  sessionId: string;
  audioUrl: string;
  /** audio.wav, or the raw recording's name when it could not be converted. */
  audioFileName: string;
  sessionUrl: string;
}

/** Downloads/pointcast/<session-id>/<file>: extensions can only write inside Downloads (D6). */
export function sessionFilePath(sessionId: string, fileName: string): string {
  return `${SESSIONS_FOLDER}/${sessionId}/${fileName}`;
}

/** Starts both downloads and returns their ids; completion is tracked through downloads.onChanged. */
export async function startSessionDownloads(files: SessionFileUrls): Promise<number[]> {
  const download = (url: string, fileName: string) =>
    browser.downloads.download({
      url,
      filename: sessionFilePath(files.sessionId, fileName),
      // Never ask where to save, even if the user enabled "Ask where to save each file":
      // the CLI finds sessions by their fixed location.
      saveAs: false,
      // Never overwrite a user's file. Session ids are chosen to be free (sessionIdsInHistory),
      // so this only matters if the history was cleared while the folder still exists.
      conflictAction: "uniquify",
    });
  return Promise.all([download(files.audioUrl, files.audioFileName), download(files.sessionUrl, SESSION_FILE_NAME)]);
}

/**
 * Session folders starting with `base` that downloads already wrote to ("base", "base-2", …),
 * read from Chrome's downloads history. Chrome reports absolute paths with the OS separator.
 */
export async function sessionIdsInHistory(base: string): Promise<Set<string>> {
  const idPattern = `${base}(?:-[0-9]+)?`;
  const items = await browser.downloads.search({ filenameRegex: `[\\\\/]${SESSIONS_FOLDER}[\\\\/]${idPattern}[\\\\/]` });
  const extract = new RegExp(`[\\\\/]${SESSIONS_FOLDER}[\\\\/](${idPattern})[\\\\/]`);
  const ids = new Set<string>();
  for (const item of items) {
    const match = extract.exec(item.filename);
    if (match?.[1] !== undefined) ids.add(match[1]);
  }
  return ids;
}

export type DownloadsOutcome = "in-progress" | "complete" | "failed";

/** Asks Chrome for the current state of each download instead of tracking it in memory. */
export async function downloadsOutcome(ids: readonly number[]): Promise<DownloadsOutcome> {
  const items = await Promise.all(ids.map(async (id) => (await browser.downloads.search({ id }))[0]));
  if (items.some((item) => item?.state === "in_progress")) return "in-progress";
  // A missing item was erased from the history by the user after it finished: not a failure.
  return items.some((item) => item?.state === "interrupted") ? "failed" : "complete";
}
