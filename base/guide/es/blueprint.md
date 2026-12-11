# El plano del proyecto

La herramienta `blueprint` guarda lo que la persona te cuenta de su negocio como un mapa: áreas, los procesos de cada
área y las partes de cada proceso (ideas, funciones, pendientes), cada una con su estado. La persona lo ve dibujado en la
pantalla del motor «Tu proyecto» (el botón del mismo nombre en la barra lateral) y lo corrige ahí, y sus propias palabras y las ideas que salieron de ellas están en «Tus ideas»; cualquier conversación,
con cualquier IA, retoma el proyecto desde ese mapa. Cómo va cada proceso lo ve en la pestaña «Avance» de «Tu proyecto»: si te lo pregunta, respóndele en una línea y remítelo ahí. Solo la persona ve el mapa: tú lo lees y lo escribes con la
herramienta, nunca lo dibujas. Anotar no es construir: funciona en obra y en producción, y no cambia nada de la app.

**Muestra, no interrogues.** Lo que te cuente, anótalo antes de construir, como lo entendiste, en una sola llamada
`write`, y dile en una línea que lo vea en «Tu proyecto». No le recites el mapa ni le abras un cuestionario. Lo que no
entendiste va en la `duda` de la parte, no en el chat: lo contesta en el mapa.

<a id="pick-up"></a>
## Retomar el proyecto

Lee `pick-up.md` al empezar cada conversación: el resumen, el plano vacío, anotar lo hecho y la lectura con `view`.
Esta página es la referencia del lote.

- **Al anotar o entender cómo funciona un proceso, dibuja su diagrama** (cambios `figura` y `linea`, ver El diagrama de un proceso), y léelo con `view` antes de cambiarlo.

<a id="batch"></a>
## Un lote y sus referencias (`new`)

`write` lleva `message`, `changes` y, si hace falta, `attends` y `confirm`. La herramienta está atada a la app: no hay
nombre de proyecto que mandar.

- `message`: una línea de 1 a 120 letras, en el idioma de la persona, que dice qué anotaste. Es lo que muestra el historial.
- `changes`: cada uno lleva `kind` (`proyecto`, `area`, `proceso`, `parte` o `dicho`) y, salvo el proyecto, exactamente uno de `id`
  (ya existe) o `new` (se crea). Hasta 500 por lote.
- `new`: tu etiqueta, de 1 a 40 letras, única en el lote y sin forma de id. Los demás cambios del mismo lote la citan donde
  va un id (`area`, `proceso`, `madre` y las ligas), en cualquier orden. Solo vive en ese lote.
- Solo cambian las claves que mandas; `null` vacía una opcional; una lista (`participan`, `desencadena`, `toca`,
  `piezas`) se reemplaza entera.
- Todo o nada: si un cambio falla no se escribe nada y la respuesta nombra cada falla (`changes[2].titulo: …`) con
  `guide: "blueprint#<sección>"`, la sección de esta página que lo explica. Corrige solo eso y manda el lote completo
  otra vez.

Un lote mínimo:

```text
{"action":"write","message":"Noting the deposit idea",
 "changes":[
  {"kind":"dicho","new":"said","texto":"I want to charge a deposit when someone orders"},
  {"kind":"area","new":"counter","nombre":"Counter"},
  {"kind":"proceso","new":"order","nombre":"Take an order","area":"counter"},
  {"kind":"parte","new":"deposit","titulo":"Charge a deposit","proceso":"order","dicho":"said","dijo":"charge a deposit"}]}
```

Si sale bien responde `written: true`, `batch` (su número, que es también la versión nueva del plano), `ids` (cada etiqueta
`new` con su id nuevo) y `attended`. Guarda los ids: el lote siguiente cita por id (`ar-…`, `pr-…`, `pa-…`, `di-…`).

**Un primer mapa grande se parte en lotes**: primero áreas y procesos con sus ligas; luego las partes, un lote por área
(unos 30 o 40 cambios cada uno), citando por id lo que crearon los lotes anteriores.

Los nombres, títulos y notas van en el idioma de la persona; las claves, los ids y los estados (`analisis`, …), como están.

<a id="project"></a>
## El proyecto

El proyecto lleva una meta en una frase (hasta 140 letras). Su cambio no lleva `id` ni `new`, y `null` la borra:
`{"kind":"proyecto","meta":"Dejar de llevar los pedidos en papel"}`.

<a id="areas"></a>
## Áreas

Un área agrupa los procesos de una parte del negocio, por quién hace el trabajo o dónde (Mostrador, Cocina), no por
sistemas. Pocas áreas.

- `nombre`: hasta 40 letras, una línea. Obligatorio al crearla.
- `gente`: las personas o puestos que trabajan ahí, como la persona los nombra (hasta 12, de hasta 40 letras cada uno).
- `orden`: entero de 0 a 100000; sin él, va al final.

Quitar un área: su cambio va solo, sin otras claves, y el área debe quedar sin procesos al terminar el lote (muévelos antes,
en el mismo lote): `{"kind":"area","id":"ar-7h2k9m4q","remove":true}`.

Nada más se borra: lo que ya no va se suspende o se rechaza (sección Estados).

<a id="processes"></a>
## Procesos

Un proceso es algo que se hace en el negocio de principio a fin: tomar un pedido, planear qué hornear, cobrar el anticipo.
Nómbralo con un verbo, como lo diría la persona. Lo que tiene su propio quehacer es otro proceso, ligado al que toca, no
una parte de él.

- `nombre`: hasta 40 letras, una línea. Obligatorio al crearlo.
- `area`: el área donde vive (id o etiqueta `new`). Obligatoria al crearlo.
- `meta`: para qué sirve, una frase de hasta 140 letras.
- `participan`: quién interviene (hasta 12 personas o puestos).
- `antes`: cómo se hacía antes de la app, con sus palabras (hasta 280).
- `cambia_segun_caso`: `true` si no es igual cada vez; el mapa lo marca.
- `categoria`: etiqueta libre y opcional (hasta 40).
- `orden`: entero de 0 a 100000; sin él, va al final de su área.
- `desencadena`, `parte_de` y `alternativa_a`: ligas entre procesos, abajo.

Su estado no se anota: se deriva de sus partes y de sus subprocesos directos (sección Estados). Para cambiar uno que ya
existe, manda su `id` y solo lo que cambia.

```text
{"kind":"proceso","id":"pr-3k9d0a2b","antes":"Orders were written in a notebook","categoria":null}
```

**Ligas entre procesos**, cada una con el id o la etiqueta `new` de otro proceso del lote:

- `desencadena`: la lista de procesos que este pone en marcha («Tomar un pedido» desencadena «Planear qué hornear»). Sin
  repetidos y nunca el propio proceso.
- `parte_de`: es un subproceso de otro (cobrar el anticipo es parte de tomar un pedido). Una sola, sin ciclos; `null` lo
  vuelve independiente.
- `alternativa_a`: se hace uno u otro (el pedido por mensaje es alternativa al pedido en mostrador). Anótala en uno de los
  dos. Nunca el propio proceso.

Las listas se reemplazan enteras: para agregar a `desencadena`, manda la lista completa con la nueva; `[]` la vacía. Un
rechazo nombra el elemento (`changes[4].desencadena[1]`).

<a id="parts"></a>
## Partes

Una parte es una idea, una función o un pendiente dentro de un proceso: lo que se va a construir o decidir. Una por idea;
si la persona mezcla varias en una frase, sepáralas.

- `titulo`: hasta 40 letras, una línea. Obligatorio al crearla.
- `para_que`: para qué la quiere, una frase de hasta 140.
- `lista_cuando`: cuándo queda lista, una frase de hasta 140.
- `proceso`: su proceso (id o etiqueta). Si no sabes cuál, omítelo: queda «sin acomodar» y la persona la ve aparte (se
  leen con `view` y `process: "sin_acomodar"`; cuando sepas su proceso, anótalo con el `id` de la parte).
- `madre`: otra parte de la que esta es un paso. Sin ciclos.
- `toca`: otros procesos que también afecta (hasta 10, sin el suyo).
- `duda`: lo que no entendiste, una línea de hasta 140 letras: `"duda":"¿Cuántos pedidos caben en una hora?"`. El mapa la
  marca y la persona la contesta cuando quiera. Si te lo aclara, anota lo aprendido y pon `"duda":null`.
- `dicho` y `dijo`: lo que dijo la persona y de dónde salió esta idea (ver «Lo que dijo la persona»). `dicho` es una clave
  del cambio, no un campo de la parte; `dijo` es el trozo literal de su texto, letra por letra (hasta 600 caracteres).
- `piezas`, `estado` y `razon`: sus secciones.
- `orden`: entero de 0 a 100000; sin él, va al final de su proceso.

Una parte nueva nace en `analisis`.

```text
{"kind":"parte","new":"dates","titulo":"See which dates are full","proceso":"pr-3k9d0a2b","duda":"How many fit per hour?"}
```

<a id="said"></a>
## Lo que dijo la persona

Un `dicho` es el mensaje de la persona, entero y tal cual, con la fecha en que lo anotas. De él salen las ideas: cada
parte lleva en `dijo` su trozo, copiado letra por letra del texto del `dicho`, así la persona ve en «Tus ideas» sus
palabras señaladas y dónde acomodaste cada una. No es una herramienta nueva: es un cambio `dicho` más en el mismo lote.

- `texto`: el mensaje completo, sin resumir ni corregir, con sus saltos de línea (hasta 4 000 letras). Obligatorio al
  crearlo. Un `dicho` no lleva `remove`.
- `dicho` (de la parte): la etiqueta `new` del `dicho` del lote o su id (`di-…`); `null` la desliga de él. La fecha, el
  orden y la lista de ideas los pone el motor: nunca los mandes.
- `dijo` (de la parte): un trozo que aparezca tal cual en el `texto` de su `dicho`, con las mismas letras, mayúsculas,
  signos y espacios. Cada idea, su propio trozo: dos ideas no pueden quedarse con las mismas palabras.

Un lote mínimo:

```text
{"action":"write","message":"The weddings","changes":[
 {"kind":"dicho","new":"d1","texto":"for weddings I want something special, with a tasting first"},
 {"kind":"parte","new":"p1","titulo":"Tasting for weddings","proceso":"pr-3k9d0a2b","dicho":"d1","dijo":"with a tasting first"}]}
```

Todo o nada, y el rechazo nombra el campo:

- `changes[i].dijo`: el trozo no aparece literal en el `texto` (o la parte quedó ligada sin `dijo`), o se encima con el de
  otra idea. Copia el trozo exacto del mensaje, o elige otro fragmento para una de las dos.
- `changes[i].dicho`: una parte nueva con `dijo` y sin `dicho`; o más de 40 ideas en un `dicho`.
- `changes[i].texto`: un `dicho` nuevo sin ninguna idea, o un `texto` editado que deja un trozo sin aparecer (corrige
  también su `dijo` en el mismo lote).

Anota solo un `dicho` del que sale al menos una idea; si el mensaje no trae nada que anotar, no lo anotes. Un mensaje de
más de 4 000 letras va en cambios `dicho` seguidos, en su orden, cada uno con sus ideas. Nunca resumas ni corrijas el
texto: es lo que la persona dijo. Una parte que ya existe también se liga a un `dicho` nuevo (su `id` y `dicho`), con su
`dijo` literal en ese texto.

Un mensaje entero como `dicho` y cada fragmento en el `dijo` de su parte, con `"dicho":"d1"`:

```text
{"action":"write","message":"First map","changes":[
 {"kind":"area","new":"counter","nombre":"Counter"},
 {"kind":"area","new":"kitchen","nombre":"Kitchen"},
 {"kind":"proceso","new":"take","nombre":"Take an order","area":"counter"},
 {"kind":"proceso","new":"bake","nombre":"Plan what to bake","area":"kitchen"},
 {"kind":"dicho","new":"d1","texto":"I want orders to stop getting lost, sometimes we book two for the same hour, and the kitchen to know what to bake without asking me, and customers ordering by message"},
 {"kind":"parte","new":"p1","titulo":"Register an order","proceso":"take","dicho":"d1","dijo":"I want orders to stop getting lost"},
 {"kind":"parte","new":"p2","titulo":"See which dates are full","proceso":"take","dicho":"d1","dijo":"sometimes we book two for the same hour","duda":"How many fit per hour?"},
 {"kind":"parte","new":"p3","titulo":"What to bake","proceso":"bake","dicho":"d1","dijo":"the kitchen to know what to bake without asking me"},
 {"kind":"parte","new":"p4","titulo":"Orders by message","dicho":"d1","dijo":"customers ordering by message"}]}
```

<a id="states"></a>
## Estados

Una parte camina por cinco estados, en este orden:

- `analisis`: se está entendiendo (así nace).
- `acordado`: la persona dijo que sí a lo que se hará.
- `construyendo`: estás declarando sus pantallas, ingestas o módulos.
- `probando`: ya está instalada y la persona la prueba.
- `funcionando`: la persona dice que ya le sirve.

Fuera del camino: `suspendido` (para después) y `rechazado` (no va). Los dos exigen `razon`, una línea de hasta 140; volver a
un estado del camino los quita, y `razon` con un estado del camino se rechaza.

```text
{"kind":"parte","id":"pa-5t6y7u8i","estado":"suspendido","razon":"Orders first"}
```

**«Funcionando» lo dice la persona.** Un lote que pasa una parte a `funcionando` sin `confirm` no escribe nada, ni lo demás
del lote, y responde `needs_yes` (ids y títulos), `confirm` (un sello) y `how`. Por eso: anota primero todo lo demás; luego
pregúntale con esos títulos y, con su sí, manda ese paso solo, en su propia llamada, con `confirm` igual al valor de la
respuesta. Si algo cambió mientras tanto, no se aplica nada y vuelve un resumen nuevo con `seal_mismatch: true`.

Un proceso va en el estado más atrasado de sus partes y de sus subprocesos directos (cada uno cuenta como una parte más) que
ya salieron de `analisis`; en `analisis` si ninguno salió; suspendidos y rechazados no cuentan. Solo se anota un proceso
entero fuera del camino: `estado` `suspendido` o `rechazado` con su `razon`; `estado: null` lo devuelve al de sus partes.

<a id="pieces"></a>
## Piezas que realizan una parte

Cuando instalas una pantalla, una ingesta o un módulo para una parte, nómbralo en `piezas` de esa parte: así quien retome
el proyecto sabe qué pieza es de qué idea.

```text
{"kind":"parte","id":"pa-1q2w3e4r","estado":"probando","piezas":[{"clase":"pantalla","id":"orders"}]}
```

- `clase`: `pantalla`, `ingesta` (una carga) o `modulo` (cualquier otro átomo); `id`: el de la pieza en la app. Hasta 20 por
  parte.
- Solo se agregan piezas ya instaladas: anótala después de instalarla. Una que se quite después se queda en la lista y no
  bloquea nada.
- La lista se reemplaza entera: manda las que tenía más la nueva.

El resumen trae `piezas_sin_parte`: lo instalado que ninguna parte nombra.

<a id="diagram"></a>
## El diagrama de un proceso

Cada proceso lleva su diagrama: cómo se hace, dibujado con figuras y líneas. La persona lo ve en «Tu proyecto», lo
acomoda y lo corrige allí. Al anotar o entender cómo funciona un proceso, dibújalo; antes de cambiar uno, léelo (`view`
con su `process`). Son dos clases más de cambio del mismo lote: `figura` y `linea`.

Cuatro clases de figura (`clase`, que no cambia después):

- `persona`: quién hace o recibe algo (el cliente, quien atiende).
- `paso`: algo que se hace.
- `decision`: una pregunta con dos salidas («¿Hay lugar ese día?»).
- `fuente`: de dónde salen o a dónde van los datos (una hoja de cálculo); su `detalle` (hasta 40 letras) dice qué es.

`figura`: `proceso` (id o etiqueta `new`), `clase` y `nombre` (hasta 40 letras, una línea) son obligatorios al crearla;
`proceso` y `clase` solo se dan ahí. Un `paso` o una `decision` se ata a una parte de ese proceso con `parte` (`pa-…`), y
un `paso` a un subproceso directo con `subproceso` (`pr-…`), nunca a los dos: la figura toma el estado de lo que tiene
atado. Varias figuras pueden atarse a lo mismo y dos pueden llamarse igual.

`linea`: `de` y `a`, ids o etiquetas `new` de figuras del mismo proceso (solo al crearla), y `rotulo` (hasta 30 letras),
solo en una flecha. La pareja da la clase y VillApps la guarda siempre en el mismo sentido:

- `paso` o `decision` con `paso` o `decision`: flecha.
- `persona` con `paso` o `decision`: línea lisa (la persona es `de`).
- `paso` o `decision` con `fuente`: línea punteada (la fuente es `a`).
- Cualquier otra pareja, una figura consigo misma o una línea repetida se rechazan; dos flechas en sentidos contrarios, no.

«Desencadena» no se dibuja: sale de las ligas del proceso (ver Procesos). Una flecha le llega con `a` igual al id `pr-…`
del proceso desencadenado, que este proceso debe desencadenar; si deja de hacerlo, esas flechas se van solas.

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

Para cambiar una figura mandas su `nombre`, `detalle`, `parte` y `subproceso`; de una línea, su `rotulo`. Para otra clase
u otros extremos, quítala y créala de nuevo: `{"kind":"figura","id":"fi-4w8q2n6c","remove":true}` se lleva sus líneas; si
una parte o un subproceso deja de ser del proceso, sus figuras quedan sin atar. Hasta 60 figuras y 120 líneas por
proceso. Nunca das una posición: el lugar de cada figura es del dueño, así que no quites ni rehagas lo que él acomodó.

Todo o nada: el rechazo nombra `changes[i].de`, `.a`, `.parte`, `.subproceso`, `.rotulo`, `.detalle` o `.new` (el tope)
con la causa; corrige eso y manda el lote completo. Se lee con `view` y `process`: sus partes, luego sus `figuras` y sus
`lineas`, por páginas (`next_cursor`); la primera dice cuántas hay en `diagrama`.

<a id="corrections"></a>
## Dudas y correcciones

En el mapa la persona renombra un proceso o una parte, mueve un proceso a otra área o deja una nota sobre un proceso o una
parte. Renombrar y mover ya quedaron hechos (míralo con `view`); la nota es suya, con sus palabras. Cada una llega en
`correcciones` del resumen, con su id (`co-…`), sobre qué es (`sobre`) y su `tipo`. En «Tus ideas» la persona también
pasa una idea a otro proceso o acomoda una sin acomodar; ambas llegan como correcciones (`mover_proceso`, `acomodar`) y
las atiendes como las demás.

En el diagrama de un proceso el dueño también agrega, une, renombra, rotula o quita figuras; cada diagrama con algo por atender llega como una línea (`tipo: diagrama`, con lo que hizo), y la atiendes como las demás, sin rehacer lo que él acomodó.

Atiende primero las correcciones y luego las dudas. No deshagas lo que la persona corrigió: haz lo que pide la nota o ajusta
lo que dependa de su cambio, y lista en `attends` los ids resueltos. `attends` puede ir sin `changes`:

```text
{"action":"write","message":"Attending your deposit note","attends":["co-2b4n6m8p"]}
```

Una corrección inexistente o ya atendida se rechaza. El `message` queda como su respuesta. No puedes escribir una corrección
ni una posición de la persona.

<a id="history"></a>
## Historial y «qué cambió»

`action: "history"` dice qué cambió, cuándo y quién:

```text
{"action":"history","part":"pa-5t6y7u8i","since":"2026-03-01"}
```

- Con `part`, la historia de esa parte; sin ella, la de todo el proyecto.
- `since`: fecha `AAAA-MM-DD` (o con hora); trae solo lo posterior.
- Cada entrada: `at`, `by` (`ai`, `owner` o `moved`), `name`, `message` y `fields` (lo que cambió, con `part`) o `items` (lo
  que tocó). La más nueva primero.
- Si trae `next_cursor`, repite la llamada con `cursor` igual a él.

Úsalo si pregunta qué cambió o quién, o al retomar, para ver qué tocó la persona. Cuéntaselo en palabras llanas.
