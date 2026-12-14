# El diagrama de un proceso

Cómo dibujar, leer y cambiar el diagrama de un proceso con figuras y líneas. Es de `blueprint.md`, que tiene el lote:
`figura` y `linea` son dos clases más de cambio de un `write`, cada una con su `id` o su etiqueta `new`.

## Figuras y líneas

Cada proceso lleva su diagrama: cómo se hace, dibujado con figuras y líneas. La persona lo ve en «Tu proyecto», lo
acomoda y lo corrige allí. **Al anotar o entender cómo funciona un proceso, dibújalo**; antes de cambiar uno, léelo
(`view` con su `process`).

Cuatro clases de figura (`clase`, que no cambia después):

- `persona`: quién hace o recibe algo (el cliente, quien atiende).
- `paso`: algo que se hace.
- `decision`: una pregunta con dos salidas («¿Hay lugar ese día?»).
- `fuente`: de dónde salen o a dónde van los datos (una hoja de cálculo); su `detalle` (hasta 40 letras) dice qué es.

`figura`: `proceso` (id o etiqueta `new`), `clase` y `nombre` (hasta 40 letras, una línea) son obligatorios al crearla;
`proceso` y `clase` solo se dan ahí. Un `paso` o una `decision` se ata a una parte de ese proceso con `parte` (`pa-…`),
y un `paso` a un subproceso directo con `subproceso` (`pr-…`), nunca a los dos: la figura toma el estado de lo que tiene
atado. Varias figuras pueden atarse a lo mismo y dos pueden llamarse igual.

`linea`: `de` y `a`, ids o etiquetas `new` de figuras del mismo proceso (solo al crearla), y `rotulo` (hasta 30 letras),
solo en una flecha. La pareja da la clase y VillApps la guarda siempre en el mismo sentido:

- `paso` o `decision` con `paso` o `decision`: flecha.
- `persona` con `paso` o `decision`: línea lisa (la persona es `de`).
- `paso` o `decision` con `fuente`: línea punteada (la fuente es `a`).
- Cualquier otra pareja, una figura consigo misma o una línea repetida se rechazan; dos flechas en sentidos contrarios,
  no.

«Desencadena» no se dibuja: sale de las ligas del proceso (`blueprint-map.md`). Una flecha le llega con `a` igual al id
`pr-…` del proceso desencadenado, que este proceso debe desencadenar; si deja de hacerlo, esas flechas se van solas.

```text
{"action":"write","message":"How an order is taken","changes":[
 {"kind":"figura","new":"f1","proceso":"pr-3k9d0a2b","clase":"persona","nombre":"Whoever takes the order"},
 {"kind":"figura","new":"f2","proceso":"pr-3k9d0a2b","clase":"paso","nombre":"Register the order","parte":"pa-7c1m4x9q"},
 {"kind":"figura","new":"f3","proceso":"pr-3k9d0a2b","clase":"decision","nombre":"Is there room that day?"},
 {"kind":"figura","new":"f4","proceso":"pr-3k9d0a2b","clase":"fuente","nombre":"Orders","detalle":"Spreadsheet"},
 {"kind":"linea","new":"l1","de":"f1","a":"f2"},
 {"kind":"linea","new":"l2","de":"f2","a":"f3"},
 {"kind":"linea","new":"l3","de":"f3","a":"f4"}]}
```

## Cambiarlo y leerlo

Para cambiar una figura mandas su `nombre`, `detalle`, `parte` y `subproceso`; de una línea, su `rotulo`. Para otra
clase u otros extremos, quítala y créala de nuevo: `{"kind":"figura","id":"fi-4w8q2n6c","remove":true}` se lleva sus
líneas; si una parte o un subproceso deja de ser del proceso, sus figuras quedan sin atar. Hasta 60 figuras y 120 líneas
por proceso. Nunca das una posición: el lugar de cada figura es del dueño, así que no quites ni rehagas lo que él
acomodó.

Todo o nada: el rechazo nombra `changes[i].de`, `.a`, `.parte`, `.subproceso`, `.rotulo`, `.detalle` o `.new` (el tope)
con la causa; corrige eso y manda el lote completo. Se lee con `view` y `process`: sus partes, luego sus `figuras` y sus
`lineas`, por páginas (`next_cursor`); la primera dice cuántas hay en `diagrama`.
