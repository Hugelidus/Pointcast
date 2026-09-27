# pointcast

Turn a [pointcast](https://github.com/) recording — a microphone transcript plus the elements you
pointed at while narrating — into a Markdown spec a coding agent can read, or serve it straight to
one over MCP.

## Install

No install needed — run it with `npx`:

```sh
npx pointcast --help
```

## Commands

```
pointcast process [session-dir]   Transcribe (if needed), fuse and render session.md.
                                   Default session-dir: the latest session in
                                   --dir / POINTCAST_DIR / <Downloads>/pointcast.
pointcast transcribe <session-dir | file.wav>
                                   Write words.json from audio, on its own.
pointcast mcp                      Run a stdio MCP server exposing sessions read-only.
```

`process` writes `session.md` next to the recording and copies it to the clipboard, ready to
paste into a coding agent. Run `pointcast --help` for every flag (`--engine`, `--format`,
`--stdout`, …).

## MCP server

`pointcast mcp` runs a stdio [MCP](https://modelcontextprotocol.io) server with 3 read-only tools,
so an agent can look up a recording itself instead of you pasting `session.md` in:

- **list_sessions** — recent sessions (id, date, duration, event count), newest first.
- **get_session** — a session's Markdown spec, by id or `"latest"`. Renders it from
  `session.json`/`words.json` if `session.md` isn't on disk yet; never transcribes.
- **get_element** — the full captured detail (selector, source location, styles, framework
  component, …) of one event, by session id and event id (e.g. `"e3"`).

It looks for sessions the same way `pointcast process` does: `--dir` / `POINTCAST_DIR` /
`<Downloads>/pointcast`.

### Add it to Claude Code

```sh
claude mcp add pointcast -- npx -y pointcast mcp
```

Or, pointed at a specific sessions folder:

```sh
claude mcp add pointcast -- npx -y pointcast mcp --dir /path/to/pointcast-sessions
```

### Add it to Cursor

Add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "pointcast": {
      "command": "npx",
      "args": ["-y", "pointcast", "mcp"]
    }
  }
}
```

## Environment

`POINTCAST_DIR` (sessions folder), `POINTCAST_LANGUAGE`; for `--engine openai`:
`POINTCAST_API_BASE`, `POINTCAST_API_KEY` (`OPENAI_API_KEY` is used only for api.openai.com).

## License

MIT
