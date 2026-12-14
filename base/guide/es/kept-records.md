# Registros que no se alteran

«Cerrada la nota, que nadie la cambie.» «Aquí no se borra nada.» «Necesito saber quién la leyó.» Una pantalla de captura
lo dice con `keeping`, y la base de datos de la app lo hace valer por todas las puertas: la página de la app, la IA, la
API, la pantalla de registro completo, un lote y una acción con código, también para el dueño. Sin `keeping`, una
pantalla funciona como siempre.

## 1. Se declara en la pantalla

```json file=app/screens/case_notes/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.case_notes",
  "title": { "en": "Case notes", "es": "Notas del caso" },
  "table": "case_notes",
  "fields": [
    { "name": "subject", "label": { "en": "Subject", "es": "Asunto" }, "type": "text", "required": true, "max": 120 },
    { "name": "body", "label": { "en": "Note", "es": "Nota" }, "type": "text", "max": 4000 },
    { "name": "state", "label": { "en": "State", "es": "Estado" }, "type": "choice", "options": ["open", "closed"], "default": "open", "required": true }
  ],
  "list": { "columns": ["subject", "state"], "search": ["subject"] },
  "keeping": {
    "freeze": { "field": "state", "values": ["closed"] },
    "delete": "retire",
    "retain": { "years": 5 },
    "log": ["read", "print"]
  }
}
```

Cada llave es opcional, y hace falta al menos una:

- `freeze`: un registro cuyo `field` (un `choice` de esta pantalla) toma uno de los `values` (opciones de ese campo)
  queda congelado desde ese instante. Ya no se edita, ni se reabre, ni se borra: no hay vuelta atrás. El formulario lo
  muestra bloqueado, con el motivo.
  Sus archivos (`file`, `photo`, …) son parte de él: nadie los agrega, cambia ni quita, y se quedan hasta que se purga.
- `delete: "retire"`: borrar un registro conserva su fila y la esconde de toda lista, consulta y rol de la app. La
  Actividad dice «Retiró», el dueño lo ve en la pantalla «Registros guardados» del motor y nadie lo vuelve a editar.
- `retain`: cuánto se conserva un registro congelado o retirado, en una sola unidad (`days`, `months` o `years`), contado
  desde que se congeló (o desde que se retiró, si nunca se congeló). Sin ella, se conserva para siempre. Al vencer, el
  motor lo lista como vencido y no hace nada más: solo el dueño purga, en «Registros guardados», que se lo pregunta y
  muestra después quién lo hizo y cuándo.
- `log`: qué deja una entrada además de las escrituras. `read`: que los valores de un registro lleguen a una persona, a
  la IA o a código (una entrada por quién, por dónde y registro cada hora; abrir un registro, siempre; una consulta, una
  por consulta y hora). `print`: cada impresión, y cada vez que la
  ventana imprime o hace un PDF de esa pantalla. Si la entrada no se puede escribir, no se entrega nada (regla
  `read_log_unavailable`). El dueño las ve en «Registros guardados», apartado «Lecturas e impresiones».

**Lecturas, impresiones y purgas no salen en la Actividad de la app**: la página actúa con los derechos de la IA y el
motor no se las entrega. Si la persona pregunta quién leyó o imprimió un registro, o quién purgó, mándala a «Registros
guardados», una pantalla del motor que se abre desde la de su app; tú no puedes leerlo por ella.

**Los plazos son de la persona.** El motor no trae reglas de ningún país ni oficio: qué congela un registro y cuánto se
conserva salen de lo que la persona te diga. Pregúntale; no supongas un plazo ni una ley.

## 2. Solo se endurece

Mientras la pantalla tenga registros congelados o retirados:

| Si tú… | El motor… |
|---|---|
| agregas un campo, otro valor a `freeze`, un `retain` más largo, algo a `log` | lo aplica |
| quitas o aflojas algo de `keeping` (un `retain` más corto, o ponerlo donde no había, cuenta) | rechaza el archivo (regla `keeping_weakened`) y sigue con la última versión válida |
| quitas la pantalla, cualquiera de sus campos o una opción que congela, o cambias el tipo de un campo | rechaza el archivo (regla `keeping_holds_records`), ni con el sí de la persona |
| renombras con `aliases` el campo que congela | sigue congelando |
| declaras que un valor congela cuando ya hay registros con él | espera el sí de la persona: al confirmar se congelan para siempre, con ese instante |

**Mientras ese sí no llega, o si la persona lo rechaza, ese valor no congela nada**: ni lo que ya estaba en él ni los
registros nuevos que lleguen a él, que se siguen editando y borrando. No le digas que ya están protegidos hasta que
confirme.

Sin registros congelados ni retirados todo se edita libre: acuerda los plazos con la persona antes del primero.
Quitar algo de `log` también se puede entonces, y la bitácora lo dice al dueño.

## 3. Qué se promete y qué no

Dile a la persona las dos cosas, en lenguaje llano:

- Se promete: ninguna puerta de la app cambia ni borra un registro congelado o retirado, y la bitácora va encadenada, así
  que una entrada alterada o quitada **se detecta y se le avisa** al dueño. La app sigue funcionando.
- No se promete: quien es dueño de la computadora puede abrir su base a mano, fuera de la app; eso no se impide, se
  nota en la bitácora. A quien además reescriba la cadena y lo que la ancla no se le nota.
- No se promete: una captura de pantalla, una foto de la pantalla o una impresión hecha fuera del botón de la app no
  dejan entrada. Nada puede impedirlas.
- No se promete: que lo anotado como impresión salió al papel. Se anota al pedirlo; si la ventana no pudo imprimir o la
  persona canceló, la entrada queda igual.
- Una purga tacha el contenido de ese registro en la bitácora; las copias en avisos, corridas de acciones y la papelera
  se van con sus propios plazos, y los respaldos ya hechos no se tocan.
- Restaurar un respaldo encima de una app con registros congelados o retirados avisa cuántos se perderían y pide un sí.

Las entradas de lecturas e impresiones las lee solo quien tiene derechos completos; la IA nunca, por ninguna puerta.

## Más

- `kept-records-corrections.md` — una pantalla para corregir un registro congelado, y cómo responde la IA a un rechazo
  `record_frozen`.
- `kept-records-own-view.md` — registros congelados, correcciones e impresión en una vista propia.
