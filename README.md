# pointcast

**Narrate UI changes while you point. Your coding agent gets the exact elements.**

> 🚧 Early development, built in public. Nothing to install yet — see the [Phase 1 plan](docs/plan-phase-1.md).

## The problem

"Make *this* sortable and move *this* next to *that*" is how we think about UI changes, but a coding agent can't see what "this" is. A screen recording doesn't help much either: the agent needs the DOM element and the source file behind it.

## How it will work

1. Press **Record** in the browser extension and talk while you use your app on `localhost`.
2. **Alt+click** or select text on whatever you're talking about.
3. Press **Stop**. pointcast transcribes your voice locally and writes a compact Markdown spec where each gesture sits next to the words you said:

```markdown
This *[00:04 · th «Quantity» · e1]* should be sortable, and this
*[00:09 · button «Export» · Toolbar.tsx:12 · e2]* should only export the filtered rows.

## Appendix
**e1** · 00:04 · selection · anchored to «this»
- path: `main › section#orders › table › thead › th[3]`
- selector: `#orders-table thead th:nth-of-type(3)` (unique)
- html: `<th>Quantity</th>`
```

4. Hand the file to Claude Code, Cursor or any agent.

## Principles

- **Local-first** — audio and transcription stay on your machine by default.
- **Private by default** — never captures password or sensitive fields; only runs on local dev hosts.
- **Token-lean** — structured trimming instead of HTML dumps.
- **Framework-agnostic** — works with any stack; shows `file:line` when your dev build exposes source locations.

## Roadmap

- **Phase 1** — extension records audio + pointed elements; CLI transcribes and writes the Markdown.
- **Phase 2** — source locations (`file:line`) from existing dev plugins, plus our own injectors where none exist.
- **Phase 3** — everything inside the extension, and an MCP server so agents can fetch the latest recording.

Design decisions and their rationale: [docs/decisions.md](docs/decisions.md).

## Try it locally

Nothing is published yet, but the whole loop runs from this repository (Chrome and Node ≥ 22.12 with pnpm).

1. **Build and load the extension.** Run `pnpm install`, then `pnpm build`. In Chrome, open `chrome://extensions`, turn on *Developer mode*, choose *Load unpacked* and pick `packages/extension/.output/chrome-mv3`.
2. **Open an app on a local host.** `pnpm playground` serves test pages on http://localhost:5500. pointcast only runs on `localhost`, `127.0.0.1`, `[::1]`, `*.localhost` and `*.test`, on any port.
3. **Record.** Click the pointcast icon and press **Record**. The first time, a page asks for the microphone: allow it, then press Record again. The popup says whether the current tab is captured; while recording it should read *Capturing this tab*. Talk while you **Alt+click** things (the app does not react) or select text; only those two gestures are recorded, so a plain click reaches the app exactly as if pointcast were not there. The popup shows the last element it captured. Press **Stop**. **Alt+Shift+S** starts and stops recording without opening the popup (change it in `chrome://extensions/shortcuts`).
4. **Process.** The session is saved to `Downloads/pointcast/<session-id>/`. Then run:

   ```bash
   pnpm pointcast process            # latest session; or: pnpm pointcast process <session-dir>
   ```

   The first run downloads the Whisper model once (about 280 MB, `Xenova/whisper-base`). The spoken language is detected. If detection is unsure, the CLI asks for `--language es`; you can also set `POINTCAST_LANGUAGE`.
5. **Paste it into your coding agent.** `process` writes `session.md` next to the recording and also copies it to the clipboard (`--no-copy` turns that off).

If Chrome saves downloads somewhere other than your Downloads folder, pass `--dir <that folder>/pointcast` or set `POINTCAST_DIR`.

## Development

Requires Node ≥ 22.12 and pnpm.

```bash
pnpm install
pnpm test          # unit tests (fast, offline)
pnpm typecheck     # TypeScript across packages
pnpm playground    # test pages on http://localhost:5500

pnpm dev           # opens Chrome with the extension; reloads it when you edit the code (WXT)
pnpm build         # production build in packages/extension/.output/chrome-mv3
pnpm e2e           # builds, then runs the extension in headless Chromium (Playwright)
```

CLI, from the repository root (paths are relative to where you run it):

```bash
pnpm pointcast transcribe <session-dir | file.wav> [--language es]   # writes words.json
pnpm pointcast process [session-dir] [--language es] [--force]      # writes session.md
pnpm -s pointcast process <session-dir> --stdout > spec.md          # -s keeps pnpm's banner out of stdout
pnpm pointcast --help                                                # every option
```

`process` reuses `words.json` when it exists, so re-running it after a change to fusion or rendering takes milliseconds; `--force` transcribes again. `--engine openai` sends the audio to an OpenAI-compatible endpoint instead (`POINTCAST_API_BASE`, `POINTCAST_API_KEY`; `OPENAI_API_KEY` is only used for api.openai.com).

Slow tests that run the real model: `POINTCAST_SLOW=1 pnpm vitest run packages/cli/src/process/run.slow.test.ts packages/cli/src/transcribe/local.slow.test.ts`. Model benchmark: `cd packages/cli && ./node_modules/.bin/tsx ../../scripts/bench/transcribe.ts` (results in `scripts/bench/results.json`).

## License

[MIT](LICENSE)
