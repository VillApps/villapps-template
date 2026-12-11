# Buenas prácticas de pantallas

Léela antes de escribir un `View.tsx` o una hoja de estilos propios (`own-view.md`). La base se ve igual en todas las
apps porque cada medida tiene un nombre; una pantalla que usa los nombres, pocas palabras y una acción clara queda bien
sin trabajo extra, y `npm run check` y `npm test` te avisan cuando no. Quien pidió la pantalla puede no ser
programador: quiere algo que pueda usar de inmediato.

## 1. Compactas y con pocas palabras

- **Una pantalla de trabajo es compacta.** Listas, formularios y reportes muestran lo más posible sin desplazar: filas
  y controles bajos, poco aire. No agregues alto ni relleno para «que respire». La base fija sola el alto de los
  controles: 32px en computadora y 44px en táctil (`pointer: coarse`, el celular incluido). Usa
  `var(--control-height)` y queda bien en los dos.
- **Usa primero las piezas de la base** (`Button`, `Chip`, `Steps`, `LongList`, `Empty`: `ready-pieces.md`) y luego sus clases (`screen-header`, `list-tools`, `field`, `control`, `table-wrap`,
  `muted`, `primary`, `danger`); la app de ejemplo trae una pantalla de muestra que usa solo esas
  (`base/example/app/screens/sample/`).
- **Pocas palabras.** Un texto de botón o de menú lleva hasta 4 palabras («Guardar», «Agregar una línea», «Enviar a
  Ana»); una frase, hasta 20. Una idea por pantalla: si necesitas una segunda idea, es una segunda pantalla.
- **Los textos nunca se escriben en la vista.** Ponlos en `app/messages/<idioma>.json` y léelos con `t(...)`
  (`texts.md`): los límites cuentan las palabras de cada idioma.

## 2. Pasos

Cuando una tarea tiene varias partes (un pedido con cliente, líneas y pago), muestra **un paso a la vez**: usa la
pieza `Steps`. Dice dónde va la persona («Paso 2 de 3»), trae Atrás, Siguiente y Terminar, y su Siguiente / Terminar
es el único botón principal de la pantalla. Conserva lo escrito en un paso cuando la persona vuelve atrás. No armes los
pasos a mano: la pieza, sus propiedades y un ejemplo completo están en `ready-pieces.md`. El uso mínimo:

```tsx file=app/screens/new_order/View.tsx
import { useState } from 'react'
import { Steps, useT } from '@villapps/base'
import { Clock } from './Clock'

export default function NewOrder() {
  const t = useT()
  const [client, setClient] = useState('')
  const [saved, setSaved] = useState(false)

  const steps = [
    {
      title: t('new_order.client'),
      canContinue: client.trim() !== '',
      content: (
        <div className="field">
          <label htmlFor="new-order-client">{t('new_order.client_label')}</label>
          <input id="new-order-client" className="control" type="text" value={client} onChange={(e) => setClient(e.target.value)} />
        </div>
      ),
    },
    { title: t('new_order.payment'), content: <p>{t('new_order.payment_label')}</p> },
  ]

  return (
    <div className="new-order">
      <header className="screen-header">
        <h1>{t('new_order.title')}</h1>
        <Clock />
      </header>
      {saved ? <p role="status">{t('new_order.saved')}</p> : null}
      <Steps steps={steps} onFinish={() => setSaved(true)} />
    </div>
  )
}
```

```json fragment=messages
{
  "new_order.title": "New order",
  "new_order.client": "Client",
  "new_order.client_label": "Who is it for?",
  "new_order.payment": "Payment",
  "new_order.payment_label": "How do they pay?",
  "new_order.saved": "Order saved."
}
```

## 3. Medidas con nombre

Todo relleno, margen, separación, tamaño de letra, alto y radio sale de un nombre de la base (`:root` de
`base/ui/src/styles.css`). Los valores pueden cambiar en una versión posterior; los nombres se quedan.

| Nombre | Valor | Úsalo para |
|---|---|---|
| `--space-1` | 2px | una pizca de aire entre cosas pegadas |
| `--space-2` | 4px | dentro de un chip o una insignia pequeña |
| `--space-3` | 8px | la separación de siempre entre controles y dentro de una tarjeta |
| `--space-4` | 12px | entre campos y el relleno de un bloque |
| `--space-5` | 16px | entre secciones |
| `--space-6` | 24px | el margen alrededor de toda una pantalla |
| `--text-small` | 13px | notas, pistas, pies de tabla |
| `--text-body` | 15px | el texto de la pantalla |
| `--text-strong` | 14px | botones y rótulos |
| `--text-title` | 18px | el título de un bloque |
| `--text-display` | 28px | una cifra grande o el título de la pantalla |
| `--control-height` | 32px (44px en táctil) | el alto de un botón, campo o selector |
| `--row-pad` | 6px (12px en táctil) | el relleno vertical de una fila de lista o tabla |
| `--radius` | 2px | las esquinas de cualquier cosa |

**Lo que revisa `npm run check`**, en `app/**/*.css` y en los estilos de las vistas y el código de `app/`
(`style={{…}}`, un objeto de estilo guardado en una constante o con tipo `CSSProperties`): relleno, margen, separación,
`top`/`right`/`bottom`/`left`/`inset`, tamaño de letra, alto y radio. Ahí solo valen los nombres, `0`, porcentajes,
`auto`, los valores sin unidad y las unidades de la ventana (`vh`, `vw`; no para el tamaño de letra); dentro de
`calc()` un filo de 1 a 3px puede ir junto a un nombre. Una app no redefine los nombres de la base (`--space-3: 10px`
es un hallazgo). **Lo que queda libre:** anchos y columnas de rejilla, filos de 1 a 3px,
sombras y los cortes de `@media`.

Mal (`wrong`) y bien (`right`), en un `style` de una vista y en una hoja de estilos:

```text
style={{ padding: 8, fontSize: 14 }}              wrong
style={{ padding: 'var(--space-3)', fontSize: 'var(--text-strong)' }}   right

.board li { padding: 0.5rem 0.75rem; border-radius: 4px; }   wrong
.board li { padding: var(--space-3) var(--space-4); border-radius: var(--radius); }   right

.board { gap: 10px; }                              wrong: pick --space-3 (8) or --space-4 (12)
.board { width: 320px; border: 1px solid var(--border); }   right: widths and thin borders are free
```

**Una medida propia** se permite solo cuando ningún nombre sirve y puedes decir por qué. Escribe el motivo en la misma
línea, en un comentario: `/* own-measure: el logo mide 120px por diseño */` en CSS y `// own-measure: <motivo>` en una
vista. Sin motivo no vale. Pregúntate antes si un nombre sirve: casi siempre sirve uno.

## 4. Un solo botón principal, quieta en reposo

- **Un solo botón `primary` por pantalla**: la acción a la que la persona vino. Todo lo demás es un botón normal, y uno
  que destruye es `danger`.
- **Una pantalla en reposo no redibuja nada.** Un reloj, una cuenta regresiva o cualquier temporizador redibuja solo su
  pequeño componente, nunca la pantalla entera: guarda su estado en un hijo pequeño, como hace `Clock`, y nunca en la
  vista. No consultes los datos cada cierto tiempo: `useQuery` ya se actualiza solo (`own-view.md`).

```tsx file=app/screens/new_order/Clock.tsx
import { useEffect, useState } from 'react'

/** Its own state: only this small component redraws each second, not the screen that holds it. */
export function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <span className="muted">{now.toLocaleTimeString()}</span>
}
```

## 5. Qué dicen `check` y `test`

`npm run check` (`check-your-work.md`) falla con una medida suelta y da avisos por los textos largos (la salida sale en el idioma de la sesión; aquí, en inglés):

```text
app/screens/board/board.css:12  padding: 10px → var(--space-3) (or, if it really needs a measure of its own, write "/* own-measure: <reason> */" on that line)
app/messages/en.json: orders.button.save_all (en): 6 words, the limit is 4
```

- **Una línea de medida** dice archivo y línea, la propiedad y el valor, y el nombre que debes usar: cámbialo por ese
  nombre (o por el cercano que prefieras). Hace fallar a `check`.
- **Un texto largo** dice archivo, clave del mensaje, idioma y las palabras que trae frente al límite. Es un aviso, no
  un fallo: acórtalo y, si no se puede, dile a la persona por qué.
- **`npm test`** también barre solo cada vista propia de la app y nombra la pantalla que falla: «shows 2 primary buttons
  at once» (deja una) o «re-renders N elements per idle second» (un reloj o temporizador redibuja la pantalla entera:
  pasa su estado a un hijo pequeño) o «did not mount» (la vista falló: trae su error). Esos mensajes salen en inglés.

Si copias un ejemplo de esta guía, ya pasa todo esto.
