# Piezas hechas

La base trae cinco piezas ya dibujadas: un botón, una etiqueta (chip), una tarea por pasos, una lista larga y una
pantalla vacía. **Úsalas antes de escribir marcado o CSS propios.** Se ven bien en computadora y en celular, en claro y
en oscuro, en cualquier idioma, y `npm run check` no tiene nada que decir de ellas. Nunca necesitas una medida propia:
si vas a escribir un `padding`, un `height` o un `font-size`, detente y usa una pieza o una clase de la base.

Las cinco vienen de `@villapps/base`:

```text
import { Button, Chip, Steps, LongList, Empty } from '@villapps/base'
```

Dentro de una `View.tsx`, con sus textos leídos con `t()`, se ven así:

```text
<Empty title={t('files.none')} action={<Button kind="primary" onClick={attach}>{t('files.attach')}</Button>} />
<Chip selected={onlyOpen} onSelect={() => setOnlyOpen(!onlyOpen)}>{t('tasks.only_open')}</Chip>
<LongList items={tasks} rowKey={(task) => task.id} renderRow={(task) => task.title} label={t('tasks.list')} />
```

## Cuándo usar cada una

| La pantalla necesita… | Usa |
|---|---|
| una acción que la persona pulsa | `Button` |
| una etiqueta corta, una elección entre pocas, un filtro que se puede quitar | `Chip` |
| una tarea con varias partes, una a la vez | `Steps` |
| cientos o miles de filas | `LongList` |
| un lugar que todavía no tiene nada | `Empty` |

- **`Button`** acepta todo lo de un `<button>` normal (`onClick`, `disabled`, `type`…), menos `className` y `style`.
  `kind="primary"` es la acción que la persona vino a hacer: **uno por pantalla**. `kind="danger"` es para lo que borra o
  no se puede deshacer. Sin `kind` es un botón normal. `Steps` ya trae su propio botón principal (Siguiente,
  Terminar): en una pantalla con `Steps`, todos los demás botones son normales.
- **`Chip`** solo es una etiqueta. Con `onSelect` y `selected` es una opción que la persona enciende y apaga (un
  filtro). Con `onRemove` trae su propio botón «Quitar» (algo que eligió y puede retirar). Guarda lo seleccionado en el
  estado de la vista.
- **`Steps`** recibe `steps`, una lista de `{ title, content, canContinue }`, y `onFinish`. Muestra un paso a la vez con
  «Paso 2 de 3», Atrás, Siguiente y, en el último paso, Terminar. Con `canContinue: false` Siguiente (o Terminar) queda
  desactivado y dice por qué; omítelo cuando el paso siempre puede seguir. **Lo escrito en un paso sigue ahí cuando la
  persona vuelve atrás.** Guarda en el estado de la vista los valores que los pasos necesitan (para saber si un paso
  está completo y para usarlos en `onFinish`). Tras Terminar, el botón queda apagado para que nada se guarde dos veces; si guardar falla, muestra el error y vuelve a montar los pasos (una `key` nueva) para que la persona reintente.
- **`LongList`** recibe `items`, `rowKey` (una clave estable para cada elemento, como su id), `renderRow` (lo que
  muestra una fila) y `label` (su nombre para quien escucha la pantalla). Dibuja solo las filas a la vista, así que miles
  se desplazan con fluidez. **Una fila se dibuja de nuevo cuando cambia el objeto de su elemento o la vista se dibuja
  de nuevo con un `renderRow` nuevo** (así, una fila que muestra una selección de la vista sale bien). Para cambiar los
  datos de una fila, pon un objeto nuevo en su lugar (`{ ...item, done: true }`); cambiar un campo del mismo objeto no
  muestra nada. Nunca uses la posición como `rowKey`. Para una tabla de pocas filas, usa una tabla dentro de `<div className="table-wrap">`: `LongList` es para
  muchas.
- **`Empty`** recibe un `title` («Todavía no hay adjuntos.») y, si hay algo que hacer al respecto, una `action`, que es
  un `Button`.

## Reglas

- **Nada de `className`, `style` ni tamaño en una pieza.** No los acepta: el aspecto es de la base.
- **Los textos vienen de `app/messages`**, leídos con `t()` (`texts.md`). Nunca escribas un texto en la vista. Las
  palabras de las piezas («Paso 1 de 3», «Atrás», «Quitar») ya están en todos los idiomas.
- **Ninguna medida propia.** Para acomodar piezas usa las clases de la base: `field` (una etiqueta con su control),
  `control` (el campo o el selector), `list-tools` (una fila de botones o herramientas), `table-wrap` (una tabla que
  puede ser ancha) y `muted` (una nota). Más sobre ellas en `good-practices.md`.
- **Qué dicen las comprobaciones.** `npm run check` falla con una medida suelta en `app/` (`good-practices.md`,
  sección 3). `npm test` recorre cada vista propia y falla con dos botones principales a la vez, con una vista que se
  redibuja en reposo o con una que no monta: una pantalla hecha solo con piezas y clases pasa todo eso.

La pantalla de muestra de la base usa las cinco piezas juntas: `base/example/app/screens/sample/View.tsx`. Antes de
decir que la pantalla está lista: `check-your-work.md`.

## Más

- `ready-pieces-example.md` — una pantalla completa hecha solo con piezas: una entrega capturada por pasos, con sus
  textos y su prueba.
