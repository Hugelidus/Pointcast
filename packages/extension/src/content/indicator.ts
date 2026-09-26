import { UI_ATTRIBUTE } from "@pointcast/core";

export interface Indicator {
  show(): void;
  hide(): void;
}

const STYLE = `
  :host { all: initial; }
  .rec {
    position: fixed; right: 12px; bottom: 12px; z-index: 2147483647;
    pointer-events: none;
    display: flex; align-items: center; gap: 6px;
    padding: 4px 10px; border-radius: 999px;
    background: rgba(32, 33, 36, 0.85); color: #fff;
    font: 600 12px/1.4 system-ui, sans-serif; letter-spacing: 0.06em;
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #ea4335; }
`;

/**
 * Small "● REC" badge in the page corner while recording.
 * - pointer-events: none, so it never blocks or receives a click meant for the app.
 * - The host carries UI_ATTRIBUTE, so capture code ignores it (pointcast never records itself).
 * - Content lives in a shadow root so the app's CSS (e.g. `div { display: none }`) cannot
 *   restyle it, and its CSS cannot leak into the app.
 */
export function createIndicator(doc: Document): Indicator {
  let host: HTMLElement | null = null;

  return {
    show() {
      if (host?.isConnected) return;
      host = doc.createElement("div");
      host.setAttribute(UI_ATTRIBUTE, "indicator");
      const root = host.attachShadow({ mode: "open" });
      const style = doc.createElement("style");
      style.textContent = STYLE;
      const badge = doc.createElement("div");
      badge.className = "rec";
      badge.setAttribute("role", "status");
      badge.setAttribute("aria-label", "pointcast is recording");
      const dot = doc.createElement("span");
      dot.className = "dot";
      badge.append(dot, "REC");
      root.append(style, badge);
      // documentElement rather than body: SPA frameworks sometimes replace <body> wholesale.
      doc.documentElement.append(host);
    },
    hide() {
      host?.remove();
      host = null;
    },
  };
}
