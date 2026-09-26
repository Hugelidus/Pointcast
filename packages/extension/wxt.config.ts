import { defineConfig } from "wxt";
import { LOCAL_HOST_MATCHES } from "./src/hosts";
import { SUGGESTED_TOGGLE_SHORTCUT, TOGGLE_RECORDING_COMMAND } from "./src/shortcut";

export default defineConfig({
  srcDir: "src",
  // Explicit imports instead of WXT's auto-imports: every file shows where its
  // helpers come from, which keeps the code readable without knowing WXT's magic.
  imports: false,
  manifest: {
    name: "pointcast",
    description: "Record your voice and the DOM elements you point at on your local app.",
    // storage: state machine in chrome.storage.session (D6).
    // offscreen: the only long-lived context that can hold a MediaRecorder (D6).
    // downloads: the only way an extension can write files to disk (D6).
    // scripting: inject the content script into local tabs that were open before the extension
    // was installed or reloaded; Chrome only injects manifest scripts into later page loads (D6).
    permissions: ["storage", "offscreen", "downloads", "scripting"],
    host_permissions: [...LOCAL_HOST_MATCHES],
    action: { default_title: "pointcast" },
    // Record/Stop without opening the popup; the service worker handles it (background/shortcut.ts).
    commands: {
      [TOGGLE_RECORDING_COMMAND]: {
        suggested_key: { default: SUGGESTED_TOGGLE_SHORTCUT },
        description: "Start or stop recording",
      },
    },
  },
});
