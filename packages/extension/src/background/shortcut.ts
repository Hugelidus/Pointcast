import type { CommandResult } from "../messages";
import { TOGGLE_RECORDING_COMMAND } from "../shortcut";

/**
 * Builds the chrome.commands.onCommand handler. `toggle` runs the same start/stop command as the
 * popup's button (commands.ts toggleRecording).
 *
 * A press that arrives while the previous one is still being handled is ignored, as the popup
 * disables its button while a command runs. Holding the keys or pressing twice must not send two
 * starts that both read "idle" before either writes "starting": the second would find the
 * recorder busy and close the offscreen document under the first. The flag belongs to this
 * service worker instance only, like `recovered` in background.ts: when Chrome stops the worker,
 * the command it was running is gone as well, and recoverInterruptedTransition repairs the
 * state the new instance finds (D6).
 */
export function createShortcutHandler(
  toggle: () => Promise<CommandResult>,
): (command: string) => Promise<CommandResult | undefined> {
  let running = false;
  return async (command) => {
    if (command !== TOGGLE_RECORDING_COMMAND || running) return undefined;
    running = true;
    try {
      // A refused command ("Cannot start while stopping.") changes nothing. Failures the user
      // must see (no microphone, recorder errors) are stored in the state and shown by the popup.
      return await toggle();
    } catch (error) {
      console.error("[pointcast] the keyboard shortcut failed", error);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    } finally {
      running = false;
    }
  };
}
