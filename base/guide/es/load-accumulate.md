# Una carga que acumula

Una carga que agrega filas nuevas y actualiza las que ya están por una llave, y deja lo que el archivo no menciona;
parte de `load.md`.

Una carga es `app/loads/<nombre>/load.json` (id `app.<nombre>`): lee una hoja de cálculo hacia la tabla de una pantalla
de captura; `from` es el encabezado del archivo y `to` el campo (`load.md`).

Esta **acumula**: una fila cuya `key` no está en la tabla entra; una cuya llave ya está actualiza los campos que la carga
nombra y deja los demás; lo que el archivo no menciona se queda. `key` (1 a 4 campos) es obligatoria y cada uno de sus
campos es el destino de una columna.

```json file=app/loads/visits_file/load.json
{
  "$schema": "../../../base/schemas/load.schema.json",
  "kind": "load",
  "id": "app.visits_file",
  "title": { "en": "Visits from a file", "es": "Visitas desde un archivo" },
  "source": { "file_pattern": "visits*.csv" },
  "format": { "csv": { "delimiter": ";", "encoding": "windows-1252" }, "number": { "decimal": ",", "thousands": "." } },
  "target": { "screen": "app.visits", "mode": "accumulate", "key": ["place", "visited_on"] },
  "columns": [
    { "from": "Place", "to": "place", "required": true },
    { "from": "Date", "to": "visited_on", "required": true, "formats": ["dd/mm/yyyy", "yyyy-mm-dd"] },
    { "from": "Cost", "to": "cost" },
    { "from": "Follow up", "to": "follow_up", "boolean": { "true_values": ["x"] } }
  ]
}
```

- Una fila con una celda vacía en su `key` siempre entra como nueva: haz `required` esas columnas. La prueba y la corrida
  dicen cuántas hay (`load_key_incomplete`). La excepción: si alguien borró a mano una fila con esa misma llave
  incompleta, la corrida las deja fuera y dice cuántas (`load_key_incomplete_omitted`).
- **Lo que una persona borró no vuelve.** Accumulate recuerda la llave de un registro borrado a mano y deja fuera esa fila
  (`omitted`) hasta que alguien capture esa llave otra vez.
