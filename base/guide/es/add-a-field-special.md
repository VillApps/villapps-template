# Dinero, códigos, lugares y días que vencen

Cada bloque es una entrada de `fields` de una pantalla de captura (`add-a-field.md`). Solo se aceptan las reglas que
aplican al tipo (el motor rechaza las demás y dice cuál).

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
