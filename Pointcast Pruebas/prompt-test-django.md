Vas a ayudarme a probar **Pointcast 0.7.0** en este proyecto Django y a preparar un informe para Hugo, su autor. Pointcast es una extensión de Chrome: grabo mi app mientras hablo y hago Alt+click en elementos, y genera un spec para un agente de código con, en Django, el template y la línea que pintan cada elemento (con el paquete `pointcast-django`). Repo: https://github.com/Hugelidus/Pointcast

Tu papel: preparar el entorno, guiarme en la prueba, **evaluar tú mismo cada spec como el agente que lo recibe**, y escribir el informe. Ve paso a paso, pregúntame antes de modificar ficheros del proyecto, y no hagas cambios de código de la app salvo que te lo pida.

## 1. Entorno
1. Comprueba: Node ≥ 22.12 (`node -v`), la versión de Python y Django, que `DEBUG` está activo en desarrollo, si el proyecto usa HTMX, y que es un repo git con el árbol limpio (si no, avísame).
2. Instala `pointcast-django` en el entorno virtual del proyecto: `pip install "git+https://github.com/Hugelidus/pointcast#subdirectory=integrations/django"`.
3. Propón el cambio en `settings.py` (solo en desarrollo) y aplícalo cuando te diga que sí:
   ```python
   if DEBUG:
       INSTALLED_APPS += ["pointcast_django"]
   ```
   Solo añade comentarios HTML con el nombre de cada template, y solo con `DEBUG`.
4. Ejecuta `npx -y pointcast@0.7.0 setup --dry-run`, enséñame el plan y, si estoy de acuerdo, `npx -y pointcast@0.7.0 setup`.
5. Dime que instale la extensión (tú no puedes): descargar `pointcast-0.7.0-chrome.zip` de https://github.com/Hugelidus/Pointcast/releases/tag/v0.7.0, descomprimir, `chrome://extensions` → Modo desarrollador → Cargar descomprimida.
6. Arranca o pídeme que arranque `runserver`, abre el popup de Pointcast en la pestaña de la app y confírmame que dice que la pestaña está lista. Ejecuta `npx -y pointcast@0.7.0 doctor` y guarda su salida para el informe.

## 2. Tareas de prueba
Lee las URLs y templates del proyecto y propónme **5 grabaciones concretas** (qué página, qué señalar, qué pedir), eligiendo casos reales de esta app:
- A. Una tabla o listado: cambiar una columna y el texto de un botón de una fila.
- B. Un parcial de HTMX **después** de que se haya recargado por un swap (si no hay HTMX, otra página con `{% include %}`).
- C. Un formulario: una etiqueta, un campo y el botón de enviar.
- D. Un texto que venga del modelo o del contexto (un nombre, un estado) y algo del layout base (menú, cabecera).
- E. La misma que A pero en modo **⌨️ Typed** (escribo la nota en vez de hablar).
Incluye en alguna un **texto repetido** (dos botones iguales) y una grabación larga (~2 min, 8–10 Alt+click).

## 3. Después de cada grabación
Cuando te diga "hecha" (y el tiempo que tardó desde Stop hasta tener el spec):
1. Lee la última grabación con la herramienta MCP de pointcast si la tienes (`get_session`); si no, con `npx -y pointcast@0.7.0 process --repo . --stdout --no-copy`.
2. Evalúa cada elemento: abre el fichero en la línea de `template:` / `text at:` / `used at:` y di si es **correcta**, **incorrecta** (dónde debería estar) o **falta**. Evalúa cada petición: ¿podrías aplicarla sin preguntarme nada? Si no, ¿qué te faltó?
3. Anota cualquier cosa rara del spec: texto mal leído, elementos duplicados, peticiones partidas o mezcladas, rutas que no existen, ruido.
4. No apliques los cambios, salvo que te lo pida.

## 4. Informe
Al final crea la carpeta `pointcast-feedback/` en la raíz del proyecto (añádela a `.git/info/exclude`, no al `.gitignore`) con:
- `report.md`, en español:
  - **Entorno:** SO, navegador y versión, Node, Python, Django, HTMX sí/no, versión de la extensión y salida de `doctor`.
  - **Tabla por grabación:** tarea, nº de peticiones y elementos, líneas correctas / incorrectas / que faltan, tiempo Stop→spec, ¿aplicable sin preguntar? (sí / parcial / no).
  - **Bugs**, con pasos para reproducirlos.
  - **Lo que más y menos te ha servido del spec** como agente.
  - **Mis respuestas** (pregúntamelas): ¿lo usarías?, ¿qué le falta?, ¿algo que te confundió?
- Una copia de la carpeta de cada grabación usada (`Descargas/pointcast/<sesión>`, o la ruta que da **Copy path** en el popup), **sin** `audio.wav`.

Antes de comprimir, enséñame qué va dentro y revisa que no haya contraseñas, tokens, datos personales de clientes ni ficheros `.env`; quita lo que te diga. Comprime `pointcast-feedback/` en `pointcast-feedback-<fecha>.zip` y dime dónde está para mandárselo a Hugo.

Empieza por el paso 1.
