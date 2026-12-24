# Registros guardados en una vista propia

Qué usa una vista propia de `@villapps/base` para mostrar un registro congelado, sus correcciones e imprimir. Es de
`kept-records.md`, donde una pantalla declara `keeping` (`freeze`, `delete: "retire"`, `retain`, `log`).

## En una vista propia

De `@villapps/base`:

- `getRecord` y las escrituras contestan con el registro y, solo si está congelado, `keeping` (`frozen_at`,
  `retain_until`) a su lado. `<FrozenNotice entry keeping />` dice por qué está bloqueado y
  `<Corrections entry recordId />` lista sus correcciones y deja agregar una (`entry` es el átomo de su pantalla).
- `keepingRule(error)` da la regla de un rechazo (`record_frozen`, `record_retired`, `record_kept_reference`,
  `read_log_unavailable`) o `null`.
- `usePrintRecords()` da `print(pantalla, ids)` (hasta 500 registros; se cambia en `limits.md`), `sheet`, que la vista pinta donde sea, `busy`,
  `error` y `notice`: le pide al motor lo que hay que imprimir, el motor lo anota, y lo que se imprime es lo que contestó.
  Una pantalla con `log: ["print"]` se imprime solo así. Muestra lo que no salió con `<EngineErrorNotice error />`, y
  `notice` (la persona cerró el cuadro) como aviso. La IA no puede imprimir.
- En la ventana de la app la impresión la abre la ventana, y además de ver pide `action:<pantalla>.export` (`export.md`):
  sin ese permiso `print` lo dice y no pide ni anota nada. No llames `window.print()`, que ahí no imprime. En un navegador
  (`npm run dev` fuera de VillApps) sí se usa, y basta con ver.
- Exportar cuenta como leer: en una pantalla con `log: ["read"]` cada registro del archivo deja su entrada.
- La hoja espera hasta 10 s a que sus celdas terminen. Un `Cell.tsx` propio que carga datos lleva el atributo
  `data-loading` en lo que pinta mientras carga, y si no pudo, lanza el error al pintarse: sale como «!», y la hoja y la
  pantalla dicen cuántos datos faltan.
