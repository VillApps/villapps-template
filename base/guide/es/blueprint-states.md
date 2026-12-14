# Estados de una parte y de un proceso

En qué estado está una parte, cómo avanza y cómo toma su estado un proceso. Es de `blueprint.md`, que tiene el lote: un
estado es la clave `estado` de un cambio `parte` o `proceso` en un `write`.

## El camino de una parte

Una parte camina por cinco estados, en este orden:

- `analisis`: se está entendiendo (así nace).
- `acordado`: la persona dijo que sí a lo que se hará.
- `construyendo`: estás declarando sus pantallas, ingestas o módulos.
- `probando`: ya está instalada y la persona la prueba.
- `funcionando`: la persona dice que ya le sirve.

Fuera del camino: `suspendido` (para después) y `rechazado` (no va). Los dos exigen `razon`, una línea de hasta 140;
volver a un estado del camino los quita, y `razon` con un estado del camino se rechaza. Nada se borra: lo que ya no va
se suspende o se rechaza.

```text
{"kind":"parte","id":"pa-5t6y7u8i","estado":"suspendido","razon":"Orders first"}
```

## «Funcionando» lo dice la persona

Un lote que pasa una parte a `funcionando` sin `confirm` no escribe nada, ni lo demás del lote, y responde `needs_yes`
(ids y títulos), `confirm` (un sello) y `how`. Por eso: anota primero todo lo demás; luego pregúntale con esos títulos
y, con su sí, manda ese paso solo, en su propia llamada, con `confirm` igual al valor de la respuesta. Si algo cambió
mientras tanto, no se aplica nada y vuelve un resumen nuevo con `seal_mismatch: true`.

## Un proceso

Un proceso va en el estado más atrasado de sus partes y de sus subprocesos directos (cada uno cuenta como una parte más)
que ya salieron de `analisis`; en `analisis` si ninguno salió; suspendidos y rechazados no cuentan. Solo se anota un
proceso entero fuera del camino: `estado` `suspendido` o `rechazado` con su `razon`; `estado: null` lo devuelve al de
sus partes.
