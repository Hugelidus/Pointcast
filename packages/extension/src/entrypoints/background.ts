import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import {
  finishSessionIfSaved,
  recordEventCount,
  recoverInterruptedTransition,
  startRecording,
  stopRecording,
  toggleRecording,
} from "../background/commands";
import { attachToOpenTabs, attachToTab } from "../background/content-scripts";
import { createShortcutHandler } from "../background/shortcut";
import { listenFor } from "../messages";
import { readState } from "../state-store";

export default defineBackground(() => {
  // Every listener is registered synchronously at startup: when Chrome wakes a stopped
  // service worker for an event, only listeners added in the first turn receive it (D6).

  // Content scripts cannot read chrome.storage.session by default. They need the recorder
  // status (not secret) to show the REC indicator and follow changes without polling.
  void browser.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

  // A state left busy by a previous, stopped instance is repaired before anything else reads
  // it. This promise belongs to this instance only; it is not session state (D6).
  const recovered = recoverInterruptedTransition().catch((error: unknown) => {
    console.error("[pointcast] could not recover the recorder state", error);
  });

  listenFor("background", async (message) => {
    await recovered;
    switch (message.type) {
      case "start":
        return startRecording();
      case "stop":
        return stopRecording();
      case "get-state":
        return readState();
      case "event-count":
        await recordEventCount(message.count, message.lastEvent);
        return null;
      case "attach-tab":
        return attachToTab(message.tabId);
    }
  });

  // The Record/Stop keyboard shortcut (chrome://extensions/shortcuts). Chrome wakes a stopped
  // worker for it, so it must be registered here, in the first turn, like the listeners above.
  const onShortcut = createShortcutHandler(async () => {
    await recovered;
    return toggleRecording();
  });
  browser.commands.onCommand.addListener((command) => {
    void onShortcut(command);
  });

  // Install, update and reload (including every `wxt dev` rebuild): pages that were already open
  // have no live content script, because Chrome injects manifest scripts only into later page
  // loads. Attach them now, so they are captured without a reload (D6, note 2026-09-26).
  browser.runtime.onInstalled.addListener(() => {
    void attachToOpenTabs();
  });

  browser.downloads.onChanged.addListener((delta) => {
    if (delta.state) void recovered.then(finishSessionIfSaved);
  });
});
