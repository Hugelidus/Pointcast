# Ideas backlog

Ideas worth exploring after Phase 1. Not commitments: each needs a decision entry in [decisions.md](decisions.md) before it is built.

## Referring-expression detector instead of a fixed deictic list

*Proposed 2026-09-26.*

Fusion (D4) anchors gestures to a fixed list of deictic words ("esto", "aquí", "this"…). Real narration refers to elements in richer ways: "the blue button", "la barra de arriba", "that column over there". A small, fast local model could decide, per word or phrase, whether it refers to something visual, and give fusion better anchor candidates (with a confidence to use as a cost in the alignment).

Evidence from the first real recording (2026-09-26, playground):
- **The noun after a deictic names the intended element type.** "esta tabla" was said while clicking header cells (`th`); "esta barra" matched the `header`. Mapping nouns to roles (tabla→table, fila→tr, columna→column of th/td, botón→button, barra→header/nav/toolbar, texto→p, campo→input, enlace→a, menú→nav/menu, título→h1–h6) would let fusion describe the intended ancestor instead of the clicked cell.
- **Words often repeat the element's own text.** "Los settings…" was said while pointing at the «Settings» heading, and "ordenada por cantidad" while pointing at «Quantity». Lexical (and translated) matching between transcript words and captured element texts would give strong anchors even without a deictic, and would have placed the Quantity marker next to "cantidad" instead of "esté".

Open questions:
- Which model: a tiny text classifier over the transcript, or a model that also sees the captured elements' texts (so "el botón de save" matches the element «Save»)?
- Latency and size budget: it must not noticeably slow down `pointcast process` or bloat the install.
- How to evaluate: a labelled set of real narrations with the gestures that belong to each phrase.
