import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { CliError } from "../errors";
import type { ResolveSessionsBaseOptions } from "../process/discover";
import { getElement } from "./get-element";
import { getSession, listSessions, resolveSessionDirById } from "./sessions";

/** Text-only tool result, the shape every tool below returns. */
function text(value: unknown) {
  const body = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text" as const, text: body }] };
}

/** A CliError is a message meant to be shown as-is; anything else is unexpected and rethrown. */
function toolError(error: unknown) {
  if (error instanceof CliError) return { content: [{ type: "text" as const, text: error.message }], isError: true };
  throw error;
}

/**
 * `pointcast mcp`'s 3 read-only tools, all built on the same session discovery `pointcast
 * process` uses (`--dir` / `POINTCAST_DIR` / `<Downloads>/pointcast`, D2/session-format.md).
 * Read-only by design: an MCP client is a coding agent, and this tool exists so it can look up
 * what a pointcast recording captured — not to transcribe or re-run anything.
 */
export function createServer(base: ResolveSessionsBaseOptions): McpServer {
  const server = new McpServer({ name: "pointcast", version: "0.0.0" });

  server.registerTool(
    "list_sessions",
    {
      description: "List recent pointcast recordings (id, date, duration, event count), newest first.",
      inputSchema: { limit: z.number().int().positive().max(200).optional().describe("Max sessions to return (default 20).") },
    },
    async ({ limit }) => {
      try {
        return text(await listSessions(base, limit ?? 20));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_session",
    {
      description:
        "Get a session's Markdown spec (session.md), rendering it from session.json + words.json if it " +
        'is not on disk yet. Pass "latest" for the most recent session.',
      inputSchema: { id: z.string().describe('Session id (the folder name), or "latest".') },
    },
    async ({ id }) => {
      try {
        const dir = await resolveSessionDirById(base, id);
        const result = await getSession(dir);
        return text(
          `# ${result.session.id}\n\n${result.summaryLine} · ${result.chars} chars · ~${result.tokens} tokens\n\n---\n\n${result.markdown}`,
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_element",
    {
      description: "Get the full captured details (ElementInfo) of one event in a session by its event id.",
      inputSchema: {
        id: z.string().describe('Session id (the folder name), or "latest".'),
        eventId: z.string().describe('Event id within the session, e.g. "e3".'),
      },
    },
    async ({ id, eventId }) => {
      try {
        const dir = await resolveSessionDirById(base, id);
        return text(await getElement(dir, eventId));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  return server;
}

/** Connects the server to stdio and never resolves (the client disconnecting ends the process). */
export async function runMcpServer(base: ResolveSessionsBaseOptions): Promise<void> {
  const server = createServer(base);
  await server.connect(new StdioServerTransport());
}
