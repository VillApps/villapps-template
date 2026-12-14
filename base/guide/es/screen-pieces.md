# Piezas de una pantalla de captura

«Muéstrame cada entrega con sus renglones.» «Dime qué está atrasado.» «Que pueda capturar cincuenta seguidos.» Una
pantalla de captura lo hace con claves de su `screen.json`; la base las dibuja y el motor aplica los permisos, las filas
y los campos de quien mira.

Esta pantalla de entregas usa todas las piezas. Toma solo las que te pidan.

```json file=app/screens/deliveries/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.deliveries",
  "title": { "en": "Deliveries", "es": "Entregas" },
  "table": "deliveries",
  "fields": [
    { "name": "client", "label": { "en": "Client", "es": "Cliente" }, "type": "relation", "relation": { "screen": "app.clients", "display": ["name"] }, "required": true },
    { "name": "barcode", "label": { "en": "Code", "es": "Código" }, "type": "code" },
    { "name": "status", "label": { "en": "Status", "es": "Estado" }, "type": "choice", "options": ["open", "delivered"], "default": "open" },
    { "name": "delivered", "label": { "en": "Delivered", "es": "Entregado" }, "type": "boolean", "default": false },
    { "name": "promised", "label": { "en": "Promised for", "es": "Prometido para" }, "type": "date", "expires": { "notice_days": 3 } },
    { "name": "address", "label": { "en": "Address", "es": "Dirección" }, "type": "location" },
    { "name": "notes", "label": { "en": "Notes", "es": "Notas" }, "type": "text", "max": 2000 },
    { "name": "part_of", "label": { "en": "Part of", "es": "Parte de" }, "type": "relation", "relation": { "screen": "app.deliveries", "display": ["barcode"] } },
    { "name": "photos", "label": { "en": "Photos", "es": "Fotos" }, "type": "photo", "max_count": 4 }
  ],
  "list": {
    "columns": ["client", "client_city", "status", "promised", "notes"],
    "order": { "column": "promised" },
    "search": ["barcode", "notes"],
    "hierarchy": "part_of",
    "wrap": ["notes"]
  },
  "joins": [
    { "via": "client", "columns": [{ "name": "client_city", "field": "city" }] }
  ],
  "details": [
    { "screen": "app.delivery_lines", "by": "delivery", "title": { "en": "Lines", "es": "Renglones" } }
  ],
  "details_position": "right",
  "pending": { "field": "promised", "due": true },
  "derive": {
    "when": "delivered",
    "screen": "app.visits",
    "title": { "en": "Log the visit?", "es": "¿Registrar la visita?" },
    "fields": [
      { "field": "place", "from": "barcode" },
      { "field": "visited_on", "from": "promised" },
      { "field": "follow_up", "value": true }
    ]
  },
  "capture": {
    "sequences": [
      { "id": "intake", "name": { "en": "New deliveries", "es": "Entregas nuevas" }, "steps": ["barcode", "photos"], "in_series": true, "keep": ["client"] }
    ],
    "update": [
      { "id": "deliver", "name": { "en": "Where it is", "es": "Dónde está" }, "steps": ["barcode", "address"], "at_end": "save" }
    ]
  },
  "panel": true
}
```

Necesita las tres pantallas que nombra. `app.visits` es la de `capture-screen.md`, que a su vez apunta a `app.tasks`, en
`add-a-field.md`; las otras dos:

```json file=app/screens/clients/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.clients",
  "title": { "en": "Clients", "es": "Clientes" },
  "table": "clients",
  "fields": [
    { "name": "name", "label": { "en": "Name", "es": "Nombre" }, "type": "text", "required": true, "max": 120 },
    { "name": "city", "label": { "en": "City", "es": "Ciudad" }, "type": "text", "max": 80 }
  ],
  "list": { "columns": ["name", "city"], "search": ["name"] }
}
```

```json file=app/screens/delivery_lines/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.delivery_lines",
  "title": { "en": "Delivery lines", "es": "Renglones de entrega" },
  "hidden": true,
  "table": "delivery_lines",
  "fields": [
    { "name": "delivery", "label": { "en": "Delivery", "es": "Entrega" }, "type": "relation", "relation": { "screen": "app.deliveries", "display": ["barcode"] }, "required": true },
    { "name": "product", "label": { "en": "Product", "es": "Producto" }, "type": "text", "required": true, "max": 120 },
    { "name": "amount", "label": { "en": "Amount", "es": "Importe" }, "type": "currency", "min": 0 }
  ],
  "list": { "columns": ["product", "amount"], "totals": ["amount"] }
}
```

## Cada pieza

| La persona pide… | Clave | Qué hace |
|---|---|---|
| «sus renglones abajo» | `details` (hasta 3), `details_position` | los registros de otra pantalla que apuntan a este por `by` (una relación, o un entero con el id); abrir uno abre su ficha, y Nuevo ya viene ligado. Un registro sin guardar no enseña ninguno |
| «la ciudad del cliente en la lista» | `joins` | columnas de solo lectura del registro al que apunta una `relation`; pon su `name` en `list.columns` |
| «qué me espera» | `pending` | su cuenta sale junto a la entrada del menú y en la portada; abrirla filtra la lista. Un campo y uno de `equals`, `greater_than`, `less_than` o `due`. Para que avise cuando un registro entra ahí, `notices.pending` (`capture-screen-notices.md`) |
| «al marcarlo, empieza el otro registro» | `derive` | cuando el booleano `when` pasa a verdadero al guardar, abre la ficha de otra pantalla llena con `fields`; la persona la guarda o la descarta |
| «unas cuentas mías bajo la lista» | `panel` | un `Panel.tsx` junto a `screen.json` |
| «escanear uno tras otro» | `capture` | un botón que corre varios campos seguidos |
| «como árbol» | `list.hierarchy` | sangra por el campo que apunta al padre, sobre la página a la vista |
| «el texto completo» | `list.wrap` | esas columnas se ven en varios renglones |
| «qué ya venció» | `expires` en un `date` | marcas y filtro de vigencia |
| «qué está cerca» | un campo `location` | «Cerca de…» en la lista, sin declarar nada |
| «acomodar la ficha» | `layout` | `home-and-brand.md` |

- Una pieza mal hecha en su propio archivo lo invalida y dice la regla (`npm run check`); una que deja de cuadrar porque
  cambió otro archivo se omite sola, y el resto de la pantalla sigue.
- Un campo o una pantalla que la persona le reserva a alguien se lleva las columnas, cuentas y detalles que lo usan.

## Pendientes

`due` es de una fecha con `expires` y cuenta lo vencido y lo que está por vencer. Para lo demás, un operador:

```json fragment=screen-part
{ "pending": { "field": "status", "equals": "open" } }
```

## Leerlas siendo una IA

`read` trae las columnas traídas como cualquier otra y acepta los mismos filtros:

```text
{ "screen": "app.deliveries", "filter": [{ "field": "promised", "op": "validity", "value": "attention" }] }
```

`validity` es `expired` (vencido), `expiring` (por vencer), `attention` (los dos) o `valid` (vigente). Con `near` (sin
`order`) llega primero lo más cercano, con `distances` en metros:

```text
{ "screen": "app.deliveries", "near": { "field": "address", "lat": 48.8566, "lng": 2.3522, "radius": { "value": 5, "unit": "km" } } }
```

## Más

- `screen-pieces-capture.md` — secuencias de captura (`capture`): qué campos pueden ser pasos, cómo termina una serie y
  qué conserva.
- `screen-pieces-panel.md` — un panel propio bajo la lista (`panel`): su `Panel.tsx`, lo que recibe y cómo actúa.
