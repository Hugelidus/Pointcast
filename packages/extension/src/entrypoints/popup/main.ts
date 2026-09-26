import { sendMessage } from "../../messages";
import { formatElapsed, popupView } from "../../popup/view";
import { IDLE_STATE, type RecorderState } from "../../recorder-state";
import { readEventCount, readState, watchStore } from "../../state-store";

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

// The popup only mirrors storage; the service worker owns every transition. These copies
// are fine here: the popup is rebuilt from storage each time it opens.
let state: RecorderState = IDLE_STATE;
let commandPending = false;

function showMessage(text: string | null, isError = false): void {
  messageEl.hidden = text === null;
  messageEl.textContent = text ?? "";
  messageEl.classList.toggle("error", isError);
}

function renderElapsed(): void {
  const running = state.t0 !== undefined && (state.status === "recording" || state.status === "stopping");
  // Elapsed time counts from t0 (recorder start), the same origin as the audio and events.
  elapsedEl.textContent = formatElapsed(running && state.t0 !== undefined ? Date.now() - state.t0 : 0);
}

function render(): void {
  const view = popupView(state);
  statusEl.textContent = view.statusText;
  statusEl.dataset["status"] = state.status;
  toggleEl.textContent = view.buttonText;
  toggleEl.className = view.buttonText === "Stop" ? "stop" : "record";
  toggleEl.disabled = !view.buttonEnabled || commandPending;
  showMessage(view.message?.text ?? null, view.message?.isError);
  renderElapsed();
}

toggleEl.addEventListener("click", async () => {
  commandPending = true;
  render();
  const type = state.status === "recording" ? "stop" : "start";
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

watchStore((changes) => {
  if (changes.state) state = changes.state;
  if (changes.eventCount !== undefined) eventsEl.textContent = String(changes.eventCount);
  render();
});

const [initialState, initialCount] = await Promise.all([readState(), readEventCount()]);
state = initialState;
eventsEl.textContent = String(initialCount);
render();
setInterval(renderElapsed, 250);
