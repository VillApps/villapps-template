# Revisa tu trabajo

Antes de decirle a la persona que un cambio está hecho, revísalo en este orden.

## 1. `npm run check`

```sh
npm run check
```

Hace dos cosas y falla si falla cualquiera:

- **Los átomos**, con el `villapps-engine check` del propio motor: cada archivo de `app/` contra las reglas de
  `base/schemas/` y las reglas entre archivos (una entrada de menú que apunta a una pantalla que no existe, una
  relación a una pantalla que falta, un total sobre un campo que no es número…). Un renglón por problema:

  ```text
  my_app  error  app/screens/visits/screen.json  /list/totals/0  [totals_not_numeric]  …  (sigue la última versión válida)
  ```

  Eso es la app, la gravedad, el **archivo**, el **campo** dentro del archivo, la **regla** y el mensaje. Si el motor
  está corriendo para esta app, `check` le pregunta a él, así que también ve lo que necesita la base de datos (preparar
  el SQL de las consultas, cambios que angostan un tipo, quitar lo que tiene datos); si no, revisa la carpeta él mismo
  y lista lo que no pudo revisar.
- **El código**, con TypeScript (`tsc`): tus vistas y tipos de campo contra los tipos de `@villapps/base`.

También falla con una medida suelta (un relleno, separación, tamaño de letra, alto o radio que no es un nombre de la base) y da avisos por los textos largos de botones y menús: cómo leerlos y arreglarlos está en `good-practices-check.md`.

También lista, aparte y solo como avisos, los archivos de `base/` que difieren de la base como llegó
(`base/manifest.json`). Nunca hacen fallar a `check`; quieren decir que alguien editó la base (`do-not-touch.md`).

Si dice que no encuentra el programa del motor, dice dónde buscó: la persona instala el motor, o apunta
`VILLAPPS_ENGINE` a él. `npm run check -- --types-only` revisa solo el código.

## 2. Lo que hace la app con un archivo que no puede aceptar

No se cae nada. El motor se queda con la **última versión válida** de ese archivo y el resto de la app funciona; la
app abierta muestra un aviso de archivos con problemas con el mismo archivo, campo y regla, y que la app sigue con la
última versión válida. Un archivo que nunca tuvo una versión válida queda no disponible hasta que lo arregles. Arregla
el archivo y guarda: el aviso se va solo.

## 3. `npm test -- <pieza>`

```sh
npm test -- app/screens/risk_board
```

Corre solo las pruebas cuya ruta contiene ese texto, en segundos, contra un motor de mentira (sin base de datos). Una
vista tuya puede tener su propia prueba a su lado (`app/screens/<nombre>/View.test.tsx`); el modelo es
`base/example/app/screens/overview/View.test.tsx`, que abre la vista desde el menú, revisa lo que muestra y que se
actualiza sola cuando cambia una tabla. Una prueba tuya importa solo de `@villapps/base/testing` (`FakeEngine`,
`renderApp`, `atomEntry`) y de `@villapps/base`, nunca de otros archivos de `base/`. Al copiar el modelo a `app/`,
cambia su línea `describe.skipIf(…)` por un `describe(…)` a secas: esa línea hace que las pruebas del ejemplo corran solo
cuando lo que se prueba es el ejemplo, y en una copia saltaría la prueba sin decir nada. `npm test` solo corre todas las
pruebas.

Estas pruebas corren en jsdom, no en una vista web de verdad, así que no detectan cómo se ve ni cómo se acomoda la
página (CSS, desplazamiento, fuentes, controles nativos) ni lo que difiere entre las vistas web de cada sistema
(`webviews.md`): eso lo pruebas tú en tu ventana (sección 4).

## 4. Pruébalo tú, en tu ventana

Antes de decir que está hecho, no le pidas a la persona que lo mire: abre la app en tu propia ventana (la herramienta
`window` del motor, que la persona no ve), úsala, lee sus errores y su plano, pruébala en tamaño de celular y como las
personas que la van a usar, y corre `tests` para recorrer toda la app. Cómo se hace, paso a paso y con sus límites, lo
sirve la herramienta `guide` del motor en el tema `villapps/check-your-work`; esta página no lo repite.

Para que haya una app que abrir:

- Si la app ya está abierta, **no arranques nada**: los archivos guardados se ven solos en ella (los átomos por el
  motor, el código por el servidor de desarrollo).
- Si no está corriendo, `npm run dev` levanta el servidor de desarrollo y le pide al motor que abra esta app. La
  primera vez, la persona aprueba la app en la pantalla propia del motor.
- `npm run example` hace lo mismo con la app de ejemplo de la base (`base/example/`) y ofrece cargar sus datos de
  ejemplo (la persona confirma esa carga en la pantalla del motor). Léela como un modelo que funciona; nunca la edites
  para tu app.
- Si la carpeta de la app se mueve o se renombra, VillApps conserva los datos de la app. La persona le dice la carpeta
  nueva en «Detalles de la app», dentro de «Tus apps». Si corres `npm run dev` desde la carpeta nueva, VillApps abre
  esa pantalla con la carpeta nueva ya propuesta. VillApps nunca mueve la carpeta.
- El id de la app no se cambia a mano en `app/app.json`: el motor rechaza la app y pide devolverlo. La persona lo cambia
  en «Detalles de la app», que renombra todo lo que VillApps guarda de la app. Después hay que hacer de nuevo la
  conexión de la IA con el id nuevo; si la app estaba compartida, hay que invitar otra vez a las personas y vincular
  otra vez los teléfonos.
- Quitar la app lo hace la persona en «Detalles de la app» (con una copia `.villa` en Descargas o sin guardar nada), o
  lo aprueba en las aprobaciones cuando su IA lo preparó. La IA ve lo que se perdería al quitar y nunca quita por sí
  sola. La carpeta de la app no se toca; un `npm run dev` después la registra como app nueva, vacía.

Si estás conectado al motor de la app como herramienta, su herramienta `atoms` lista cada átomo con su estado
(`valid`, `using_last_valid`, `pending_change`, `unavailable`) y su herramienta `guide` sirve esta misma guía. Su
herramienta `loads` prueba una carga sin escribir nada (`load.md`) y su herramienta `sources` dice si una base externa está
conectada (`source.md`): una consulta con fuente solo se revisa allá, en su primer uso.

## Dile a la persona

Dile en palabras llanas qué cambió y dónde verlo («la lista de Tareas tiene una columna nueva, Riesgo»), y lo que la
esté esperando: un cambio por confirmar (`data-loss.md`), un permiso por conceder (`permissions.md`), una carga cuyos
conteos esperan su sí en la pantalla Cargas del motor (`load.md`) o una fuente por conectar en su pantalla Fuentes
(`source.md`). Una carga que espera no está hecha: no digas que los datos ya entraron.
