# El plano y su lote

Qué es el plano, cómo mostrarlo sin interrogar y el lote `write` completo: sus claves, su respuesta, un primer mapa
grande y la meta del proyecto. Es de `blueprint.md`.

## El mapa

La herramienta `blueprint` guarda lo que la persona te cuenta de su negocio como un mapa: áreas, los procesos de cada
área y las partes de cada proceso (ideas, funciones, pendientes), cada una con su estado. La persona lo ve dibujado en la
pantalla del motor «Tu proyecto» (el botón del mismo nombre en la barra lateral) y lo corrige ahí, y sus propias
palabras y las ideas que salieron de ellas están en «Tus ideas»; cualquier conversación, con cualquier IA, retoma el
proyecto desde ese mapa. Cómo va cada proceso lo ve en la pestaña «Avance» de «Tu proyecto»: si te lo pregunta,
respóndele en una línea y remítelo ahí. Solo la persona ve el mapa: tú lo lees y lo escribes con la herramienta, nunca
lo dibujas. Anotar no es construir: funciona en obra y en producción, y no cambia nada de la app.

**Muestra, no interrogues.** Lo que te cuente, anótalo antes de construir, como lo entendiste, en una sola llamada
`write`, y dile en una línea que lo vea en «Tu proyecto». No le recites el mapa ni le abras un cuestionario. Lo que no
entendiste va en la `duda` de la parte, no en el chat: lo contesta en el mapa.

Lee `pick-up.md` al empezar cada conversación: el resumen, el plano vacío, anotar lo hecho y la lectura con `view`.

## Un lote y sus referencias (`new`)

`write` lleva `message`, `changes` y, si hace falta, `attends` y `confirm`. La herramienta está atada a la app: no hay
nombre de proyecto que mandar.

- `message`: una línea de 1 a 120 letras, en el idioma de la persona, que dice qué anotaste. Es lo que muestra el
  historial.
- `changes`: cada uno lleva `kind` (`proyecto`, `area`, `proceso`, `parte` o `dicho`; `figura` y `linea` están en
  `blueprint-diagram.md`) y, salvo el proyecto, exactamente uno de `id` (ya existe) o `new` (se crea). Hasta 500 por
  lote.
- `new`: tu etiqueta, de 1 a 40 letras, única en el lote y sin forma de id. Los demás cambios del mismo lote la citan
  donde va un id (`area`, `proceso`, `madre` y las ligas), en cualquier orden. Solo vive en ese lote.
- Solo cambian las claves que mandas; `null` vacía una opcional; una lista (`participan`, `desencadena`, `toca`,
  `piezas`) se reemplaza entera.
- Todo o nada: si un cambio falla no se escribe nada y la respuesta nombra cada falla (`changes[2].titulo: …`) con
  `guide: "blueprint#<sección>"`, la sección que lo explica (`blueprint.md` lista en «Más» la página que tiene cada
  sección). Corrige solo eso y manda el lote completo otra vez.

Un lote mínimo:

```text
{"action":"write","message":"Noting the deposit idea",
 "changes":[
  {"kind":"dicho","new":"said","texto":"I want to charge a deposit when someone orders"},
  {"kind":"area","new":"counter","nombre":"Counter"},
  {"kind":"proceso","new":"order","nombre":"Take an order","area":"counter"},
  {"kind":"parte","new":"deposit","titulo":"Charge a deposit","proceso":"order","dicho":"said","dijo":"charge a deposit"}]}
```

Si sale bien responde `written: true`, `batch` (su número, que es también la versión nueva del plano), `ids` (cada
etiqueta `new` con su id nuevo) y `attended`. Guarda los ids: el lote siguiente cita por id (`ar-…`, `pr-…`, `pa-…`,
`di-…`).

**Un primer mapa grande se parte en lotes**: primero áreas y procesos con sus ligas; luego las partes, un lote por área
(unos 30 o 40 cambios cada uno), citando por id lo que crearon los lotes anteriores.

Los nombres, títulos y notas van en el idioma de la persona; las claves, los ids y los estados (`analisis`, …), como
están.

## El proyecto

El proyecto lleva una meta en una frase (hasta 140 letras). Su cambio no lleva `id` ni `new`, y `null` la borra:
`{"kind":"proyecto","meta":"Dejar de llevar los pedidos en papel"}`.
