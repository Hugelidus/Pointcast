# Ideas backlog

Ideas worth exploring after Phase 1. Not commitments: each needs a decision entry in [decisions.md](decisions.md) before it is built.

## Referring-expression detector instead of a fixed deictic list

*Proposed 2026-09-26.*

Fusion (D4) anchors gestures to a fixed list of deictic words ("esto", "aquí", "this"…). Real narration refers to elements in richer ways: "the blue button", "la barra de arriba", "that column over there". A small, fast local model could decide, per word or phrase, whether it refers to something visual, and give fusion better anchor candidates (with a confidence to use as a cost in the alignment).

Open questions:
- Which model: a tiny text classifier over the transcript, or a model that also sees the captured elements' texts (so "el botón de save" matches the element «Save»)?
- Latency and size budget: it must not noticeably slow down `pointcast process` or bloat the install.
- How to evaluate: a labelled set of real narrations with the gestures that belong to each phrase.
