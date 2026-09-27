import { defineContentScript } from "wxt/utils/define-content-script";
import { createCaptureController } from "../content/capture-controller";
import { flashElement } from "../content/flash";
import { createIndicator, followWithPill } from "../content/indicator";
import { followState, sendDraft } from "../content/recorder-link";
import { LOCAL_HOST_MATCHES } from "../hosts";
import { listenFor } from "../messages";
import { isRecording } from "../recorder-state";

/**
 * Runs from the manifest on every page load of a local dev host, and is also injected by the
 * service worker into tabs that were open before the extension was installed or reloaded
 * (background/content-scripts.ts). Both paths run this same file.
 *
 * Only one copy may capture in a page, or each Alt+click would be recorded twice. There is no
 * "already loaded" flag here on purpose: WXT creates the context below BEFORE main() runs, and
 * creating it already announced this copy with a DOM event that makes every older copy of the
 * script invalidate itself (its onInvalidated callbacks run). So the newest copy always wins,
 * whether the older one is an orphan from before an extension reload or a second copy of this
 * same instance; refusing to start here would leave the page with no live copy at all. The
 * service worker avoids injecting a second copy in the first place: it injects only where no
 * copy answers its ping. Both cases are covered by e2e/extension-reload.spec.ts.
 */
export default defineContentScript({
  // Local development hosts only (D8); see hosts.ts for how ports are matched.
  matches: [...LOCAL_HOST_MATCHES],
  runAt: "document_idle",
  main(ctx) {
    const pill = followWithPill(createIndicator(document));
    const capture = createCaptureController(document, {
      // Fire and forget: the recorder answers asynchronously, and waiting would delay the
      // app's reaction to the click. A rejected draft (recording just stopped) is dropped.
      send: (draft) => void sendDraft(draft),
      flash: (target) => flashElement(target),
    });
    // Invalidated when a newer copy starts (see above). The page is released first: those two
    // calls only touch the DOM, so they cannot fail in an orphaned copy.
    ctx.onInvalidated(() => {
      capture.stop();
      pill.stop();
    });

    // "Is a live copy here?" asked by the service worker before it injects one. An orphaned copy
    // cannot receive it, so a missing answer means the tab needs a new copy.
    const stopAnswering = listenFor("content", async () => ({ alive: true }));
    const unfollow = followState((state) => {
      // Capture runs only while recording; the pill also shows what happens after Stop.
      if (isRecording(state)) capture.start();
      else capture.stop();
      pill.update(state);
    });
    ctx.onInvalidated(() => {
      // Extension APIs may throw in a copy cut off by an extension reload; nothing to undo then.
      for (const stop of [stopAnswering, unfollow]) {
        try {
          stop();
        } catch {
          // The listener died with the old extension instance.
        }
      }
    });
  },
});
