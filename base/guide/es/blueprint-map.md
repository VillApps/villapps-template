# Áreas, procesos y partes

Los campos y las ligas de las áreas, los procesos y las partes del plano. Es de `blueprint.md`, que tiene el lote: cada
cambio va dentro de `changes` de un `write`, con `kind` y uno de `id` (ya existe) o `new` (tu etiqueta, para crearlo);
solo cambian las claves que mandas y `null` vacía una opcional.

## Áreas

Un área agrupa los procesos de una parte del negocio, por quién hace el trabajo o dónde (Mostrador, Cocina), no por
sistemas. Pocas áreas.

- `nombre`: hasta 40 letras, una línea. Obligatorio al crearla.
- `gente`: las personas o puestos que trabajan ahí, como la persona los nombra (hasta 12, de hasta 40 letras cada uno).
- `orden`: entero de 0 a 100000; sin él, va al final.

Quitar un área: su cambio va solo, sin otras claves, y el área debe quedar sin procesos al terminar el lote (muévelos
antes, en el mismo lote): `{"kind":"area","id":"ar-7h2k9m4q","remove":true}`.

Nada más se borra: lo que ya no va se suspende o se rechaza (`blueprint-states.md`).

## Procesos

Un proceso es algo que se hace en el negocio de principio a fin: tomar un pedido, planear qué hornear, cobrar el
anticipo. Nómbralo con un verbo, como lo diría la persona. Lo que tiene su propio quehacer es otro proceso, ligado al que
toca, no una parte de él.

- `nombre`: hasta 40 letras, una línea. Obligatorio al crearlo.
- `area`: el área donde vive (id o etiqueta `new`). Obligatoria al crearlo.
- `meta`: para qué sirve, una frase de hasta 140 letras.
- `participan`: quién interviene (hasta 12 personas o puestos).
- `antes`: cómo se hacía antes de la app, con sus palabras (hasta 280).
- `cambia_segun_caso`: `true` si no es igual cada vez; el mapa lo marca.
- `categoria`: etiqueta libre y opcional (hasta 40).
- `orden`: entero de 0 a 100000; sin él, va al final de su área.
- `desencadena`, `parte_de` y `alternativa_a`: ligas entre procesos, abajo.

Su estado no se anota: se deriva de sus partes y de sus subprocesos directos (`blueprint-states.md`). Para cambiar uno
que ya existe, manda su `id` y solo lo que cambia.

```text
{"kind":"proceso","id":"pr-3k9d0a2b","antes":"Orders were written in a notebook","categoria":null}
```

**Ligas entre procesos**, cada una con el id o la etiqueta `new` de otro proceso del lote:

- `desencadena`: la lista de procesos que este pone en marcha («Tomar un pedido» desencadena «Planear qué hornear»). Sin
  repetidos y nunca el propio proceso.
- `parte_de`: es un subproceso de otro (cobrar el anticipo es parte de tomar un pedido). Una sola, sin ciclos; `null` lo
  vuelve independiente.
- `alternativa_a`: se hace uno u otro (el pedido por mensaje es alternativa al pedido en mostrador). Anótala en uno de
  los dos. Nunca el propio proceso.

Las listas se reemplazan enteras: para agregar a `desencadena`, manda la lista completa con la nueva; `[]` la vacía. Un
rechazo nombra el elemento (`changes[4].desencadena[1]`).

## Partes

Una parte es una idea, una función o un pendiente dentro de un proceso: lo que se va a construir o decidir. Una por
idea; si la persona mezcla varias en una frase, sepáralas.

- `titulo`: hasta 40 letras, una línea. Obligatorio al crearla.
- `para_que`: para qué la quiere, una frase de hasta 140.
- `lista_cuando`: cuándo queda lista, una frase de hasta 140.
- `proceso`: su proceso (id o etiqueta). Si no sabes cuál, omítelo: queda «sin acomodar» y la persona la ve aparte (se
  leen con `view` y `process: "sin_acomodar"`; cuando sepas su proceso, anótalo con el `id` de la parte).
- `madre`: otra parte de la que esta es un paso. Sin ciclos.
- `toca`: otros procesos que también afecta (hasta 10, sin el suyo).
- `duda`: lo que no entendiste, una línea de hasta 140 letras: `"duda":"¿Cuántos pedidos caben en una hora?"`. El mapa
  la marca y la persona la contesta cuando quiera. Si te lo aclara, anota lo aprendido y pon `"duda":null`.
- `dicho` y `dijo`: lo que dijo la persona y de dónde salió esta idea (`blueprint-said.md`). `dicho` es una clave del
  cambio, no un campo de la parte; `dijo` es el trozo literal de su texto, letra por letra (hasta 600 caracteres).
- `piezas` (`blueprint.md`), `estado` y `razon` (`blueprint-states.md`).
- `orden`: entero de 0 a 100000; sin él, va al final de su proceso.

Una parte nueva nace en `analisis`.

```text
{"kind":"parte","new":"dates","titulo":"See which dates are full","proceso":"pr-3k9d0a2b","duda":"How many fit per hour?"}
```
