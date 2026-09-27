import { describe, expect, it } from "vitest";
import { codePointerLines } from "./code-pointer";
import { renderMarkdown } from "./render";
import { FLOWBITE, SHADCN, memoryReader } from "./resolve/eval-fixtures";
import { resolveElement, resolveSession } from "./resolve/resolve";
import type { CapturedEvent, ElementInfo, SessionFile, Word, WordsFile } from "./schema";

const DASHBOARD = "src/routes/utils/dashboard/Dashboard.svelte";
const PAGE = "src/routes/(sidebar)/+page.svelte";
const FLOWBITE_LIB = "node_modules/.pnpm/flowbite-svelte@1.28.1_rollup@4.53.2_svelte@5.43.10_tailwindcss@4.1.17/node_modules/flowbite-svelte/dist";

function w(text: string, start: number, end: number): Word {
  return { text, start, end };
}

function point(id: string, t: number, element: ElementInfo): CapturedEvent {
  return { id, gesture: "point", tStart: t, tEnd: t, url: "http://127.0.0.1:5544/", element };
}

/**
 * Four of the five gestures of the flowbite-svelte-admin evaluation session, as recorded, with the
 * chains Stage 0 used. Svelte gives renderedBy from the element's instance outwards and the
 * element's own location in `component` (More.svelte:18).
 */
const FLOWBITE_SESSION: SessionFile = {
  schemaVersion: 2,
  id: "2026-09-27_06-09-34",
  startedAt: "2026-09-27T04:09:34.000Z",
  t0: 1790000000000,
  durationMs: 32000,
  recorder: { extensionVersion: "0.1.0", userAgent: "test" },
  events: [
    point("e1", 5770, {
      tag: "a",
      text: "Sales Report",
      context: "$45,385 · Sales this week",
      selector: "div:nth-of-type(1) > div:nth-of-type(1) > div:nth-of-type(3) > div:nth-of-type(2) > a",
      selectorUnique: true,
      path: "main › a",
      html: '<a href="#top">Sales Report <svg/></a>',
      component: { framework: "svelte", name: "More", file: "src/lib/More.svelte", line: 18, column: 2 },
      renderedBy: [
        { component: "More", file: "src/lib/ChartWidget.svelte", line: 27 },
        { component: "ChartWidget", file: DASHBOARD, line: 112 },
        { component: "Dashboard", file: PAGE, line: 14 },
      ],
    }),
    point("e2", 10336, {
      tag: "button",
      text: "Top customers",
      context: "Statistics this month · Show information",
      selector: "#s3",
      selectorUnique: true,
      path: "main › ul[role=tablist] › li[role=presentation][2] › button#s3",
      html: '<button type="button" role="tab" id="s3" aria-controls="tab-panel-s1">Top customers</button>',
      component: { framework: "svelte", name: "TabItem", file: `${FLOWBITE_LIB}/tabs/TabItem.svelte`, line: 42, column: 2 },
      renderedBy: [
        { component: "TabItem", file: "src/lib/Stats.svelte", line: 55 },
        { component: "Stats", file: DASHBOARD, line: 113 },
        { component: "Dashboard", file: PAGE, line: 14 },
      ],
    }),
    point("e3", 15217, {
      tag: "h5",
      text: "Users",
      selector: "div:nth-of-type(3) > div:nth-of-type(1) > h5",
      selectorUnique: true,
      path: "main › h5",
      html: "<h5>Users</h5>",
      component: { framework: "svelte", name: "Heading", file: `${FLOWBITE_LIB}/typography/heading/Heading.svelte`, line: 14 },
      renderedBy: [
        { component: "Heading", file: "src/lib/ProductMetricCard.svelte", line: 11 },
        { component: "ProductMetricCard", file: DASHBOARD, line: 133 },
        { component: "Dashboard", file: PAGE, line: 14 },
      ],
    }),
    {
      ...point("e4", 25596, {
        tag: "p",
        text: "Sales this week",
        context: "$45,385",
        selector: "div > div:nth-of-type(1) > div:nth-of-type(1) > div:nth-of-type(1) > p",
        selectorUnique: true,
        path: "main › p",
        html: "<p>Sales this week</p>",
        component: { framework: "svelte", name: "P", file: `${FLOWBITE_LIB}/typography/paragraph/P.svelte`, line: 27 },
        renderedBy: [
          { component: "P", file: "src/lib/ChartWidget.svelte", line: 19 },
          { component: "ChartWidget", file: DASHBOARD, line: 112 },
          { component: "Dashboard", file: PAGE, line: 14 },
        ],
      }),
      gesture: "select",
      tEnd: 25634,
      selection: { text: "Sales this week" },
    },
  ],
};

/** Whisper's words for those sentences in the same recording. */
const FLOWBITE_WORDS: WordsFile = {
  schemaVersion: 1,
  engine: "local:Xenova/whisper-base",
  language: "es",
  words: [
    w(" Este", 6000, 6120), w(" enlace", 6120, 6480), w(" que", 6480, 6680), w(" ponga", 6680, 6840),
    w(" a", 6840, 6920), w(" ver", 6920, 7200), w(" informe", 7200, 7800), w(" completo.", 7800, 10040),
    w(" Esta", 10580, 10680), w(" pestaña", 10680, 11240), w(" debería", 11240, 11680), w(" salir", 11680, 11880),
    w(" abierta", 11880, 12300), w(" por", 12300, 12560), w(" defecto.", 12560, 12840),
    w(" Esta", 15450, 15670), w(" tarjeta", 15670, 16090), w(" está", 16090, 16350), w(" repetida,", 16350, 17150),
    w(" borrala.", 17310, 18090),
    w(" El", 25610, 25870), w(" subtítulo", 25870, 26250), w(" de", 26250, 26470), w(" sales", 26470, 26670),
    w(" de", 26670, 26810), w(" Yswick,", 26810, 27330), w(" cambia", 27690, 27910), w(" lo", 27910, 28110),
    w(" por", 28110, 28310), w(" ventas", 28310, 28550), w(" de", 28550, 28650), w(" la", 28650, 29010),
    w(" semana.", 29010, 29970),
  ],
};

function el(tag: string, text: string, extra: Partial<ElementInfo>): ElementInfo {
  return { tag, text, selector: tag, selectorUnique: true, path: `main › ${tag}`, html: "", ...extra };
}

describe("code pointer rendering", () => {
  it("renders the Stage 0 chain and the resolved lines in the requests spec", async () => {
    const resolved = await resolveSession(FLOWBITE_SESSION, memoryReader(FLOWBITE), "repo");
    const md = renderMarkdown(resolved, FLOWBITE_WORDS, { format: "requests" });
    await expect(md).toMatchFileSnapshot("__snapshots__/code-pointer.requests.md");
  });

  it("gives the classic appendix the same lines", async () => {
    const resolved = await resolveSession(FLOWBITE_SESSION, memoryReader(FLOWBITE), "repo");
    const md = renderMarkdown(resolved, FLOWBITE_WORDS, { format: "classic" });
    expect(md).toContain(
      "- code: `<a>` inside `src/lib/More.svelte:18` ← `<More>` at `src/lib/ChartWidget.svelte:27` ← `<ChartWidget>` at `src/routes/utils/dashboard/Dashboard.svelte:112`\n" +
        "- text at: `src/lib/ChartWidget.svelte:27`\n",
    );
  });

  it("renders a nameless first frame as an unnamed component, not the shared host tag, and points at the sidebar data", async () => {
    // The extension never puts the element's own tag into renderedBy (framework-main.ts): a
    // nameless frame here is an anonymous instance in badge.tsx (e.g. Radix's Slot/`Comp`), not
    // the `<span>` itself.
    const badge = el("span", "3", {
      selector: 'a[href="/chats"] > span:nth-of-type(2)',
      renderedBy: [
        { file: "src/components/ui/badge.tsx", line: 37 },
        { component: "Badge", file: "src/components/layout/nav-group.tsx", line: 62 },
        { component: "NavBadge", file: "src/components/layout/nav-group.tsx", line: 77 },
        { component: "NavGroup", file: "src/components/layout/app-sidebar.tsx", line: 28 },
      ],
    });
    const resolved = await resolveElement(badge, memoryReader(SHADCN), "repo");
    expect(codePointerLines({ ...badge, resolved })).toEqual([
      "code: component at `src/components/ui/badge.tsx:37` ← `<Badge>` at `src/components/layout/nav-group.tsx:62` ← `<NavGroup>` at `src/components/layout/app-sidebar.tsx:28`",
      "data at: `src/components/layout/data/sidebar-data.ts:73`",
    ]);
  });

  it("keeps at/in when the text is in the innermost file, and without anything resolved", () => {
    // vuestic-admin's «Total earnings»: Vue gives files only, and the first frame is nameless
    // (an unnamed component instance, not the `<p>` tag itself).
    const total = el("p", "Total earnings", {
      renderedBy: [
        { file: "src/pages/admin/dashboard/cards/RevenueReport.vue" },
        { component: "RevenueReport", file: "src/pages/admin/dashboard/Dashboard.vue" },
        { component: "Dashboard", file: "src/layouts/AppLayout.vue" },
      ],
      resolved: [{ kind: "text", file: "src/pages/admin/dashboard/cards/RevenueReport.vue", line: 14, via: "repo" }],
    });
    expect(codePointerLines(total)).toEqual([
      "code: component in `src/pages/admin/dashboard/cards/RevenueReport.vue` ← `<RevenueReport>` in `src/pages/admin/dashboard/Dashboard.vue` ← `<Dashboard>` in `src/layouts/AppLayout.vue`",
      "text at: `src/pages/admin/dashboard/cards/RevenueReport.vue:14`",
    ]);
    const { resolved: _, ...unresolved } = total;
    expect(codePointerLines(unresolved)[0]).toMatch(/^code: component in /);
  });

  it("renders a nameless first frame as an unnamed component (React 19, no leading library frame)", () => {
    // shadcn-admin's chart, as framework-main.ts actually captures it: recharts' own node_modules
    // frame is filtered out at capture time (never reaches renderedBy), so there is no droppedPackage
    // to name the chart's package, unlike the "drops library and generated frames" fixture above.
    const chart = el("div", "", {
      renderedBy: [
        { file: "src/features/dashboard/components/overview.tsx", line: 57 },
        { component: "Overview", file: "src/features/dashboard/index.tsx", line: 168 },
        { component: "OutletImpl", file: "src/components/layout/authenticated-layout.tsx", line: 36 },
      ],
    });
    expect(codePointerLines(chart)).toEqual([
      "code: component at `src/features/dashboard/components/overview.tsx:57` ← `<Overview>` at `src/features/dashboard/index.tsx:168` ← `<OutletImpl>` at `src/components/layout/authenticated-layout.tsx:36`",
    ]);
  });

  it("renders a nameless first frame as an unnamed component (Vue, files only)", () => {
    // vuestic-admin's Monthly Earnings chart: the canvas that LineChart.vue hands to Chart.js.
    const canvas = el("canvas", "", {
      component: { framework: "vue", name: "LineChart", file: "src/components/va-charts/chart-types/LineChart.vue" },
      renderedBy: [
        { file: "src/components/va-charts/chart-types/LineChart.vue" },
        { component: "LineChart", file: "src/components/va-charts/VaChart.vue" },
        { component: "VaChart", file: "src/pages/admin/dashboard/cards/MonthlyEarnings.vue" },
      ],
    });
    expect(codePointerLines(canvas)).toEqual([
      "code: component in `src/components/va-charts/chart-types/LineChart.vue` ← `<LineChart>` in `src/components/va-charts/VaChart.vue` ← `<VaChart>` in `src/pages/admin/dashboard/cards/MonthlyEarnings.vue`",
    ]);
  });

  it("drops library and generated frames, names them by package, keeps 3 project-relative frames", () => {
    // shadcn-admin's chart: recharts' unnamed component, from Vite's pre-bundled deps.
    const chart = el("div", "", {
      renderedBy: [
        { file: "node_modules/.vite/deps/recharts.js?v=1a2b3c", line: 9 },
        { file: "C:/Users/someone/Desktop/shadcn-admin/src/features/dashboard/components/overview.tsx", line: 57 },
        { component: "Overview", file: "src/features/dashboard/index.tsx", line: 168 },
        { component: "OutletImpl", file: "src/components/layout/authenticated-layout.tsx", line: 36 },
        { component: "AuthenticatedLayout", file: "src/routes/_authenticated/route.tsx", line: 5 },
      ],
    });
    expect(codePointerLines(chart)).toEqual([
      "code: recharts component at `src/features/dashboard/components/overview.tsx:57` ← `<Overview>` at `src/features/dashboard/index.tsx:168` ← `<OutletImpl>` at `src/components/layout/authenticated-layout.tsx:36`",
    ]);
  });

  it("adds nothing to elements recorded before renderedBy and resolved existed", () => {
    expect(codePointerLines(el("h1", "Settings", { component: { framework: "svelte", name: "Page", file: "src/App.svelte", line: 3 } }))).toEqual([]);
  });
});
