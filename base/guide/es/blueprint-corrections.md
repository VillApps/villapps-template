# Dudas y correcciones

Cómo atender lo que el dueño corrigió en el mapa y las dudas que dejaste. Es de `blueprint.md`, que tiene el lote; las
correcciones llegan en `correcciones` del `summary` y se atienden con un `write`.

## Qué llega

En el mapa la persona renombra un proceso o una parte, mueve un proceso a otra área o deja una nota sobre un proceso o
una parte. Renombrar y mover ya quedaron hechos (míralo con `view`); la nota es suya, con sus palabras. Cada una llega en
`correcciones` del resumen, con su id (`co-…`), sobre qué es (`sobre`) y su `tipo`. En «Tus ideas» la persona también
pasa una idea a otro proceso o acomoda una sin acomodar; ambas llegan como correcciones (`mover_proceso`, `acomodar`) y
las atiendes como las demás.

En el diagrama de un proceso el dueño también agrega, une, renombra, rotula o quita figuras; cada diagrama con algo por
atender llega como una línea (`tipo: diagrama`, con lo que hizo), y la atiendes como las demás, sin rehacer lo que él
acomodó.

## Atenderlas

Atiende primero las correcciones y luego las dudas (la `duda` de cada parte; cuando la persona te aclare una, anota lo
aprendido y pon `"duda":null`). No deshagas lo que la persona corrigió: haz lo que pide la nota o ajusta lo que dependa
de su cambio, y lista en `attends` los ids resueltos. `attends` puede ir sin `changes`:

```text
{"action":"write","message":"Attending your deposit note","attends":["co-2b4n6m8p"]}
```

Una corrección inexistente o ya atendida se rechaza. El `message` queda como su respuesta. No puedes escribir una
corrección ni una posición de la persona.
