# Agregar una pantalla de captura y su entrada de menú

«Agrega una pantalla para capturar visitas.» Dos archivos: la pantalla, y una entrada en el menú principal.

## 1. La pantalla

Una pantalla de captura es una carpeta `app/screens/<nombre>/` con un `screen.json`: su tabla, sus campos (en el orden
del formulario) y su lista. La base dibuja la lista y el formulario para crear y editar a partir de este archivo; no
hay código que escribir.

```json file=app/screens/visits/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.visits",
  "title": { "en": "Visits", "es": "Visitas" },
  "description": { "en": "Each visit to a place, with its cost.", "es": "Cada visita a un lugar, con su costo." },
  "table": "visits",
  "fields": [
    { "name": "place", "label": { "en": "Place", "es": "Lugar" }, "type": "text", "required": true, "max": 200 },
    { "name": "visited_on", "label": { "en": "Date", "es": "Fecha" }, "type": "date", "required": true },
    { "name": "cost", "label": { "en": "Cost", "es": "Costo" }, "type": "decimal", "decimals": 2, "min": 0 },
    { "name": "follow_up", "label": { "en": "Follow up", "es": "Dar seguimiento" }, "type": "boolean", "default": false },
    { "name": "task", "label": { "en": "Task", "es": "Tarea" }, "type": "relation", "relation": { "screen": "app.tasks", "display": ["title"] } }
  ],
  "list": {
    "columns": ["visited_on", "place", "cost", "follow_up"],
    "order": { "column": "visited_on", "dir": "desc" },
    "search": ["place"],
    "totals": ["cost"]
  },
  "suggested_grants": [
    {
      "group": "ai",
      "atom": "screen:app.visits",
      "effect": "grant",
      "note": { "en": "Lets your AI read and capture visits.", "es": "Deja que tu IA lea y capture visitas." }
    }
  ]
}
```

- `table` es una tabla nueva: el motor la crea. Una tabla es de una sola pantalla; nunca apuntes una segunda pantalla a
  la tabla que es de otra (regla `table_owned_by_other_screen`).
- `list.totals` suma campos enteros o decimales sobre todas las filas que cumplen la búsqueda y los filtros, no solo
  la página.
- `list.filter` (opcional) es un filtro fijo que siempre se aplica a la lista (`reference/common.md`, `filter`).
- `allows` (opcional) acota qué acciones de escritura ofrece la pantalla: `["create", "edit"]` le quita borrar a
  todos.
- Paneles de detalle, columnas traídas, pendientes, secuencias de captura, un panel propio y lo demás: `screen-pieces.md`.
- `suggested_grants` solo **sugiere**: el motor se lo muestra a la persona, que decide (`permissions.md`). Si la
  persona le concedió a la IA la app entera, la pantalla nueva ya queda cubierta.

## 2. Su entrada de menú

Agrega una entrada a `entries` en `app/menus/main.json`:

```json fragment=menu-entry
{ "label": { "en": "Visits", "es": "Visitas" }, "icon": "calendar", "screen": "app.visits" }
```

O agrupa varias pantallas bajo una entrada (un nivel):

```json fragment=menu-entry
{
  "label": { "en": "Field work", "es": "Trabajo de campo" },
  "icon": "folder",
  "items": [
    { "label": { "en": "Visits", "es": "Visitas" }, "screen": "app.visits" },
    { "label": { "en": "Tasks", "es": "Tareas" }, "screen": "app.tasks" }
  ]
}
```

Los íconos son un juego fijo (`reference/menu.md`). Los menús nunca se conceden: una entrada se ve solo cuando la IA
puede ver su pantalla, así que la entrada de una pantalla que la persona no le ha compartido a la IA queda oculta hasta
que lo haga.

La persona puede reducir el menú a una barra de íconos con el botón de arriba (la elección se recuerda por app; en una ventana angosta y dentro del celular el menú sigue igual). Una entrada sin `icon` muestra entonces sus iniciales: conviene darle un ícono a cada entrada.

Para llenar una pantalla desde un archivo de Excel o CSV, declara una carga (`load.md`).

Guarda los dos archivos: la pantalla y su entrada de menú aparecen en la app abierta sin reiniciar. Una pantalla que no
deba estar en el menú puede decir `"hidden": true` y se sigue alcanzando por su id.

## 3. Confirmar con rostro, huella o bloqueo del teléfono (opcional)

«Que nadie borre un pedido con el teléfono ajeno.» Agrega `biometrics` a la pantalla de captura con las escrituras
que piden confirmación: `create`, `edit`, `delete`.

```json fragment=biometrics
{ "confirm": ["delete"] }
```

- En un celular, la persona confirma con su rostro, su huella o el bloqueo del teléfono antes de esas escrituras de la
  pantalla. Sin confirmar, o en un teléfono sin bloqueo, no se escribe nada.
- La confirmación la hace el teléfono y no se guarda nada de ella; las demás formas de entrar a la app no cambian.

## Más

- `capture-screen-notices.md` — avisar a la gente cuando un registro se crea, se edita o se borra, recordatorios antes de
  una fecha y un aviso cuando un registro empieza a esperar (`notices`).
