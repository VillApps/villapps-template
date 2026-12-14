# Lo que hace una corrida de una carga

Lo que una corrida garantiza, con los permisos de quién corre y qué ajustes ganan; parte de `load.md`.

Una corrida prueba el archivo y, cuando la pantalla destino deja crear, cambiar o borrar, espera como
`awaiting_confirmation` hasta que la persona la confirma en la pantalla Cargas del motor; tú no puedes confirmarla
(`load.md`).

- **Todo o nada, y las filas buenas entran.** Una sola transacción. Las malas quedan fuera, listadas con su fila, columna,
  valor y motivo. Un archivo sin filas, o con todas malas, no cambia nada (`load_file_empty`, `load_no_rows_entered`).
- **Lo congelado no se toca.** Una fila con la llave de un registro congelado se rechaza (`record_frozen`), y un replace
  que quitaría uno no entra.
- **Una corrida a la vez por pantalla**, contando la que espera. Mientras entra, los demás leen esa tabla pero no la
  escriben. Cada corrida queda guardada con quién, archivo, conteos y estado, y deja una entrada en la actividad. Una
  corrida hecha es un solo cambio guardado: un aviso, y una corrida de cada acción que escucha (`function-on-save.md`; `replace`
  es el evento `reload`). No se deshace registro por registro (`undo_call_unknown`).
- **Con los permisos de quién.** Quien la corre necesita la carga (`load:app.price_list`) concedida y, en la pantalla
  destino, crear y borrar (replace) o crear y editar (accumulate), ningún campo negado entre sus columnas y ninguna regla
  por fila en esa pantalla. `missing`, en `list`, dice qué te falta: pídeselo a la persona (`permissions.md`).
- **Los ajustes de esta máquina.** El dueño o un administrador puede corregir ahí cómo viene escrito su archivo
  (encabezados, hoja, formatos) sin tocar `load.json`, y probarlo antes de guardar. Esos ajustes ganan, solo en esa
  máquina.

Una vista propia puede hacer lo mismo con `useLoads()` y `useLoadRun()` de `@villapps/base`; la base ya trae la página de
Cargas, así que rara vez hace falta. `<PanelButton panel="loads">` le pide al motor abrir su pantalla, donde la persona
confirma.
