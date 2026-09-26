# Session package format (v1)

A recording produces one folder, `Downloads/pointcast/<session-id>/`:

| File | Written by | Contents |
|---|---|---|
| `audio.wav` | extension | Microphone audio, 16 kHz, mono, 16-bit PCM. Sample 0 is `t0`. |
| `session.json` | extension | Metadata and captured events (`SessionFile`). |
| `words.json` | CLI | Transcription with word timestamps (`WordsFile`). Cached: delete it to re-transcribe. |
| `session.md` | CLI | The Markdown spec for the coding agent. |

The session id (the folder name) is the local time of `t0`, `YYYY-MM-DD_HH-mm-ss`. When a folder with that name was already used (two sessions started within the same second), the id gets a suffix: `-2`, `-3`, and so on. Ids sort chronologically as plain text, and `pointcast process` uses that order to find the latest session.

`audio.file` is always a plain file name inside the session folder: the CLI rejects paths.

If the browser cannot convert the recording, the events are saved anyway. The raw recording is saved as `audio.webm` instead of `audio.wav`; `session.json` still names `audio.wav`, and the CLI prints the command that creates it: `ffmpeg -i audio.webm -ar 16000 -ac 1 audio.wav`.

The TypeScript types in [`packages/core/src/schema.ts`](../packages/core/src/schema.ts) are the source of truth; this page explains them.

## Time

- `t0` is `Date.now()` taken in the recorder's `start` event — not when the button was pressed.
- Every other time (`tStart`, `tEnd`, word `start`/`end`) is **integer milliseconds relative to `t0`**.
- The content script only knows wall-clock time, so it sends `atStart`/`atEnd` as epoch ms (`CapturedEventDraft`); the recorder subtracts `t0` and assigns ids `e1, e2, …` in arrival order.

## Events

| Field | Meaning |
|---|---|
| `gesture` | `point` (Alt+click, cancelled) or `select` (text selection). `click` (plain click, executed) is a legacy value: sessions recorded before 2026-09-26 may contain it and still load, but new recordings never produce it ([D7](decisions.md#d7-pointing-gesture)). |
| `tStart`, `tEnd` | `point` (and legacy `click`): both equal the click time. Selections: mousedown and mouseup. |
| `url` | `location.href` when the gesture happened. SPA route changes show up here. |
| `element` | `point` (and legacy `click`): the target. Selections: the common container of the range. |
| `selection` | Selections only: the text, plus `start`/`end` elements when the container is too large to describe. |

## ElementInfo

Two audiences, see [D3](decisions.md#d3-identifying-elements-grep-keys-first-unique-selector-second):

- For the agent (grep keys): `text`, `label`, `hint`, `path`, `source`.
- For machines: `selector`, `selectorUnique`.
- `html` is sanitized and structurally trimmed at capture time; the renderer trims further.

**Privacy invariant:** nothing in a session may contain a form field value or the text of a sensitive element (D8). Sensitive elements keep `tag`, `selector`, `path` and `label`, with `text: ""`, redacted `html` and `sensitive: true`.

## Example

```json
{
  "schemaVersion": 1,
  "id": "2026-09-26_18-30-05",
  "startedAt": "2026-09-26T16:30:05.123Z",
  "t0": 1790440205123,
  "durationMs": 14250,
  "audio": { "file": "audio.wav", "format": "wav", "sampleRate": 16000, "channels": 1 },
  "recorder": { "extensionVersion": "0.1.0", "userAgent": "Mozilla/5.0 …" },
  "events": [
    {
      "id": "e1",
      "gesture": "select",
      "tStart": 3820,
      "tEnd": 4410,
      "url": "http://localhost:5500/",
      "element": {
        "tag": "th",
        "text": "Quantity",
        "selector": "#orders-table > thead > tr > th:nth-of-type(3)",
        "selectorUnique": true,
        "path": "main › section#orders › table#orders-table › thead › tr › th[3]",
        "html": "<th>Quantity</th>"
      },
      "selection": { "text": "Quantity" }
    }
  ]
}
```
