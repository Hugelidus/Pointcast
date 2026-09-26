import { expect, test } from "./support/fixtures";
import { PORT_A } from "./support/paths";
import {
  readSavedSession,
  sendDraftFromContentScript,
  startFromPopup,
  stopFromPopup,
  SYNTHETIC_ELEMENT,
} from "./support/recorder";

test("recording survives a full page navigation (index.html -> other.html)", async ({
  context,
  extensionId,
  extensionPage: popup,
  downloadsDir,
}) => {
  const app = await context.newPage();
  await app.goto(`http://127.0.0.1:${PORT_A}/index.html`);
  const t0 = await startFromPopup(popup);

  await app.waitForTimeout(800);
  const before = await sendDraftFromContentScript(context, app, extensionId, { gesture: "click", element: SYNTHETIC_ELEMENT });
  expect(before.result).toEqual({ accepted: true, id: "e1" });

  // A real link click: full page load, the content script is destroyed and injected again.
  await app.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Customers" }).click();
  await app.waitForURL(`http://127.0.0.1:${PORT_A}/other.html`);
  await expect(app.locator("[data-pointcast-ui] .rec")).toBeVisible();

  await app.waitForTimeout(800);
  const after = await sendDraftFromContentScript(context, app, extensionId, { gesture: "click", element: SYNTHETIC_ELEMENT });
  // e2 is the link click itself, captured by the content script of the page being left.
  expect(after.result).toEqual({ accepted: true, id: "e3" });

  await app.waitForTimeout(500);
  const { stoppedAt, sessionId } = await stopFromPopup(popup);
  const { session, wav } = await readSavedSession(popup, downloadsDir, sessionId);

  expect(session.events.map((e) => [e.id, e.gesture, e.url, e.element.text])).toEqual([
    ["e1", "click", `http://127.0.0.1:${PORT_A}/index.html`, SYNTHETIC_ELEMENT.text],
    // Recorded before the page unloaded (plan step 5), with the URL of the page it was on.
    ["e2", "click", `http://127.0.0.1:${PORT_A}/index.html`, "Customers"],
    ["e3", "click", `http://127.0.0.1:${PORT_A}/other.html`, SYNTHETIC_ELEMENT.text],
  ]);
  expect(session.events.map((e) => e.tStart)).toEqual([
    before.atStart - t0,
    expect.any(Number),
    after.atStart - t0,
  ]);
  const linkClick = session.events[1]?.tStart ?? -1;
  expect(linkClick).toBeGreaterThan(before.atStart - t0);
  expect(linkClick).toBeLessThan(after.atStart - t0);
  // Uninterrupted: the audio still spans the whole session, navigation included.
  expect(Math.abs(wav.durationMs - (stoppedAt - t0))).toBeLessThan(500);
  expect(wav.rms).toBeGreaterThan(0.01);
});
