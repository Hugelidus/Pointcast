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

## Development

Requires Node ≥ 22.12 and pnpm.

```bash
pnpm install
pnpm test          # unit tests
pnpm typecheck     # TypeScript across packages
pnpm playground    # test pages on http://localhost:5500
```

## License

[MIT](LICENSE)
