# Lo que dijo la persona

Cómo anotar el mensaje de la persona entero y atar cada idea al trozo del que salió. Es de `blueprint.md`, que tiene el
lote: un `dicho` es un cambio más (`kind: "dicho"`) de un `write`, con su etiqueta `new`.

## El `dicho` y sus trozos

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

## Rechazos

Todo o nada, y el rechazo nombra el campo:

- `changes[i].dijo`: el trozo no aparece literal en el `texto` (o la parte quedó ligada sin `dijo`), o se encima con el
  de otra idea. Copia el trozo exacto del mensaje, o elige otro fragmento para una de las dos.
- `changes[i].dicho`: una parte nueva con `dijo` y sin `dicho`; o más de 40 ideas en un `dicho`.
- `changes[i].texto`: un `dicho` nuevo sin ninguna idea, o un `texto` editado que deja un trozo sin aparecer (corrige
  también su `dijo` en el mismo lote).

## Cuándo anotar uno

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
