import { parseArgs } from "node:util";
import type { RenderFormat } from "@pointcast/core";
import { CliError } from "./errors";
import type { EngineName } from "./transcribe";

/** Options shared by both commands. */
export interface EngineChoice {
  engine: EngineName;
  model?: string;
  /** --language, else POINTCAST_LANGUAGE; undefined means "detect it" (local engine). */
  language?: string;
  threads?: number;
}

export type CliCommand =
  | { command: "usage"; exitCode: number }
  | ({ command: "transcribe"; target: string } & EngineChoice)
  | ({
      command: "process";
      target?: string;
      dir?: string;
      force: boolean;
      toStdout: boolean;
      noCopy?: boolean;
      format?: RenderFormat;
    } & EngineChoice)
  | { command: "mcp"; dir?: string };

/**
 * Turns argv (without the node and script paths) into a command. Pure, so the whole command
 * line surface is unit-tested without spawning the CLI. Every mistake becomes a CliError, which
 * main() prints as one line instead of a stack trace.
 */
export function parseCommandLine(argv: readonly string[], env: Record<string, string | undefined> = {}): CliCommand {
  let parsed;
  try {
    parsed = parseArgs({
      args: stripPnpmArgSeparator(argv),
      allowPositionals: true,
      options: {
        engine: { type: "string", default: "local" },
        model: { type: "string" },
        language: { type: "string" },
        threads: { type: "string" },
        dir: { type: "string" },
        force: { type: "boolean", default: false },
        stdout: { type: "boolean", default: false },
        "no-copy": { type: "boolean", default: false },
        format: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    // node:util reports unknown options and missing values with a TypeError. Its first sentence
    // says what is wrong ("Unknown option '--langauge'"); the rest is advice about "--" that
    // does not apply to this CLI.
    const [firstSentence = ""] = (error as Error).message.split(/(?<=\.) /);
    throw new CliError(`${firstSentence.replace(/\.?$/, ".")} Run "pointcast --help" for the options.`);
  }
  const { positionals, values } = parsed;
  if (values.help) return { command: "usage", exitCode: 0 };

  const engine = values.engine;
  if (engine !== "local" && engine !== "openai") {
    throw new CliError(`Unknown --engine "${engine}": expected "local" or "openai".`);
  }

  let threads: number | undefined;
  if (values.threads !== undefined) {
    // Number.parseInt would accept "4abc" as 4; a typo should be an error, not a guess.
    if (!/^\d+$/.test(values.threads) || Number(values.threads) <= 0) {
      throw new CliError(`--threads must be a positive integer, got "${values.threads}".`);
    }
    threads = Number(values.threads);
  }

  const language = values.language ?? (env.POINTCAST_LANGUAGE || undefined);
  const choice: EngineChoice = {
    engine,
    ...(values.model !== undefined ? { model: values.model } : {}),
    ...(language !== undefined ? { language } : {}),
    ...(threads !== undefined ? { threads } : {}),
  };

  if (values.format !== undefined && values.format !== "classic" && values.format !== "requests") {
    throw new CliError(`Unknown --format "${values.format}": expected "classic" or "requests".`);
  }

  const [command, target, ...extra] = positionals;
  if (extra.length > 0) throw new CliError(`Unexpected extra arguments: ${extra.join(" ")}`);
  switch (command) {
    case "transcribe":
      return target ? { command, target, ...choice } : { command: "usage", exitCode: 1 };
    case "process":
      return {
        command,
        ...(target !== undefined ? { target } : {}),
        ...(values.dir !== undefined ? { dir: values.dir } : {}),
        force: values.force,
        toStdout: values.stdout,
        // Only present when true/given, like model/language/threads/dir above: existing tests
        // assert the full parsed object with toEqual, so an always-present field would break them.
        ...(values["no-copy"] ? { noCopy: true } : {}),
        ...(values.format !== undefined ? { format: values.format } : {}),
        ...choice,
      };
    case "mcp":
      return { command, ...(values.dir !== undefined ? { dir: values.dir } : {}) };
    default:
      return { command: "usage", exitCode: 1 };
  }
}

/**
 * `pnpm --filter pointcast start -- <command> ...` has pnpm insert a literal "--" before the
 * forwarded args. node:util's parseArgs treats "--" as "everything after is positional", which
 * would silently turn --engine/--model/... into positionals, so one leading "--" is dropped.
 */
function stripPnpmArgSeparator(args: readonly string[]): string[] {
  return args[0] === "--" ? args.slice(1) : [...args];
}

export const USAGE = [
  "Usage: pointcast <command> [options]",
  "",
  "Commands:",
  "  transcribe <session-dir | file.wav>   Write words.json from audio.",
  "  process [session-dir]                 Transcribe (if needed), fuse and render session.md.",
  "                                         Default session-dir: the latest session in",
  "                                         --dir / POINTCAST_DIR / <Downloads>/pointcast.",
  "  mcp                                    Run a stdio MCP server exposing sessions read-only",
  "                                         (list_sessions, get_session, get_element).",
  "",
  "Options:",
  "  --engine <local|openai>  Transcription backend (default: local)",
  "  --model <id>             Model id (engine-specific; default per engine)",
  "  --language <code>        Spoken language, e.g. es, en (default: POINTCAST_LANGUAGE, else detected)",
  "  --threads <n>            ONNX thread count (local engine only)",
  "  --dir <path>             process/mcp: folder to find sessions in",
  "  --force                  process: re-transcribe even if words.json exists",
  "  --stdout                 process: write the Markdown to stdout instead of session.md",
  "  --no-copy                process: do not copy the Markdown to the clipboard",
  "                           (copying is skipped automatically with --stdout, or when no",
  "                           clipboard tool is found)",
  "  --format <classic|requests>  process: Markdown style passed to the renderer (default: requests)",
  "  -h, --help               Show this help",
  "",
  "Environment: POINTCAST_DIR, POINTCAST_LANGUAGE; for --engine openai: POINTCAST_API_BASE,",
  "POINTCAST_API_KEY (OPENAI_API_KEY is used only for api.openai.com).",
].join("\n");
