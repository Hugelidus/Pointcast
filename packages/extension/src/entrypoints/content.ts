import { defineContentScript } from "wxt/utils/define-content-script";
import { createCaptureController } from "../content/capture-controller";
import { flashElement } from "../content/flash";
import { createIndicator } from "../content/indicator";
import { followRecording, sendDraft } from "../content/recorder-link";
import { LOCAL_HOST_MATCHES } from "../hosts";

export default defineContentScript({
  // Local development hosts only (D8); see hosts.ts for how ports are matched.
  matches: [...LOCAL_HOST_MATCHES],
  runAt: "document_idle",
  main(ctx) {
    const indicator = createIndicator(document);
    const capture = createCaptureController(document, {
      // Fire and forget: the recorder answers asynchronously, and waiting would delay the
      // app's reaction to the click. A rejected draft (recording just stopped) is dropped.
      send: (draft) => void sendDraft(draft),
      flash: (target) => flashElement(target),
    });
    const unfollow = followRecording((recording) => {
      if (recording) {
        indicator.show();
        capture.start();
      } else {
        capture.stop();
        indicator.hide();
      }
    });
    // When the extension is reloaded or updated, this old copy of the script loses its
    // connection to the extension; remove its UI and listeners so the new copy starts clean
    // (otherwise two copies would both cancel Alt+clicks and one of them could not send).
    ctx.onInvalidated(() => {
      unfollow();
      capture.stop();
      indicator.hide();
    });
  },
});
