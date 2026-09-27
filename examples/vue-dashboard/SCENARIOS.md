# Escenarios para probar el puntero de código (Vue)

Tres grabaciones cortas para probar pointcast a mano sobre este dashboard (mismo diseño que
`examples/react-dashboard`, en Vue 3 + SFCs). Para cada una: qué decir, dónde hacer Alt+clic, y qué
ubicaciones de código debería mostrar la spec.

Estas ubicaciones están verificadas de verdad: `pnpm example:vue`, extensión cargada, Alt+clic en
cada elemento y Detener. Nota sobre Vue 3: al igual que React 19, su chain de componentes
(`renderedBy`) da el **archivo** de cada instancia pero no la **línea** (Vue no guarda la posición
del template en tiempo de ejecución; Svelte sí). Sí hay una diferencia con React: Vue expone el
archivo del **propio** componente que renderizó el elemento (`component.file`), así que "dónde
está definido" no depende de adivinar el nombre — el campo lo trae.

## Escenario 1 — la misma tarjeta usada dos veces

**Qué decirías:** "esto debería llevar a la página de reportes, no solo mostrar el texto" — mientras
Alt+clic en el enlace **"View report"** de la tarjeta **Revenue** (arriba a la izquierda del
Dashboard).

**Por qué importa señalar:** `<StatCard>` se usa dos veces en `src/pages/Dashboard.vue` (líneas 12 y
13) con el mismo enlace "View report" en ambas.

**Ubicaciones de código esperadas** (Alt+clic en el de la tarjeta Revenue):
- usado en: `src/pages/Dashboard.vue` (sin línea) ← `src/App.vue` (sin línea) — dónde se instancia cada `<StatCard>` y, más arriba, dónde se instancia `<Dashboard>`
- definido en: `src/components/StatCard.vue` (lo da el propio `component.file` que captura pointcast) — compartido: se usa 2 veces, ver línea 8 (el subtítulo)
- texto en: `src/pages/Dashboard.vue:12` — la línea de **esta** instancia (Revenue). La de Orders resuelve a `src/pages/Dashboard.vue:13`: cada una a su propia línea, porque cada una pasa su propio `report-href`, aunque compartan componente y "code:" idéntico.

**Lo que distingue una tarjeta de la otra en la spec:** el contexto adjunto al elemento — "Revenue ·
Last 30 days" contra "Orders · Last 30 days" — no la cadena de componentes (que es la misma, y así
debe ser: es el mismo componente).

**Pedido escrito equivalente (sin señalar):** "haz que el link de view report de la tarjeta de
revenue navegue a la página de reportes en vez de solo mostrar el texto".

## Escenario 2 — el contador viene de un archivo de datos

**Qué decirías:** "este número está mal, deberían ser 5 mensajes sin leer" — mientras Alt+clic en el
ítem **"Messages"** de la barra lateral (el que tiene la insignia azul con el "3").

**Por qué importa señalar:** el `3` no está en ningún componente — sale de `src/data/nav.ts`.

**Ubicaciones de código esperadas:**
- usado en: `src/App.vue` (sin línea) — dónde se instancia el `<Sidebar>`
- definido en: `src/components/Sidebar.vue` (arma el menú entero a partir de la prop `items`, que `App.vue` llena con `NAV_ITEMS`)
- **dato en: `src/data/nav.ts:18`** — la entrada `{ id: "messages", ..., badge: 3 }`

**Pedido escrito equivalente:** "cambia el contador de mensajes de la barra lateral a 5".

## Escenario 3 — dos botones "Export" que no son el mismo componente

**Qué decirías:** "este botón debería exportar también el estado del pedido, no solo el listado" —
mientras Alt+clic en el botón **"Export"** de la tabla de **Orders** (arriba de la tabla, en el
Dashboard).

**Por qué importa señalar:** hay otro botón "Export" en el panel de **Customers** (pestaña
Settings). A diferencia del Escenario 1, aquí ni siquiera es el mismo componente.

**Ubicaciones de código esperadas** (Alt+clic en el de Orders):
- usado en: `src/pages/Dashboard.vue` (sin línea) ← `src/App.vue` (sin línea)
- definido en: `src/components/OrdersTable.vue` (lo da `component.file`) — **no** el mismo archivo que el otro botón (`src/components/CustomersPanel.vue`), aunque ambos digan "Export"
- sin texto/dato resuelto: "Export" no aparece como literal único en ningún archivo de la cadena (vive en el propio componente, cuyo archivo no se busca a menos que el framework dé la línea exacta del elemento — ni React ni Vue la dan). Lo que distingue los dos botones en la spec: el `id` (`#orders-export` frente a `#customers-export`), `component.file` (distinto para cada uno) y el contexto ("Orders" frente a "Customers").

**Pedido escrito equivalente:** "haz que el botón de exportar también incluya el estado del
pedido" — con dos "Export" en la app, no dice cuál.

## Otros elementos del dashboard (para explorar libremente)

- Tabla: `#orders-table` (`src/components/OrdersTable.vue`).
- Formulario con campo sensible: `src/components/SettingsForm.vue` (pestaña Settings) — "New
  password" (`type="password"`) y "Store API key" (`data-sensitive`) nunca se capturan.
- Gráfico de barras (SVG propio, sin librería): `src/components/SalesChart.vue`.
- Subtítulo bajo el título de una tarjeta: el `<p class="stat-subtitle">` de `StatCard.vue` (línea 8).
