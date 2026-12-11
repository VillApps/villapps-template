# Cómo encajan las piezas

```text
the engine (villapps-engine, a separate program; not in this repository)
  ├─ PostgreSQL inside it: the person's data
  ├─ reads the atom files of app/ and base/, checks them, keeps the last valid version of each
  ├─ enforces every permission, on every path
  ├─ its own screens: approve the app, permissions, changes to confirm, full record,
  │   account, people and groups, sharing, loads, sources, entries from the internet
  ├─ serves the published page to guests on the local network
  ├─ a local API (/v1) for the page, and a connector for AIs (tools: atoms, read, capture, guide, loads, sources and yours)
  └─ the desktop window, with the system's web view, showing the page

this repository
  ├─ base/            the template, ours; arrives with git pull base …; never edited in an app
  │   ├─ public/      the only thing app/ imports, as @villapps/base
  │   ├─ ui/          the shell: menu, capture screens, reports and their 21 chart types, export, notices, the Loads and Activity views, permissions
  │   ├─ field-types/ the base field types (type.json, Editor.tsx, Cell.tsx, messages.json)
  │   ├─ sdk/         the client of the engine's local API, generated from its contract
  │   ├─ schemas/     the rules of every atom file (a copy of the engine's contract)
  │   ├─ guide/       this guide
  │   ├─ example/     a small working app, as a model
  │   ├─ bin/         npm run dev, check, example, publish
  │   └─ manifest.json  the fingerprint of every file of base/
  └─ app/             the app, the person's
      ├─ app.json, package.json, AGENTS.md
      ├─ screens/<name>/screen.json (+ View.tsx, report.ts or Panel.tsx, and its own files)
      ├─ brand/ (the logo)
      ├─ queries/<name>.json (+ <name>.sql)
      ├─ menus/main.json
      ├─ tools/<name>.json
      ├─ ai-steps/<name>.json
      ├─ functions/<name>/ (function.json, main.js)
      ├─ loads/<name>/load.json
      ├─ sources/<name>/source.json
      ├─ data/ (the files a load reads)
      ├─ entries/<name>.json
      ├─ field-types/<name>/ (type.json, Editor.tsx, Cell.tsx, messages.json)
      ├─ charts/<name>/Chart.tsx
      └─ messages/<language>.json
```

(El dibujo va en inglés, como los nombres de carpetas y archivos.)

## Las ideas detrás

- **Todo es un archivo de átomo en su lugar.** Una pantalla, consulta, menú, herramienta, carga, fuente o tipo de campo es un archivo
  (o una carpeta chica) cuyo nombre es su id. El motor encuentra los átomos por su lugar; la base encuentra las vistas,
  los reportes, los tipos de gráfica, los tipos de campo y los textos por su lugar. Nada se registra a mano, así que un cambio es uno o dos archivos.
- **El motor revisa y guarda; la base dibuja.** Las reglas de cada archivo viven en los esquemas y el motor las hace
  valer en cada camino de escritura. La base nunca repite una regla en código: un valor que el motor rechaza regresa
  con su campo y su regla, y el formulario lo muestra junto al campo.
- **Una pieza rota se queda en su lugar.** Un archivo de átomo malo se queda con su última versión válida. Una vista o
  un componente de tipo de campo que truena muestra su error donde se habría dibujado; el resto de la app funciona.
- **En vivo, sin reiniciar.** Cuando cambian archivos o datos, el motor le manda a la página un aviso de cambio que
  nombra las tablas y los átomos que cambiaron; el cascarón vuelve a leer los átomos y cada `useQuery` vuelve a leer
  solo si lee una de esas tablas. El servidor de desarrollo recarga el código que guardas.
- **Grupos.** La persona dueña de la máquina (`owner`) puede todo, solo desde las pantallas del motor. Cada IA, y la
  página que escribe la IA, son el grupo `ai`: reciben lo que la persona concedió, nunca más (`permissions.md`). Las
  personas que agrega la dueña pertenecen a `admins` o a un grupo que ella creó, y su página nunca hace más que la de
  la IA (`people.md`).
- **Dos carpetas que nunca se pisan.** `base/` se actualiza con un pull; una actualización nunca toca `app/`
  (`update-the-base.md`).

## Dónde mirar en el código

- Lo que `app/` puede importar: `base/public/index.ts`.
- Las reglas de cada archivo: `base/schemas/*.schema.json`, o su referencia generada en `reference/`.
- Una app chica completa: `base/example/app/` (una pantalla de captura, una consulta, una vista propia y su prueba,
  un reporte con un tipo de gráfica propio, una herramienta, una carga, textos).
- La API local del motor: `base/sdk/openapi.yaml`, con las rutas de personas, grupos, compartir (red local e internet)
  y la página publicada en `base/sdk/people.yaml`, el modo servidor en `base/sdk/server.yaml`, los pasos con IA en
  `base/sdk/ai-steps.yaml`, las acciones con código en `base/sdk/functions.yaml`, exportar en
  `base/sdk/exports.yaml`, las cargas en `base/sdk/loads.yaml`, las fuentes en `base/sdk/sources.yaml` y las entradas desde internet en
  `base/sdk/entries.yaml`.
