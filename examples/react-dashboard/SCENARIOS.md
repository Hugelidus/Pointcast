# Escenarios para probar el puntero de código (React)

Tres grabaciones cortas para probar pointcast a mano sobre este dashboard. Para cada una: qué decir,
dónde hacer Alt+clic (o seleccionar texto), y qué ubicaciones de código debería mostrar la spec.

Estas ubicaciones están verificadas de verdad: `pnpm example:react`, extensión cargada, Alt+clic en
cada elemento y Detener — no son una predicción. Nota sobre React 19: su chain de componentes
(`renderedBy`) da el **archivo** donde se creó cada instancia, pero no la **línea** (React 19 dejó de
exponerla en desarrollo; Vue 3 tampoco la da; Svelte sí). Por eso "usado en" nunca lleva número de
línea aquí — pero "texto en" / "dato en" sí, porque esos salen de leer el código fuente, no del
framework.

## Escenario 1 — la misma tarjeta usada dos veces

**Qué decirías (narrando mientras señalas):** "esto debería llevar a la página de reportes, no solo
mostrar el texto" — mientras Alt+clic en el enlace **"View report"** de la tarjeta **Revenue**
(arriba a la izquierda del Dashboard).

**Por qué importa señalar:** `<StatCard>` se usa dos veces en `src/pages/Dashboard.tsx` (líneas 11 y
12) con el mismo enlace "View report" en ambas. Sin señalar, "el link de view report" es ambiguo —
hay dos.

**Ubicaciones de código esperadas** (Alt+clic en el de la tarjeta Revenue):
- usado en: `src/pages/Dashboard.tsx` (sin línea) ← `src/App.tsx` (sin línea) ← `src/main.tsx` (sin línea) — la cadena de componentes que lo renderizó, del más cercano al más lejano
- definido en: `src/components/StatCard.tsx` (compartido: se usa 2 veces, ver línea 12)
- texto en: `src/pages/Dashboard.tsx:11` — la línea exacta de **esta** instancia (la de Revenue). Si señalas la tarjeta Orders en cambio, sale `src/pages/Dashboard.tsx:12`: cada instancia resuelve a su propia línea porque cada una pasa su propio `reportHref`, aunque el `code:`/cadena de componentes sea idéntico en ambas.

**Lo que distingue una tarjeta de la otra en la spec:** el contexto que pointcast adjunta junto al
elemento — "Revenue · Last 30 days" contra "Orders · Last 30 days" — y la ubicación del DOM, no la
cadena de componentes (que es la misma para las dos, correctamente: es el mismo componente).

**Pedido escrito equivalente (sin señalar):** "haz que el link de view report de la tarjeta de
revenue navegue a la página de reportes en vez de solo mostrar el texto" — funciona, pero exige que
quien lo escribe sepa nombrar la tarjeta correcta y ya sepa que ambas comparten componente.

## Escenario 2 — el contador viene de un archivo de datos

**Qué decirías:** "este número está mal, deberían ser 5 mensajes sin leer" — mientras Alt+clic en el
ítem **"Messages"** de la barra lateral (el que tiene la insignia azul con el "3").

**Por qué importa señalar:** el `3` no está escrito en ningún componente — sale de
`src/data/nav.ts`. Sin señalar, "el contador de mensajes" no dice en qué archivo arreglarlo.

**Ubicaciones de código esperadas:**
- usado en: `src/App.tsx` (sin línea) ← `src/main.tsx` (sin línea) — dónde se instancia el `<Sidebar>` que lo renderiza
- definido en: `src/components/Sidebar.tsx` (arma el menú entero a partir de la prop `items`, que `App.tsx` llena con `NAV_ITEMS`)
- **dato en: `src/data/nav.ts:16`** — la entrada `{ id: "messages", ..., badge: 3 }`; ahí es donde se cambia el número, no en `Sidebar.tsx`

**Pedido escrito equivalente:** "cambia el contador de mensajes de la barra lateral a 5" — un
desarrollador con prisa probablemente edite `Sidebar.tsx` primero (es donde se ve el número en
pantalla) antes de notar que en realidad viene de `src/data/nav.ts`.

## Escenario 3 — dos botones "Export" que no son el mismo componente

**Qué decirías:** "este botón debería exportar también el estado del pedido, no solo el listado" —
mientras Alt+clic en el botón **"Export"** de la tabla de **Orders** (arriba de la tabla, en el
Dashboard).

**Por qué importa señalar:** hay otro botón "Export" en el panel de **Customers** (pestaña
Settings). Ninguno de los dos resuelve a una línea de texto (ver nota abajo) — lo que los distingue
es a qué componente pertenecen y en qué archivo está cada uno, no una línea de código exacta.

**Ubicaciones de código esperadas** (Alt+clic en el de Orders):
- usado en: `src/pages/Dashboard.tsx` (sin línea) ← `src/App.tsx` (sin línea) ← `src/main.tsx` (sin línea)
- definido en: `src/components/OrdersTable.tsx` — **no** el mismo archivo que el otro botón (`src/components/CustomersPanel.tsx`), aunque ambos digan "Export"
- sin texto/dato resuelto: pointcast prefiere el silencio antes que adivinar mal, y "Export" no aparece como literal único en ningún archivo de la cadena (vive en el propio componente, que no se busca a menos que el framework dé la línea exacta — React y Vue no la dan, Svelte sí). Lo que sí distingue los dos botones en la spec: el `id` (`#orders-export` frente a `#customers-export`), el nombre del componente y el contexto ("Orders" frente a "Customers").

**Pedido escrito equivalente:** "haz que el botón de exportar también incluya el estado del
pedido" — con dos "Export" en la app, no dice cuál.

## Otros elementos del dashboard (para explorar libremente)

- Tabla: `#orders-table` (`src/components/OrdersTable.tsx`).
- Formulario con campo sensible: `src/components/SettingsForm.tsx` (pestaña Settings) — el campo
  "New password" (`type="password"`) y "Store API key" (`data-sensitive`) nunca se capturan; la spec
  dice solo "pointcast did not record this field's value or text".
- Gráfico de barras (SVG propio, sin librería): `src/components/SalesChart.tsx`.
- Subtítulo bajo el título de una tarjeta: el `<p class="stat-subtitle">` de `StatCard.tsx` (línea 16) — es la mitad del "contexto" que distingue Revenue de Orders en el Escenario 1.
