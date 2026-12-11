# Cambios que perderían datos

El motor nunca deja que la edición de un archivo pierda por sí sola los datos de la persona. Lo que pasa depende del
cambio.

| Si tú… | El motor… |
|---|---|
| agregas un campo, una pantalla, una opción, una columna; amplías un límite | lo aplica en el acto |
| aprietas una regla (`required`, un `max` menor, un `pattern`) | la aplica a lo que se escriba de ahí en adelante; los registros que ya existen se quedan como están |
| angostas el tipo de un campo (por ejemplo, de decimal a entero) | rechaza el archivo (regla `type_change_narrows`) y se queda con la última versión válida: agrega un campo nuevo en su lugar |
| quitas un campo o una pantalla **que tiene datos** | lo deja funcionando, saca una copia en el acto y espera a que la persona confirme |
| quitas un campo o una pantalla sin datos | lo aplica en el acto |
| quitas un campo o una pantalla, o cambias un tipo, donde `keeping` tiene registros congelados o retirados | rechaza el archivo (`kept-records.md`) |
| renombras un campo o una pantalla con `aliases` | conserva su columna, sus datos y sus permisos con el nombre nuevo |

## Quitar algo que tiene datos

Cuando un campo con valores (o una pantalla con registros) desaparece de su archivo, el motor:

1. saca en el acto una copia de lo que se perdería;
2. sigue sirviendo el campo con sus datos, como si el archivo todavía lo trajera;
3. lista un **cambio por confirmar**, y la app le muestra a la persona un aviso en palabras, por ejemplo «Se quitó el
   campo “Para cuándo” de “Tareas”: este cambio borra 40 valores; ya guardé una copia. Nada cambia hasta que
   confirmes.», con un botón que abre la pantalla de confirmación del motor.

**Tú no puedes confirmarlo**, ni la página tampoco: solo la persona, en la pantalla propia del motor. Dile a la
persona qué está esperando y por qué. Sin su sí, el campo y sus datos se quedan. Volver a poner el campo en el archivo
retira el cambio; si la persona lo rechaza mientras el archivo sigue sin el campo, la app conserva un aviso
`change_rejected` hasta que el archivo lo vuelva a traer.

## Recuperar lo que ya se quitó

Lo que la persona confirma se guarda 30 días en la papelera de la app. Recuperarlo son dos pasos y cada quien da el suyo:

1. **Tú** lo vuelves a declarar como era. `atoms` lista en `trash` lo que sigue guardado y qué le falta; con el `id` de
   su pantalla, cada cosa trae en `definition` cómo se declaraba. Escríbela igual en su archivo y espera a que la app la
   aplique.
2. **La persona** lo restaura en la pantalla «Papelera» del motor. Ni tú ni la página pueden: dile que ya puede hacerlo.

Restaurar solo llena lo vacío: no pisa lo que se escribió después ni revive un registro borrado. Vuelve al mismo
nombre y tipo: con otro tipo se rechaza (`trash_type_changed`), y lo que la app no tiene también (`trash_not_declared`).

## Renombrar sin perder nada

Deja el nombre viejo en `aliases`:

```json fragment=field
{ "name": "risk_level", "aliases": ["risk"], "label": { "en": "Risk", "es": "Riesgo" }, "type": "choice", "options": ["low", "medium", "high"] }
```

Una pantalla se renombra igual: su `id` nuevo y el viejo en sus `aliases`. Una tabla es de una sola pantalla; una
pantalla que toma la tabla de otra tiene que nombrarla en `aliases` (regla `table_owned_by_other_screen`).

Quitar una carga o una fuente no borra ningún registro: una corrida que esperaba termina sin entrar, y la llave de una
fuente se borra (si vuelve, el dueño la conecta otra vez). **Correr** una carga sí cambia registros, y es la persona quien
lo confirma: `load.md`.

En código, `usePendingChanges()` de `@villapps/base` lista los cambios por confirmar que la IA puede ver; la base ya
muestra el aviso, así que una vista rara vez lo necesita.
