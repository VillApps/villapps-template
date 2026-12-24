# Cómo lee una carga su archivo

Qué valores entran tal cual, qué declarar para los demás y los topes de un archivo; parte de `load.md`.

Una carga es `app/loads/<nombre>/load.json` (id `app.<nombre>`): lee una hoja de cálculo hacia la tabla de una pantalla
de captura; `from` es el encabezado del archivo y `to` el campo (`load.md`).

- **La lectura es estricta.** Sin un formato declarado solo entra lo que no es ambiguo: `1234.56`, `-500`, fechas ISO
  (`2026-03-04`), fechas nativas de Excel, palabras de sí y no. Lo demás rechaza su fila y dice qué declarar: `formats`
  (los patrones de fecha, en orden), `number` y `boolean`, para todo el archivo en `format` o para una columna en ella.
- Una celda vacía vacía su campo. Una opción se lee como está declarada; una relación, por el **id** del registro; un
  campo `multi_relation` no se puede cargar, ni uno con archivos (`attachment_person_only`: los adjunta la persona). Un
  campo de lugar, liga, código, NFC o aparato toma su texto, revisado como si se escribiera; una fecha pasada en un campo
  con `expires` entra (`reference/screen.md`). Los decimales de más se redondean con un aviso, nunca en una llave.
- `cleaning` deja fuera filas vacías y filas de totales antes que nada.
- Topes: 30 columnas y 200 000 filas después de la limpieza (los dos se cambian en `limits.md`), y 4 MiB por fila por cada
  30 columnas que la carga nombra. Cada
  propiedad, con su regla: `reference/load.md`.
