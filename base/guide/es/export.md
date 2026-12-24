# Exportar, imprimir y guardar PDF

«Lo quiero en Excel.» Nadie te pide código: la base ya trae los botones. Lo que haces tú es declarar qué consultas puede
exportar una pantalla tuya; lo que hace la **persona** es pulsar Exportar, si tiene el permiso.

## El permiso

Exportar es una acción propia, `action:app.tasks.export`, **aparte de ver**, y cubre también imprimir y guardar un PDF.

- El dueño y `admins` la tienen siempre, sobre lo que ven en la página de la app.
- Un grupo de personas la tiene solo si la persona concede esa acción en la pantalla Permisos del motor: conceder la app o
  la pantalla no la trae. Ningún archivo puede sugerirla: una sugerencia es solo para la IA.
- **La IA nunca exporta, imprime ni guarda un PDF**, se le conceda lo que se le conceda. No hay herramienta para eso. Si la
  persona te pide exportar algo, dile dónde está el botón.

Lo que sale nunca es más de lo que esa persona ve: el archivo lo escribe el motor con sus filas y sus columnas. Un campo
negado no viene, y un texto que parece fórmula sale como texto.

## Una lista

No hay que declarar nada. Toda pantalla de captura le muestra **Exportar** a quien puede: CSV o Excel con **todas** las
filas de la búsqueda, los filtros y el orden de ese momento (no una página), solo las columnas de la lista que ve y con sus
títulos, también las traídas de otra pantalla, y los archivos por su nombre; en árabe la hoja va de derecha a izquierda. Con cero filas el archivo lleva sus encabezados y la app lo dice. Desde la ventana de VillApps el archivo va a la
carpeta Descargas; en la ventana de **la app de otra persona**, un cuadro del sistema pregunta cada vez dónde guardarlo.

## Un reporte

Nombra en `exports`, en su `screen.json`, las consultas que pueden salir, como lo hace `app.task_report` en `reports.md`. La
base pone sola los botones:

- en el reporte: guardar como PDF, imprimir y, de sus indicadores, sus datos;
- en cada pieza: sus datos en CSV y Excel y, en una gráfica, su imagen PNG.

Una consulta que no está en `exports` se rechaza (`export_query_not_listed`). Un reporte sin `exports` igual imprime, guarda
PDF y da sus PNG. Una consulta sale **entera**, sin `max_rows` ni el tope de filas de una consulta; una pieza reservada o
con error no tiene qué exportar, ni la ofrece el menú del reporte; una gráfica que no se pudo dibujar, o que se está leyendo con
otros filtros, no tiene PNG. Una gráfica propia tiene PNG si dibuja un `<svg>` con `svgRef`
(`own-chart.md`).

## Una vista propia

Su pantalla también nombra las consultas en `exports` (lo hace `own-view.md`), y la vista pone el botón:

```tsx file=app/screens/risk_board/ExportTasks.tsx
import { ExportMenu, useExport, useT } from '@villapps/base'

export function ExportTasks({ status }: { status: string }) {
  const t = useT()
  const exp = useExport()
  // Without the permission, or if the screen does not name the query, the menu has nothing and is not drawn.
  const choices = exp.canExportQuery('app.tasks_by_risk')
    ? exp.formats.map((format) => ({
        key: format,
        label: t(`export.${format}`),
        run: () => exp.exportQuery('app.tasks_by_risk', { format, params: { status } }),
      }))
    : []
  return <ExportMenu label={t('export.title')} choices={choices} />
}
```

- `useExport(pantalla?)` da `ready`, `allowed`, `formats`, `canExportQuery(id)`, `canPrint`, `canSaveImages`, `error` y lo
  que pide: `exportQuery`, `exportList` (de una pantalla de captura: `useExport('app.tasks')`), `print`, `pdf` y
  `saveImage(svg, título)`. `ExportMenu` corre lo elegido y dice qué salió, o por qué no; por tu cuenta, atrapa el
  `ExportError` (su `rule` y su mensaje).
- El PDF vuelve a preguntarle al motor ya con el lugar elegido. Una exportación a la vez por persona y app (`export_busy`).
- **No armes archivos con las filas de un `useQuery`**: eso se salta el permiso de exportar de la persona, se corta en los
  topes de la consulta y deja las fórmulas sin proteger.
- PDF e imprimir son de la ventana de la app (`canPrint`): ahí siempre abren un cuadro del sistema, y la persona acepta. En
  un navegador (`npm run dev` fuera de VillApps) no se ofrecen. `window.print()` no los sustituye. En la app de otra persona
  no se guardan imágenes (`canSaveImages`).

## Cuando se rechaza

| Regla | Qué quiere decir |
|---|---|
| `denied` | al grupo le falta `action:<pantalla>.export`, o un campo o consulta que pidió: el error lo nombra |
| `export_query_not_listed` | agrega la consulta a `exports` de esa pantalla |
| `export_too_large` | pasa de `export_max_bytes` (64 MiB por omisión, `limits.md`): no se guarda nada |
| `export_excel_rows`, `export_excel_columns`, `export_excel_characters` | en Excel no cabe: CSV, o filtra |
| `export_timeout` | tardó más de `export_timeout_seconds` (60) o, en una consulta con fuente, de `query_timeout_ms`: filtra, o súbelo en `limits.md` |
| `export_busy` | ya hay una tuya en esa app, o varias a la vez: en un momento |
| `no_window`, `background`, `window_busy`, `cancelled` | pide la ventana de la app; o está en segundo plano, ocupada, o la persona cerró el cuadro |
