import type { CapturedEvent } from "@pointcast/core";
import { CliError } from "../errors";
import { readSessionFile } from "../process/session-file";

/**
 * Full details of one captured event (its ElementInfo, plus the event's own fields) — the MCP
 * tool for when the Markdown appendix's trimmed HTML/text isn't enough and an agent wants
 * everything recorded about the element (selector, source, styles, component).
 */
export async function getElement(sessionDir: string, eventId: string): Promise<CapturedEvent> {
  const session = await readSessionFile(sessionDir);
  const event = session.events.find((e) => e.id === eventId);
  if (event === undefined) {
    const ids = session.events.map((e) => e.id).join(", ") || "(none)";
    throw new CliError(`No event "${eventId}" in ${sessionDir}. Event ids in this session: ${ids}`);
  }
  return event;
}
