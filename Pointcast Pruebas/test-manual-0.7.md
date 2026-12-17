# Pointcast 0.7 — prueba manual exhaustiva

Cómo usarlo: haz los bloques en orden. En cada prueba pon ✅ / ❌ / ⚠️ en **Resultado** y una nota corta si algo no cuadra (qué hiciste, qué esperabas, qué pasó). Cuando acabes (o a mitad), dime "listo" y leo este archivo.

- **P1** = imprescindible antes de la Store. **P2** = importante. **P3** = si da tiempo.
- Tiempo total aprox.: P1 ≈ 1 h 15, + P2 ≈ 45 min, + P3 ≈ 30 min.
- Guarda en `Documents\Pointcast\specs\` cualquier spec raro (copia del portapapeles) con un nombre tipo `B3-2.md`.

---

## 0. Preparación (10 min)

| # | Paso | Esperado | Resultado |
|---|---|---|---|
| 0.1 | En `Pointcast Dev`: `git pull`, `pnpm install`, `pnpm --filter @pointcast/extension build`. En `chrome://extensions` quita la versión anterior y **Load unpacked** → `packages\extension\.output\chrome-mv3` (main incluye ya lo de Vite) | Aparece Pointcast 0.7.0, sin errores en la tarjeta | (Claude compiló main a las 08:41; te falta cargarla) |
| 0.2 | En una terminal en `Atlas Dev\atlas`: `npx pointcast@latest setup --dry-run` | Detecta Claude Code (y los agentes que tengas), dice que React/Vite no necesita nada, no cambia nada | ⚠️ (Claude) Detecta Claude Code con el plugin; pero **no ve que Atlas es React**: la app está en `atlas/` y setup solo mira la carpeta actual. Bug nuestro, apuntado |
| 0.3 | `npx pointcast@latest setup` (ahora de verdad, responde y/N según quieras) | Muestra el comando antes de cada cambio; termina con `doctor` en verde | ✅ (Claude) No hacía falta: todo configurado. Plugin de Claude Code actualizado 0.6.0 → 0.7.0 con `claude plugin update` |
| 0.4 | `npx pointcast@0.7.0 doctor` | Todo ok; versión 0.7.0 | ⚠️ (Claude) ok, pero el servidor MCP que escuchaba era el **0.6.0** (plugin viejo). Se arregla reiniciando las sesiones de Claude Code |
| 0.5 | En el repo Pointcast: `pnpm install` y deja listos `pnpm example:react` (5174), `pnpm example:vue` (5175) y, si quieres Next, `dev/examples/next-dashboard` con `pnpm dev` (5548) | Las tres apps cargan | ✅ (Claude) Atlas http://localhost:5173 · React http://127.0.0.1:5174 · Vue http://127.0.0.1:5175 · Next http://127.0.0.1:5548 |

---

## A. Grabación básica por voz — P1 (15 min)

App: **Atlas** (`npm run dev`, puerto 5173).

| # | Paso | Esperado | Resultado |
|---|---|---|---|
| A1 | Abre el popup en la pestaña de Atlas | Dice que la pestaña está lista; modo 🎤 Voice; botón Record | |
| A2 | **Record**, habla 20 s mientras haces **Alt+click** en 3 elementos distintos, **Stop** | Badge REC mientras graba; contador de eventos sube a 3; al parar badge ✓ y luego limpio | |
| A3 | Pega el portapapeles en un editor | Spec con `## Request N`, citas con tus palabras y marcadores `[a]`, elementos con `used at` / `defined in` / `find:` / `in:` | |
| A4 | Graba otra vez hablando **2 minutos seguidos** con ~10 Alt+click | Tiempo desde Stop hasta el aviso: anótalo (s). El spec no pierde elementos | |
| A5 | Durante una grabación, **Undo last gesture** tras un Alt+click equivocado | El último elemento desaparece del contador y del spec | |
| A6 | Alt+click dos veces seguidas en el mismo elemento | Anota qué pasa (es el issue #5: se espera que salga dos veces por ahora) | |
| A7 | Selecciona un texto con el ratón durante la grabación | Aparece como elemento con la selección citada | |
| A8 | Click normal (sin Alt) en botones/enlaces mientras grabas | La app funciona como siempre, nada se captura | |
| A9 | Alt+click en un **enlace** y en un **botón de submit** | No navega ni envía; solo señala | |

---

## B. Calidad del spec — P1 (20 min)

Aquí lo importante es tu juicio: **¿le bastaría a un agente para hacer el cambio sin preguntar?**

| # | Paso | Esperado | Resultado |
|---|---|---|---|
| B1 | En `example:react`, sigue el escenario 1 de `dev/examples/react-dashboard/SCENARIOS.md` | Las líneas de código coinciden con las del SCENARIOS | |
| B2 | Igual en `example:vue` | Igual | |
| B3 | **Agrupación nueva**: en una lista (filas, tarjetas iguales) haz Alt+click en **4 filas seguidas** diciendo "revisa estas filas" | Una sola entrada `[a–d] 4 × «…», «…» …` con las líneas comunes una vez e `in: … li[1..4]` | |
| B4 | Igual pero con solo **2 filas** | NO se agrupan (dos entradas normales) | |
| B5 | **Frase suelta después**: Alt+click en algo diciendo "esto", para 2–3 s, y di "no me gusta el color." sin señalar | Todo en una sola Request | |
| B6 | **Señalar en silencio y hablar después**: Alt+click sin hablar, y 2–3 s después di qué cambiar | La frase queda como cita de ese señalamiento, no como Request aparte | |
| B7 | **Frase suelta lejos**: Alt+click, luego espera 10 s en silencio y di una frase sin señalar | Queda como Request propia (no se une) | |
| B8 | Alt+click en un **icono sin texto** (botón con solo SVG) | Sale `class at:` o `id at:` si hay algo distintivo; si no, nada inventado | |
| B9 | Alt+click en un **valor que viene de datos** (nombre en una tabla) | `data at:` + `shown by:` con la línea que lo pinta | |
| B10 | Alt+click en **texto repetido** (dos botones "Guardar") | No da una línea equivocada: o la correcta o silencio | |
| B11 | En Atlas, comprueba que las rutas empiezan por `atlas/` si trabajas desde `Atlas Dev` | Rutas correctas desde la raíz del repo | |
| B12 | Atlas (React 19 + Vite): anota si `used at:` lleva **número de línea** | Con número de línea correcto (`used at: src/…:NN`), y `within:` también. Comprueba 2–3 abriendo el fichero | |
| B13 | Next (`5548`): Alt+click en un elemento de página y en uno de componente cliente | `used at: app/…:línea` real, sin rutas `_next/static/chunks` | |

---

## C. Modo escrito — P1 (10 min)

| # | Paso | Esperado | Resultado |
|---|---|---|---|
| C1 | Popup → ⌨️ Typed → Record → Alt+click → escribe una nota → Enter | Caja junto al elemento; se cierra con Enter | |
| C2 | Alt+click → **Esc** | Ese gesto se descarta | |
| C3 | 5 notas seguidas → Stop | Spec inmediato (sin transcripción), una Request por nota | |
| C4 | Escribe con acentos, emojis y un salto de línea (Shift+Enter si existe) | Texto intacto en el spec | |

---

## D. Agente vía MCP — P1 (15 min)

| # | Paso | Esperado | Resultado |
|---|---|---|---|
| D1 | Abre Claude Code en `Atlas Dev` y graba algo corto | El popup dice que lo envió al servidor MCP (sin descarga); aparece **Copy path** | |
| D2 | En Claude Code: `/pointcast` | Encuentra la última grabación sola y propone los cambios correctos | |
| D3 | Pide a Claude que aplique los cambios | Cambios correctos en los ficheros señalados | |
| D4 | Cierra Claude Code (MCP parado) y graba | Va a `Downloads/pointcast/`; el popup lo dice; **Show in folder** funciona | |
| D5 | Vuelve a abrir Claude Code y `/pointcast` | Encuentra también la grabación que fue a Downloads | |
| D6 | (P2) Codex / Gemini / Cursor si los tienes | Igual que D2 | |

---

## E. Robustez — P2 (20 min)

| # | Paso | Esperado | Resultado |
|---|---|---|---|
| E1 | Graba, y a mitad **recarga la página** | La grabación sigue; los gestos después de recargar se capturan | |
| E2 | Graba y **navega a otra ruta** de la app | Sigue; el spec dice en qué página fue cada gesto | |
| E3 | Graba y **cambia de pestaña** a otra app local | Anota el comportamiento (¿captura en ambas?) | |
| E4 | Graba 30 s, en `chrome://extensions` **desactiva y activa** Pointcast, sigue | No se cuelga; o sigue grabando o te avisa claramente | |
| E5 | Cierra el popup durante la grabación y ábrelo | Muestra "Recording" y el tiempo correcto | |
| E6 | Atajo de teclado Record/Stop (mira `chrome://extensions/shortcuts`) | Funciona igual que los botones | |
| E7 | Graba **10 minutos** con ~25 gestos (sesión larga real) | Tiempo Stop→aviso: ___ s. Spec completo y legible | |
| E8 | Micrófono **denegado** (candado → micrófono → bloquear) y Record | Mensaje claro de qué hacer | |
| E9 | Con errores en la consola de la app (provócalos), graba | El spec incluye los errores cerca del elemento; con la opción desactivada, no | |

---

## F. Privacidad — P2 (10 min)

| # | Paso | Esperado | Resultado |
|---|---|---|---|
| F1 | Alt+click en un **campo de contraseña** con texto | Ni el valor ni el contenido aparecen en el spec | |
| F2 | Alt+click en un **textarea** y en un editor rico (contenteditable) con texto | El texto escrito no aparece | |
| F3 | Abre una web pública (p. ej. github.com) y el popup | No graba; ofrece **Enable on github.com**, pidiendo solo ese host | |
| F4 | (P3) Habilítala, graba, y luego **Remove** | En esa web se redactan emails/teléfonos; tras Remove vuelve a estar apagada | |
| F5 | Settings → desactiva *Send to your agent's MCP server* | Con Claude Code abierto, va igualmente a Downloads | |

---

## G. Otros — P3 (30 min)

| # | Paso | Esperado | Resultado |
|---|---|---|---|
| G1 | Edge: carga la extensión y repite A2 | Igual que en Chrome | |
| G2 | Idioma: cambia el idioma de transcripción en Settings y habla en inglés | Transcripción correcta | |
| G3 | *Keep audio* activado | Se guarda `audio.wav` junto a la sesión | |
| G4 | `npx pointcast@0.7.0 process` en `Atlas Dev` | Regenera `session.md` de la última sesión con líneas resueltas | |
| G5 | Pantalla pequeña / zoom 150 % en la app | La caja del modo escrito y el REC no tapan cosas raras | |

---

## Impresiones generales

- ¿Qué te ha frustrado más?
- ¿Qué echarías en falta en el spec?
- ¿Algo que pondrías en el vídeo de lanzamiento?
- Tiempo medio Stop → spec listo (voz): ___ s
