# Secuencias de captura de una pantalla de captura

Un botón de la lista que captura varios campos seguidos («escanear uno tras otro»); parte de `screen-pieces.md`. Es la
clave `capture` del `screen.json` de la pantalla, con las listas `sequences` y `update` de
`{ id, name, steps, at_end, in_series, keep }`, como en la pantalla de entregas de esa página:

```json fragment=screen-part
{ "capture": { "sequences": [{ "id": "intake", "name": { "en": "New deliveries", "es": "Entregas nuevas" }, "steps": ["barcode", "photos"], "in_series": true, "keep": ["client"] }] } }
```

- `sequences` crea; `update` encuentra un registro por su primer paso (un `code` o `nfc`) y cambia los demás.
- Los pasos son campos de tipo `code`, `nfc`, `text`, `location`, `photo`, `video`, `audio`, `file`, `reading` o `scan`,
  hasta 8; un lector que teclea avanza solo, y un paso que esta computadora no captura (`reading`, `scan`) queda para la
  ficha. Hasta 3 secuencias entre las dos listas.
- `at_end`: `form` (si no se dice) enseña el registro antes de guardar; `save` lo guarda solo si es válido. `in_series`
  vuelve a empezar tras cada guardado; `keep` lleva esos campos al siguiente. Un campo de `keep` no puede ser un paso
  (regla `capture_keep_is_step`), y con `keep` la primera vuelta siempre termina en la ficha, también con `save`: ahí los
  llena la persona.
- Un código que ya está en la tabla se dice, con Abrir o Seguir; la serie no se corta.
