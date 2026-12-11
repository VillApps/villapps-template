# Empieza aquí

Estás trabajando en una app de VillApps: una plantilla abierta (`base/`) más la app misma (`app/`), que corre sobre el
motor de VillApps, un programa aparte que guarda los datos, revisa cada escritura y hace valer los permisos. La persona
que te pide cambios es dueña de esta máquina y de la app; puede no ser programadora, así que contéstale en palabras
llanas y en su idioma.

## Dicho de frente

- **Esto es una plantilla abierta sobre un motor cerrado.** La plantilla (`base/` y la raíz) es abierta, bajo la
  Licencia Apache 2.0; el motor es cerrado y gratuito, con su propia licencia de uso. `app/` es de la persona.
- **El código de la plantilla lo escribió una IA y nadie de fuera lo ha auditado.**
- **Correr el repositorio de alguien que la persona no conoce es correr el código de ese alguien.** Léelo primero.
- **Sin nada conectado, el motor solo manda hacia fuera su consulta de actualización** (su versión y el tipo de
  equipo) **y, cuando hay una versión nueva, la descarga de esa versión** del mismo servidor.
- Esta guía no supone ninguna IA ni ningún país en particular.

Todo eso, con lo que sale de la máquina y lo que cubre la licencia, está en `what-this-is.md`.

## Las cuatro reglas

1. **Trabaja solo en `app/`.** Una petición es uno o dos archivos ahí: un campo son unas líneas en un `screen.json`,
   una pantalla nueva es una carpeta. Cada parte de la app es un archivo en su lugar y se encuentra por estar ahí: no
   hay índice, lista ni registro que editar.
2. **Nunca edites `base/`, los archivos de la raíz del repositorio ni el motor.** Llegan con las actualizaciones de la
   base y una edición ahí se pierde o choca (`do-not-touch.md`).
3. **No reinicies nada.** La app que la persona tiene abierta toma cada archivo que guardas: un campo, una columna, una
   pantalla o una entrada de menú nuevos aparecen solos, y también una `View.tsx` guardada.
4. **Revisa tu propio trabajo** antes de decir que está hecho (`check-your-work.md`).

## Los tres comandos

```sh
npm run check             # the engine checks every atom file; TypeScript checks the code
npm test -- <piece>       # the short tests of one piece, e.g. npm test -- app/screens/risk_board
npm run dev               # starts the app (only if it is not running already)
```

`npm run example` levanta la app de ejemplo de la base (`base/example/`) con datos de ejemplo, para ver un modelo que
funciona.

## Qué página contesta qué petición

| La persona pide… | Lee |
|---|---|
| **toda conversación, primero**: retomar el proyecto, anotar lo hecho y lo que sigue; «cómo va mi proyecto» | `pick-up.md` |
| «anota un lote», áreas, procesos, partes, «dibuja el diagrama de un proceso» | `blueprint.md` |
| «agrega un campo / una columna / un valor a …» | `add-a-field.md` |
| «agrega una pantalla para capturar …» y su entrada de menú | `capture-screen.md` |
| «adjuntar fotos, archivos, video, audio», «leer una báscula o un sensor» | `files-and-devices.md` |
| «cada … con sus …», «qué espera o está atrasado», «capturar muchos seguidos», «como árbol», «qué está cerca» | `screen-pieces.md` |
| una portada, el logo y los colores de la empresa, cómo se acomoda una ficha | `home-and-brand.md` |
| «ponla en producción», o tus cambios no se ven | `production.md` |
| «llénalo y yo lo reviso», «yo tomo la foto, pídemela», «pídele a Ana …», «llévame a …», «qué tengo en pantalla», «qué hiciste», «deshaz eso» | `with-the-person.md` |
| «muéstrame … como tablero / resumen / en colores» | `own-view.md` |
| «un botón, una etiqueta, un formulario por pasos, una lista larga, una pantalla vacía» | `ready-pieces.md` |
| «que esta pantalla se vea bien», antes de escribir un `View.tsx` o un CSS | `good-practices.md` |
| «muéstrame cifras / una gráfica / un reporte de …» | `reports.md` |
| «un tipo de gráfica que la base no trae» | `own-chart.md` |
| «mete este Excel / CSV en la app», «carga este archivo cada semana» | `load.md` |
| «lee nuestra otra base / sistema, en vivo» | `source.md` |
| «sácalo a Excel / CSV / PDF», «imprímelo» | `export.md` |
| «usa esta librería» (una que la base no trae) | `own-library.md` |
| «un campo que se vea o se edite distinto» | `own-field-type.md` |
| «que la IA pueda consultar / resumir …» | `ai-tool.md` |
| «que un paso lo resuelva la IA: decidir, clasificar, redactar, extraer, resumir, validar…» | `ai-step.md` |
| «hacer algo que solo el código puede: cambiar muchos registros con una regla, un cálculo, un ciclo largo, llamar a otro servicio de internet, algo cada hora o cada día, algo cada vez que se guarda un registro», un botón en una lista | `function.md` |
| «un formulario que alguien llena sin cuenta, un formulario de contacto para un sitio, un aviso de otro servicio (un webhook)» | `entry.md` |
| textos, traducciones, otros idiomas, de derecha a izquierda | `texts.md` |
| «quiero ver dónde anda mi gente», «guarda el recorrido de cada repartidor» | `tracking.md` |
| «cerrado, que nadie lo cambie», «aquí no se borra nada», «quién lo leyó o imprimió» | `kept-records.md` |
| quitar o renombrar algo que tiene datos | `data-loss.md` |
| «mi cuenta», «mis servidores», «abre este .villa», «mis respaldos», lo que solo hace la persona dueña | `operate-villapps.md` |
| qué pueden ver y hacer la IA o la página | `permissions.md` |
| otras personas, grupos, quién ve qué registros | `people.md` |
| «que otros usen la app por la red local o por internet» | `publish.md` |
| «vender esta app a negocios con licencia» | `licensed-system.md` |
| «agregar algo a un sistema comprado» | `own-layer.md` |
| «actualiza la plantilla» | `update-the-base.md` |
| algo se ve distinto en otra computadora | `webviews.md` |
| qué es abierto y qué no, quién escribió el código, qué sale de la máquina, qué cubre cada licencia | `what-this-is.md` |
| cómo encajan las piezas | `architecture.md` |
| cada propiedad de cada archivo, con su regla | `reference/index.md` |

## Una copia pelada de la plantilla

Si `app/` solo trae `package.json`, todavía no hay app (`npm run dev` y `npm run check` lo dicen). Una app empieza con
su ficha y su menú principal; agrega la primera pantalla con `capture-screen.md`.

```json file=app/app.json
{
  "$schema": "../base/schemas/app.schema.json",
  "kind": "app",
  "id": "my_app",
  "title": { "en": "My app", "es": "Mi app" },
  "language": "en",
  "api_version": "1.0",
  "home": "app.tasks"
}
```

El `id` de `app/app.json` es la identidad de la app: no lo cambies a mano: el motor rechaza la app y pide devolverlo. La persona lo cambia en «Detalles de la app», que renombra todo lo que VillApps guarda de la app. Después hay que hacer de nuevo la conexión de la IA con el id nuevo; si la app estaba compartida, hay que invitar otra vez a las personas y vincular otra vez los teléfonos.

```json file=app/menus/main.json
{
  "$schema": "../../base/schemas/menu.schema.json",
  "kind": "menu",
  "id": "app.main",
  "entries": [
    { "label": { "en": "Tasks", "es": "Tareas" }, "icon": "table", "screen": "app.tasks" }
  ]
}
```

- Cada id de átomo es `app.<nombre>`, y `<nombre>` es el nombre del archivo o de la carpeta (`app/screens/tasks/` es
  `app.tasks`). Los nombres van en minúsculas, dígitos y guiones bajos.
- `"$schema"` es opcional: le señala a un editor las reglas de `base/schemas/` para que revise el archivo mientras
  escribes.
- Las notas de esta app en particular para las IAs (su propósito, sus convenciones) van en `app/AGENTS.md`, que es de
  la app.
