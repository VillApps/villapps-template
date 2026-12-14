# Cuando una carga se rechaza

Cada regla con la que se rechaza una carga, y su arreglo; parte de `load.md`.

Una carga es `app/loads/<nombre>/load.json`; `npm run check` revisa el archivo, y la herramienta `loads` del motor la
prueba (`preview`) y la corre (`run`) (`load.md`).

`npm run check` dice qué está mal en el archivo de la carga:

| Regla | Arreglo |
|---|---|
| `unknown_reference` | `target.screen` no existe |
| `load_target_not_capture` | el destino tiene vista propia: usa una pantalla de captura |
| `load_field_unknown`, `load_field_not_loadable` | `to` no es un campo de esa pantalla, o es un `multi_relation` |
| `load_column_repeated` | dos columnas van al mismo campo |
| `load_key_not_mapped` | un campo de `key` no tiene columna |
| `load_format_invalid` | el mismo carácter en `decimal` y `thousands`, una palabra en sí y en no, un delimitador o una codificación que no existe |
| `load_date_pattern_invalid` | un patrón de fecha necesita año, mes y día; `mm` es el mes y `mi` los minutos |

Una prueba contesta estas como error; una corrida, como el motivo (`reason`) de que no entró nada:

| Regla | Arreglo |
|---|---|
| `load_file_not_found` | ningún archivo de `app/data/` casa: corrige `file_pattern` o pide el archivo |
| `load_folder_too_large` | más de 10 000 archivos en `app/data/`: pídele a la persona que la despeje |
| `load_header_missing`, `load_no_header` | corrige `from` o `header_row`; el error lista los encabezados que trae |
| `load_sheet_not_found` | corrige `sheet`; el error lista las hojas |
| `load_single_column` | declara `format.csv.delimiter` |
| `load_encoding_mismatch`, `load_encoding_unknown` | declara `format.csv.encoding` |
| `load_stray_quote`, `load_unclosed_quote` | el archivo trae mal las comillas en esa fila: pídelo otra vez |
| `load_file_encrypted`, `load_file_corrupt`, `load_file_unsupported` | pídelo sin contraseña, guardado de nuevo como `.xlsx` o `.csv` |
| `load_file_too_large`, `load_too_many_rows`, `load_reader_died`, `load_reader_timeout` | es demasiado grande para leerse: parte el archivo |
| `load_key_not_unique` | dos registros ya comparten esa llave: elige otra o pide a la persona que los corrija |
| `record_referenced` | replace quitaría registros a los que otros apuntan: acumula |
| `record_frozen`, `record_kept_reference` | replace quitaría registros congelados, o a los que apunta uno congelado o retirado: acumula |
| `read_log_unavailable` | la bitácora no se pudo escribir: no entró nada, inténtalo más tarde |
| `load_table_busy`, `load_file_changed`, `load_reader_busy`, `load_counts_changed` | córrela otra vez |
| `load_run_in_progress` | otra corrida de esa pantalla está en curso o espera a la persona |
| `denied`, `load_row_scope` | falta un permiso: el error lo nombra |

Los motivos comunes de una fila: `number_not_declared` y `number_ambiguous` (declara `number`), `date_not_declared` y
`date_mismatch` (declara `formats`), `not_a_boolean` (declara `boolean`), `one_of` (no es una opción del campo),
`required`, `load_key_rounded` (una llave con más decimales que su campo), `load_row_too_large` (más de 4 MiB en sus
columnas) y `load_fields_mismatch` (la fila trae más o menos celdas que los encabezados).
