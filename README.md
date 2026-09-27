# pointcast

**Narrate UI changes while you point. Your coding agent gets the exact elements.**

> 🚧 Early development, built in public. Nothing to install yet — see the [Phase 1 plan](docs/plan-phase-1.md).

## The problem

"Make *this* sortable and move *this* next to *that*" is how we think about UI changes, but a coding agent can't see what "this" is. A screen recording doesn't help much either: the agent needs the DOM element and the source file behind it.

## How it will work

1. Press **Record** in the browser extension and talk while you use your app on `localhost`.
2. **Alt+click** or select text on whatever you're talking about.
3. Press **Stop**. pointcast transcribes your voice locally, in the browser, and copies a compact Markdown spec: one request per sentence you said, with the elements you pointed at while saying it:

```markdown
## Request 1

> This [a] should be sortable by quantity.

- [a] th «Quantity» (selected) on `/index.html`
  - in: `main › section#orders › table#orders-table › thead › tr › th[3]`

## Request 2

> And this [a] should only export the filtered rows.

- [a] button «Export» on `/index.html`
  - find: `#export-btn` · component `Toolbar` (react) in `src/components/Toolbar.tsx:12`
  - in: `main › section#orders › button#export-btn`
```

   `pointcast process --format classic` renders the older layout instead: the whole transcript with inline markers and an appendix per element, for checking a recording against its timeline. Why requests is the default: [evaluation, 2026-09-27](docs/eval/results-2026-09-27.md).

4. Paste it into Claude Code, Cursor or any agent.

## Principles

- **Local-first** — audio and transcription stay on your machine by default.
- **Private by default** — never captures password or sensitive fields; runs on local dev hosts, and on other sites only when you enable them one by one (with personal data redacted).
- **Token-lean** — structured trimming instead of HTML dumps.
- **Framework-agnostic** — works with any stack; shows `file:line` when your dev build exposes source locations.

## Roadmap

- **Phase 1** — extension records audio + pointed elements, transcribes in the browser and copies the Markdown; the CLI re-processes sessions.
- **Phase 2** — source locations (`file:line`) from existing dev plugins, plus our own injectors where none exist.
- **Phase 3** — an MCP server so agents can fetch the latest recording.

Design decisions and their rationale: [docs/decisions.md](docs/decisions.md).

## Try it locally

Nothing is published yet, but the whole loop runs from this repository (Chrome, and Node ≥ 22.12 with pnpm to build it).

1. **Build and load the extension.** Run `pnpm install`, then `pnpm build`. In Chrome, open `chrome://extensions`, turn on *Developer mode*, choose *Load unpacked* and pick `packages/extension/.output/chrome-mv3`.
2. **Open an app on a local host.** `pnpm playground` serves test pages on http://localhost:5500. pointcast runs on `localhost`, `127.0.0.1`, `[::1]`, `*.localhost` and `*.test`, on any port. For any other site (a staging server, a preview deployment), open the popup there and press **Enable on `<host>`**: Chrome asks for access to that host only, and on such sites text that looks like personal data (emails, phone numbers…) is redacted. **Remove `<host>`** turns it off again.
3. **Record.** Click the pointcast icon and press **Record**. The first time, a page asks for the microphone: allow it, then press Record again. The popup says whether the current tab is captured; while recording it should read *Capturing this tab*. Talk while you **Alt+click** things (the app does not react) or select text; only those two gestures are recorded, so a plain click reaches the app exactly as if pointcast were not there. The popup shows the last element it captured. Pointed at the wrong thing? **Undo last gesture** in the popup, or **Alt+Shift+U**, removes it; the element flashes grey and the pill says what was undone. **Alt+Shift+S** starts and stops recording without opening the popup (change it in `chrome://extensions/shortcuts`).
4. **Stop.** Press **Stop** (or Alt+Shift+S). pointcast transcribes your voice on your machine, in the browser, and puts the Markdown in the clipboard. The pill in the page corner turns from *REC* into *Processing… ~0:05* with a progress bar, then says *✓ Copied — paste it into your agent*. The toolbar icon shows *…* and then *✓*, and a notification appears when it is done. The time is an estimate from the length of the recording and the speed measured on your machine in earlier runs. The first time, the Whisper model is downloaded once (291 MB, `Xenova/whisper-base`) and kept in the browser; the popup shows the download in MB. On a desktop CPU, 12 s of speech takes about 5 s, and a minute takes about 17 s.
5. **Paste it into your coding agent.** The popup has **Copy again** and **Show in folder**. The session is saved to `Downloads/pointcast/<session-id>/`: `session.md` (the Markdown), `words.json` (the transcript) and `session.json` (the events).

The popup's **Settings**: the spoken **Language** (*Auto-detect* by default; when detection is unsure, pointcast uses the language of your previous session, or its best guess, and says so), **Keep audio** (also saves `audio.wav`), and **Notify when done**. When something goes wrong, the popup says what happened, and the session is still saved with its audio so the CLI can finish it.

**The CLI is optional.** `pnpm pointcast process` re-renders the latest session (or `pnpm pointcast process <session-dir>`) after a change to fusion or rendering, reusing `words.json`. With the audio it can transcribe again (`--force`, `--language es`) or use an OpenAI-compatible endpoint (`--engine openai`), and Node is faster than the browser on slow machines. If Chrome saves downloads somewhere other than your Downloads folder, pass `--dir <that folder>/pointcast` or set `POINTCAST_DIR`.

## Development

Requires Node ≥ 22.12 and pnpm.

```bash
pnpm install
pnpm test          # unit tests (fast, offline)
pnpm typecheck     # TypeScript across packages
pnpm playground    # test pages on http://localhost:5500

pnpm dev           # opens Chrome with the extension; reloads it when you edit the code (WXT)
pnpm build         # production build in packages/extension/.output/chrome-mv3
pnpm e2e           # builds the e2e flavor (.output/chrome-mv3-e2e), then runs it in headless Chromium (Playwright)
```

CLI, from the repository root (paths are relative to where you run it):

```bash
pnpm pointcast transcribe <session-dir | file.wav> [--language es]   # writes words.json
pnpm pointcast process [session-dir] [--language es] [--force]      # writes session.md
pnpm pointcast process [session-dir] --format classic                # transcript + appendix layout
pnpm -s pointcast process <session-dir> --stdout > spec.md          # -s keeps pnpm's banner out of stdout
pnpm pointcast --help                                                # every option
```

`process` reuses `words.json` when it exists, so re-running it after a change to fusion or rendering takes milliseconds; `--force` transcribes again. `--engine openai` sends the audio to an OpenAI-compatible endpoint instead (`POINTCAST_API_BASE`, `POINTCAST_API_KEY`; `OPENAI_API_KEY` is only used for api.openai.com).

`pnpm e2e` never downloads the model, touches the real clipboard or shows notifications: the e2e build records the clipboard and notifications instead, and the harness serves `Xenova/whisper-base` from transformers.js' cache in `node_modules` (filled by the CLI's first transcription, or once with `node scripts/download-model.mjs`).

Slow tests that run the real model: `POINTCAST_SLOW=1 pnpm vitest run packages/cli/src/process/run.slow.test.ts packages/cli/src/transcribe/local.slow.test.ts`. Model benchmark: `cd packages/cli && ./node_modules/.bin/tsx ../../scripts/bench/transcribe.ts` (results in `scripts/bench/results.json`).

## License

[MIT](LICENSE)
