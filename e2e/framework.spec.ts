import { expect, test } from "./support/fixtures";
import { PORT_A } from "./support/paths";
import { readSavedSession, startFromPopup, stopFromPopup } from "./support/recorder";
import { INDICATOR } from "./support/scenario";

/**
 * The MAIN-world component bridge (lib/component-bridge.ts, lib/framework-main.ts) in the real
 * browser: the capture script runs in an isolated world and cannot see a framework's data on DOM
 * nodes, so the manifest's MAIN-world script reads it and hands it over through a DOM attribute.
 */
test("a component set by the page's own script (Vue dev build) lands in ElementInfo.component", async ({
  context,
  extensionPage: popup,
  downloadsDir,
}) => {
  const app = await context.newPage();
  await app.goto(`http://127.0.0.1:${PORT_A}/index.html`);
  // What a Vue 3 dev build does: each rendered element points at the component instance that
  // owns it. A <script> of the page itself, so it runs in the page's own (MAIN) world.
  await app.addScriptTag({
    content: `document.getElementById("orders-table").__vueParentComponent = {
      type: { __name: "OrdersTable", __file: "src/components/OrdersTable.vue" },
    };`,
  });

  await startFromPopup(popup);
  await app.bringToFront();
  await expect(app.locator(INDICATOR)).toBeVisible();
  // A header cell inside the table: the bridge walks up to the element that has the component.
  await app.getByRole("columnheader", { name: "Quantity" }).click({ modifiers: ["Alt"] });
  await expect(popup.locator("#last-event")).toHaveText("Last: th «Quantity» · Alt+click");
  const { sessionId } = await stopFromPopup(popup);

  const { session } = await readSavedSession(popup, downloadsDir, sessionId);
  expect(session.events).toHaveLength(1);
  const element = session.events[0]?.element;
  expect(element?.component).toEqual({ framework: "vue", name: "OrdersTable", file: "src/components/OrdersTable.vue" });
  // The attribute that carried the answer between the worlds is gone before the HTML is read.
  expect(element?.html).not.toContain("data-pointcast-component");
  expect(await app.locator("[data-pointcast-component]").count()).toBe(0);
});
