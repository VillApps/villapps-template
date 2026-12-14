# El plano del proyecto

Cómo anotar con la herramienta `blueprint` lo que la persona te cuenta y lo que construyes, para que cualquier
conversación, con cualquier IA, retome el proyecto. La persona lo ve en «Tu proyecto» y lo corrige ahí. Anotar no
construye nada.

<a id="pick-up"></a>
## Al empezar y tras cada cambio

1. **Al empezar**, llama a `blueprint` con `action: "summary"`; `pick-up.md` dice qué trae.
2. **Tras cada cambio**, y antes de cerrar una pieza, manda un lote `write` que anote lo hecho y lo que sigue:

```text
{"action":"write","message":"Orders screen installed; next, the deposit",
 "changes":[
  {"kind":"parte","id":"pa-1q2w3e4r","estado":"probando","piezas":[{"clase":"pantalla","id":"app.orders"}]},
  {"kind":"parte","new":"deposit","titulo":"Charge a deposit","proceso":"pr-3k9d0a2b"}]}
```

<a id="batch"></a>
- `message`: una línea de 1 a 120 letras, en el idioma de la persona. Cada cambio lleva `kind` (`proyecto`, `area`,
  `proceso`, `parte`, `dicho`, `figura` o `linea`) y, salvo `proyecto`, exactamente uno de `id` (ya existe) o `new` (se
  crea). Solo cambian las claves que mandas.
- **`new` es tu etiqueta** (de 1 a 40 letras, única en el lote y sin forma de id): los demás cambios del mismo lote la
  citan donde va un id. Solo vive en ese lote; el siguiente cita el id que le dio la respuesta.
- Todo o nada: un rechazo nombra `changes[i].<campo>` y `guide: "blueprint#<sección>"`. La sección está abajo o en la
  página que nombra su línea en «Más». Corrige solo eso y manda el lote completo otra vez.

<a id="pieces"></a>
## Piezas que realizan una parte

`piezas` nombra los átomos de la app que realizan una parte: así quien retome el proyecto sabe qué pieza es de qué idea.

- `clase`: `pantalla`, `ingesta` (una carga) o `modulo` (cualquier otro átomo: una consulta, un menú, una herramienta,
  una acción con código, un tipo de campo, un paso de IA, una fuente, una entrada). Un campo o una acción de una
  pantalla no son piezas.
- `id`: **el id entero del átomo, como lo dice el `id` de su archivo**: `app.orders`, nunca `orders`.
- **Solo un átomo que el motor ya tiene**: escribe su archivo, comprueba que `atoms` lo lista y solo entonces nómbralo.
  Un átomo que solo está planeado no va en `piezas`: anótalo como parte.
- Hasta 20 por parte. La lista se reemplaza entera: manda las que tenía más la nueva. Una que ya estaba no se vuelve a
  revisar, así que una que se quite después se queda y no bloquea nada.

Bien: `{"clase":"pantalla","id":"app.orders"}`, `{"clase":"modulo","id":"app.late_orders"}`. Mal:
`{"clase":"pantalla","id":"orders"}` se rechaza en `changes[0].piezas[0]` con «la pieza «pantalla:orders» no está
instalada: nómbrala solo cuando exista». El resumen trae en `piezas_sin_parte` lo instalado que ninguna parte nombra.

## Más

- <a id="project"></a>`blueprint-batch.md` — el mapa, mostrar sin interrogar, la respuesta, un primer mapa grande y la meta.
- <a id="areas"></a><a id="processes"></a><a id="parts"></a>`blueprint-map.md` — campos y ligas de áreas, procesos
  y partes.
- <a id="said"></a>`blueprint-said.md` — anotar lo que dijo la persona y el trozo del que salió cada idea.
- <a id="states"></a>`blueprint-states.md` — los estados de una parte y de un proceso, y el sí de la persona a «funcionando».
- <a id="diagram"></a>`blueprint-diagram.md` — dibujar el diagrama de un proceso.
- <a id="corrections"></a>`blueprint-corrections.md` — las dudas y las correcciones del dueño.
- <a id="history"></a>`blueprint-history.md` — qué cambió, cuándo y quién.
