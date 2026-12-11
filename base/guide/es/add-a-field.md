# Agregar un campo

«Agrega a las tareas un campo "riesgo" con tres valores.» Un archivo: la pantalla dueña de la tabla,
`app/screens/<pantalla>/screen.json`. Agrega el campo a `fields` (en el orden del formulario) y, para verlo en la lista,
su nombre a `list.columns`. Este es el archivo entero después del cambio; lo nuevo es el campo `risk` y la columna
`"risk"`:

```json file=app/screens/tasks/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.tasks",
  "title": { "en": "Tasks", "es": "Tareas" },
  "table": "tasks",
  "fields": [
    { "name": "title", "label": { "en": "Title", "es": "Título" }, "type": "text", "required": true, "max": 120 },
    { "name": "status", "label": { "en": "Status", "es": "Estado" }, "type": "choice", "options": ["open", "done"], "default": "open" },
    { "name": "risk", "label": { "en": "Risk", "es": "Riesgo" }, "type": "choice", "options": ["low", "medium", "high"] }
  ],
  "list": {
    "columns": ["id", "title", "status", "risk"],
    "order": { "column": "id", "dir": "desc" },
    "search": ["title"]
  }
}
```

Guárdalo. El motor agrega la columna a la tabla, los registros conservan sus datos (el campo nuevo queda vacío en
ellos) y la app que la persona tiene abierta muestra el campo en el formulario y la columna en la lista, sin reiniciar.

- Las opciones de un `choice` son los valores que se guardan y se muestran tal cual: escríbelas en el idioma de la
  persona (`["bajo", "medio", "alto"]` para alguien que habla español).
- Para mostrar el valor como color, ve `own-view.md` (un tablero propio) o `own-field-type.md` (una celda propia en
  todas las listas).
- `required` y `default` valen para los registros que se escriban de aquí en adelante; los que ya existen no se
  tocan. Un `default` tiene que pasar él mismo las reglas del campo.
- Mientras la persona te niegue un campo (el campo, su pantalla o la app), no puedes ponerle, cambiarle ni quitarle el
  `default`: la pantalla sigue con su versión anterior (regla `default_on_denied_field`) hasta que ella lo quite.
- Una lista tiene a lo más 8 columnas; `id`, `created_at`, `updated_at`, `created_by` y `updated_by` son columnas que
  el motor agrega a cada tabla y también se pueden listar, pero ningún campo puede usar esos nombres.

## Qué tipo usar

| Para… | Tipo | Sus reglas propias |
|---|---|---|
| palabras, nombres, notas | `text` | `max`, `pattern` |
| un valor de una lista corta y fija | `choice` | `options`, `default` |
| una cuenta | `integer` | `min`, `max` |
| una cantidad con decimales que no es dinero | `decimal` | `decimals`, `min`, `max` |
| dinero | `currency` | `min`, `max`; el símbolo es el de la app |
| un día; un día que vence | `date` | `expires` |
| un día y una hora | `datetime` | |
| sí o no | `boolean` | `default` |
| un registro, o varios, de otra pantalla | `relation`, `multi_relation` | `relation` |
| un código de barras o QR | `code` | `formats` |
| el número de una etiqueta que se acerca | `nfc` | `lock` (teléfono) |
| una dirección web | `link` | |
| un lugar | `location` | |
| fotos | `photo` | `max_mb`, `max_count` |
| un documento o una imagen | `file` | |
| una grabación | `video`, `audio` | `max_mb`, `max_seconds` |
| un escaneo 3D | `scan` | `mode`, `max_mb` |
| lo que mide un sensor del teléfono | `reading` | `measure` |
| lo que manda un aparato de esta computadora | `bluetooth`, `serial` | el aparato y su formato |

Los seis últimos renglones están en `files-and-devices.md`. Un valor que solo se ve distinto es un tipo de campo propio
sobre uno de estos (`own-field-type.md`).

## Los nueve tipos de campo comunes

Cada bloque es una entrada de `fields`. Solo se aceptan las reglas que aplican al tipo (el motor rechaza las demás y
dice cuál).

```json fragment=field
{ "name": "notes", "label": { "en": "Notes", "es": "Notas" }, "type": "text", "max": 2000 }
```

```json fragment=field
{ "name": "code", "label": { "en": "Code", "es": "Clave" }, "type": "text", "pattern": "^[A-Z]{3}-[0-9]{3}$" }
```

```json fragment=field
{ "name": "size", "label": { "en": "Size", "es": "Talla" }, "type": "choice", "options": ["S", "M", "L"], "default": "M" }
```

```json fragment=field
{ "name": "people", "label": { "en": "People", "es": "Personas" }, "type": "integer", "min": 1, "max": 50 }
```

```json fragment=field
{ "name": "amount", "label": { "en": "Amount", "es": "Monto" }, "type": "decimal", "decimals": 2, "min": 0 }
```

```json fragment=field
{ "name": "due", "label": { "en": "Due date", "es": "Para cuándo" }, "type": "date" }
```

```json fragment=field
{ "name": "remind_at", "label": { "en": "Remind at", "es": "Recordar a las" }, "type": "datetime" }
```

```json fragment=field
{ "name": "urgent", "label": { "en": "Urgent", "es": "Urgente" }, "type": "boolean", "default": false }
```

```json fragment=field
{ "name": "project", "label": { "en": "Project", "es": "Proyecto" }, "type": "relation", "relation": { "screen": "app.projects", "display": ["name"] } }
```

```json fragment=field
{ "name": "tags", "label": { "en": "Tags", "es": "Etiquetas" }, "type": "multi_relation", "relation": { "screen": "app.tags", "display": ["name"] } }
```

- Un decimal con más dígitos que `decimals` se rechaza; nunca se redondea.
- Una `relation` apunta a otra pantalla de captura; `display` nombra de 1 a 3 de sus campos, que se muestran como su
  etiqueta.
- Cada propiedad de un campo, con su regla: `reference/screen.md`.

## Dinero, códigos, lugares y días que vencen

```json fragment=field
{ "name": "price", "label": { "en": "Price", "es": "Precio" }, "type": "currency" }
```

```json fragment=field
{ "name": "barcode", "label": { "en": "Barcode", "es": "Código de barras" }, "type": "code", "formats": ["ean13", "upc_a"] }
```

```json fragment=field
{ "name": "manual", "label": { "en": "Manual", "es": "Manual" }, "type": "link" }
```

```json fragment=field
{ "name": "place", "label": { "en": "Place", "es": "Lugar" }, "type": "location" }
```

```json fragment=field
{ "name": "tag", "label": { "en": "Tag", "es": "Etiqueta" }, "type": "nfc" }
```

```json fragment=field
{ "name": "valid_until", "label": { "en": "Valid until", "es": "Vence el" }, "type": "date", "expires": { "notice_days": 15, "reject": true } }
```

- `currency` es texto exacto con 2 decimales. El símbolo y cuántos decimales se ven (0 o 2) salen
  de `currency` en `app/app.json`; sin él, `$`:

```json fragment=app-part
{ "currency": { "code": "EUR", "decimals": 2 } }
```

- `code` con `formats` acepta solo esas simbologías, con su dígito verificador; sin ella, cualquier texto. Un lector
  conectado escribe en el campo. `nfc` acepta hasta 130 bytes; un lector que teclea lo llena. Los dos conservan los
  ceros a la izquierda.
- `link` acepta solo `https://`. `location` es `latitud,longitud` (tecleada, o el «Usar donde estoy» de la persona); una
  lista con una ofrece sola «Cerca de…» (`screen-pieces.md`).
- La ficha de una `location` enseña su mapa, también en una secuencia de captura: tocarlo o arrastrar el marcador fija el
  punto (nada se guarda hasta guardar la ficha). No se declara nada. El fondo lo sirve un proveedor externo que ve la zona
  que se mira y la dirección IP, así que cada persona lo acepta antes. Tú no eliges el proveedor, no lees su llave ni lo
  apagas: lo hace el dueño, en una pantalla del motor (que la página puede pedir abrir con `openPanel("map")`).
- `expires` es de un `date`: la lista y la ficha dicen si está vencido, por vencer (`notice_days` antes, 30 si no se
  dice) o si es hoy, y la lista se filtra por eso. Con `reject`, un día que ya pasó no se guarda.
- Una lista no se filtra por `location`, `reading`, `bluetooth`, `serial` ni un tipo de archivo, ni se ordena por
  `location` ni un tipo de archivo.

## Cuando no aparece

Corre `npm run check`. Un archivo que el motor no puede aceptar no tumba la app: la app sigue con la última versión
válida de ese archivo y dice el archivo, el campo y la regla, en la app y en `npm run check` (`check-your-work.md`). Si
el campo sale como **reservado**, la persona no se lo comparte a la IA, ni por tanto a la página (`permissions.md`).

Cambiar el tipo de un campo por uno más angosto se rechaza (regla `type_change_narrows`): agrega un campo nuevo en su
lugar. Quitar o renombrar un campo que tiene datos: `data-loss.md`.
