import { browser } from "wxt/browser";
import { IS_E2E } from "../../build-env";
import { copyFromPopup } from "../../clipboard";
import { isLocalDevUrl } from "../../hosts";
import { sendMessage, type TabCapture } from "../../messages";
import {
  formatElapsed,
  lastEventText,
  popupView,
  processingPanel,
  resultView,
  shortcutHint,
  tabCaptureView,
} from "../../popup/view";
import { languageName, WHISPER_LANGUAGES, type Settings } from "../../processing/settings";
import { IDLE_STATE, toggleCommand, type RecorderState } from "../../recorder-state";
import { TOGGLE_RECORDING_COMMAND } from "../../shortcut";
import {
  readEventCount,
  readLastEvent,
  readLastMarkdown,
  readSettings,
  readState,
  watchStore,
  writeSettings,
} from "../../state-store";

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`popup: missing #${id}`);
  return element as T;
}

const statusEl = byId("status");
const elapsedEl = byId("elapsed");
const eventsEl = byId("events");
const toggleEl = byId<HTMLButtonElement>("toggle");
const messageEl = byId("message");
const tabStatusEl = byId("tab-status");
const lastEventEl = byId("last-event");
const shortcutEl = byId("shortcut");
const progressEl = byId("progress");
const progressTextEl = byId("progress-text");
const progressFillEl = byId("progress-fill");
const progressDetailEl = byId("progress-detail");
const resultEl = byId("result");
const resultTimingEl = byId("result-timing");
const copyAgainEl = byId<HTMLButtonElement>("copy-again");
const showFolderEl = byId<HTMLButtonElement>("show-folder");
const languageEl = byId<HTMLSelectElement>("language");
const keepAudioEl = byId<HTMLInputElement>("keep-audio");
const notifyEl = byId<HTMLInputElement>("notify");

// The popup only mirrors storage; the service worker owns every transition. These copies
// are fine here: the popup is rebuilt from storage each time it opens.
let state: RecorderState = IDLE_STATE;
/** The recorder's summary of the last captured event. */
let lastEvent: string | undefined;
let commandPending = false;
/** Undefined until the service worker has checked the tab. */
let tabCapture: TabCapture | undefined;
/** Numbers the tab checks, so an older answer arriving late cannot replace a newer one. */
let lastCheck = 0;
/** The last session's Markdown, for "Copy again"; read again whenever the status changes. */
let lastMarkdown: string | undefined;

function showMessage(text: string | null, isError = false): void {
  messageEl.hidden = text === null;
  messageEl.textContent = text ?? "";
  messageEl.classList.toggle("error", isError);
}

/** The parts that follow the clock: the recording time and the processing estimate. */
function renderClock(): void {
  const now = Date.now();
  // Elapsed time counts from t0 (recorder start), the same origin as the audio and events.
  // After Stop it shows the length of the recording until the next one starts.
  const recordingEnd = state.status === "recording" ? now : state.processing?.startedAt;
  elapsedEl.textContent = formatElapsed(state.t0 !== undefined && recordingEnd !== undefined ? recordingEnd - state.t0 : 0);

  const panel = processingPanel(state, now);
  progressEl.hidden = panel === null;
  if (panel) {
    progressTextEl.textContent = panel.text;
    progressFillEl.style.width = `${Math.round(panel.fraction * 100)}%`;
    progressDetailEl.textContent = panel.detail;
  }
}

function renderResult(): void {
  const view = resultView(state, lastMarkdown !== undefined);
  resultEl.hidden = view === null || (!view.copyAgain && view.showInFolder === undefined && view.timing === null);
  if (!view) return;
  copyAgainEl.hidden = !view.copyAgain;
  showFolderEl.hidden = view.showInFolder === undefined;
  resultTimingEl.hidden = view.timing === null;
  resultTimingEl.textContent = view.timing ?? "";
}

function render(): void {
  const view = popupView(state);
  statusEl.textContent = view.statusText;
  statusEl.dataset["status"] = state.status;
  toggleEl.textContent = view.buttonText;
  toggleEl.className = view.buttonText === "Stop" ? "stop" : "record";
  toggleEl.disabled = !view.buttonEnabled || commandPending;
  showMessage(view.message?.text ?? null, view.message?.isError);
  const tab = tabCaptureView(tabCapture, state);
  tabStatusEl.textContent = tab.text;
  tabStatusEl.dataset["tone"] = tab.tone;
  const last = lastEventText(state, lastEvent);
  lastEventEl.hidden = last === null;
  lastEventEl.textContent = last ?? "";
  renderClock();
  renderResult();
}

/**
 * Shows the Record/Stop shortcut as Chrome has it now: the user may have changed or removed it
 * in chrome://extensions/shortcuts, so the manifest's suggestion could be wrong.
 */
async function renderShortcut(): Promise<void> {
  let text: string | null = null;
  try {
    const command = (await browser.commands.getAll()).find((c) => c.name === TOGGLE_RECORDING_COMMAND);
    // Chrome reports an unbound command with a blank shortcut.
    text = shortcutHint(command === undefined ? undefined : (command.shortcut ?? ""));
  } catch (error) {
    console.error("[pointcast] could not read the keyboard shortcuts", error);
  }
  shortcutEl.hidden = text === null;
  shortcutEl.textContent = text ?? "";
}

/**
 * The tab the popup reports on: the active tab of the window it was opened from. The e2e suite
 * opens popup.html in a tab of its own, where the active tab is the popup itself, so it names
 * the tab to check with ?tab=<id>. `url` is only known for local dev hosts (host permissions).
 */
async function targetTab(): Promise<{ id: number; url: string | undefined } | undefined> {
  const named = new URLSearchParams(location.search).get("tab");
  const tab =
    named !== null && /^\d+$/.test(named)
      ? await browser.tabs.get(Number(named))
      : (await browser.tabs.query({ active: true, currentWindow: true }))[0];
  return tab?.id === undefined ? undefined : { id: tab.id, url: tab.url };
}

/**
 * Shows whether the tab is captured. For a local tab, the service worker attaches pointcast
 * first (it injects the content script if the tab has none); any other tab is answered here,
 * without waking the service worker. Checked again whenever the recorder status changes,
 * e.g. after a start that attached every local tab.
 */
async function checkTab(): Promise<void> {
  const check = ++lastCheck;
  let result: TabCapture;
  try {
    const tab = await targetTab();
    result =
      tab === undefined || !isLocalDevUrl(tab.url)
        ? { status: "not-local" }
        : ((await sendMessage({ to: "background", type: "attach-tab", tabId: tab.id })) ?? {
            status: "unavailable",
            error: "the extension did not answer",
          });
  } catch (error) {
    result = { status: "unavailable", error: error instanceof Error ? error.message : String(error) };
  }
  if (check !== lastCheck) return;
  tabCapture = result;
  render();
}

toggleEl.addEventListener("click", async () => {
  commandPending = true;
  render();
  const type = toggleCommand(state);
  try {
    const result = await sendMessage({ to: "background", type });
    commandPending = false;
    render();
    if (result && !result.ok) showMessage(result.error, true);
  } catch (error) {
    commandPending = false;
    render();
    showMessage(error instanceof Error ? error.message : String(error), true);
  }
});

copyAgainEl.addEventListener("click", async () => {
  if (lastMarkdown === undefined) return;
  try {
    await copyFromPopup(lastMarkdown);
    copyAgainEl.textContent = "Copied ✓";
    setTimeout(() => (copyAgainEl.textContent = "Copy again"), 2000);
  } catch (error) {
    showMessage(`Could not copy: ${error instanceof Error ? error.message : String(error)}`, true);
  }
});

showFolderEl.addEventListener("click", async () => {
  const id = state.lastResult?.downloadId;
  if (id === undefined) return;
  // The e2e build must not open a file manager window on the machine running the tests.
  if (IS_E2E) await sendMessage({ to: "background", type: "e2e-record", record: { kind: "show-in-folder", downloadId: id } });
  else browser.downloads.show(id);
});

/** Settings are saved as soon as they change; the service worker reads them at the next Stop. */
function renderSettings(settings: Settings): void {
  const auto = new Option("Auto-detect", "auto");
  const languages = [...WHISPER_LANGUAGES]
    .map((code) => ({ code, name: languageName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  languageEl.replaceChildren(auto, ...languages.map(({ code, name }) => new Option(name, code)));
  languageEl.value = settings.language;
  keepAudioEl.checked = settings.keepAudio;
  notifyEl.checked = settings.notify;
}

function saveSettings(): void {
  void writeSettings({ language: languageEl.value, keepAudio: keepAudioEl.checked, notify: notifyEl.checked });
}
for (const element of [languageEl, keepAudioEl, notifyEl]) element.addEventListener("change", saveSettings);

watchStore((changes) => {
  if (changes.state) {
    const statusChanged = changes.state.status !== state.status;
    state = changes.state;
    if (statusChanged) {
      void checkTab();
      void readLastMarkdown().then((markdown) => {
        lastMarkdown = markdown;
        render();
      });
    }
  }
  if (changes.eventCount !== undefined) eventsEl.textContent = String(changes.eventCount);
  if (changes.lastEvent !== undefined) lastEvent = changes.lastEvent ?? undefined;
  render();
});

const [initialState, initialCount, initialLastEvent, initialMarkdown, settings] = await Promise.all([
  readState(),
  readEventCount(),
  readLastEvent(),
  readLastMarkdown(),
  readSettings(),
]);
state = initialState;
lastEvent = initialLastEvent;
lastMarkdown = initialMarkdown;
eventsEl.textContent = String(initialCount);
renderSettings(settings);
render();
void checkTab();
void renderShortcut();
setInterval(renderClock, 250);
