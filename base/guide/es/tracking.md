# Rastreo de recorridos

«Quiero ver dónde anda mi gente de campo.» «Guarda el camino que hizo cada repartidor.» Una pantalla de captura lo dice
con `tracking`: los teléfonos de las personas suben puntos de ubicación al motor, y cada punto es un registro de esa
pantalla, con su lista, sus filtros, su exportación y sus reglas por registro. Sin `tracking`, una pantalla funciona
como siempre.

## 1. Se declara en la pantalla

```json file=app/screens/route_points/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.route_points",
  "title": { "en": "Route points", "es": "Puntos de recorrido" },
  "table": "route_points",
  "allows": ["delete"],
  "fields": [
    { "name": "position", "label": { "en": "Position", "es": "Posición" }, "type": "location" },
    { "name": "who", "label": { "en": "Person", "es": "Persona" }, "type": "text" },
    { "name": "captured", "label": { "en": "Captured", "es": "Capturado" }, "type": "datetime" }
  ],
  "list": { "columns": ["who", "captured", "position"] },
  "tracking": { "point": "position", "person": "who", "time": "captured" }
}
```

- `point`: un campo `location` de la pantalla, donde queda cada ubicación.
- `person`: un campo `text` de la pantalla. El motor escribe ahí la cuenta de la persona que subió el punto (`owner`
  si es el dueño), igual que `to` en un aviso (`capture-screen.md`).
- `time`: un campo `datetime` de la pantalla, donde queda la hora en que el teléfono tomó el punto.
- `job` (opcional): un campo `relation` de la pantalla hacia el registro de un trabajo (un pedido, una visita). Con él,
  la ficha de ese registro puede mostrar el recorrido que se hizo para él.
- `schedule` (opcional): de 1 a 14 franjas `{ "days", "from", "to" }`, con días `mon` a `sun`, horas `HH:MM` (`to` puede
  ser `24:00`) y `from` antes de `to`, en la hora local del teléfono. Fuera de ellas no se rastrea. Dos franjas del
  mismo día no se encinan, y una que cruza la medianoche se escribe como dos.
- `delete_after_days` (opcional): de 1 a 730. Es cuántos días se conservan los puntos (sección 4).

```json fragment=screen-part
{
  "tracking": {
    "point": "position",
    "person": "who",
    "time": "captured",
    "job": "visit",
    "schedule": [{ "days": ["mon", "tue", "wed", "thu", "fri"], "from": "08:00", "to": "18:00" }],
    "delete_after_days": 90
  }
}
```

El motor rechaza el archivo, nombrando el campo y la regla, y la pantalla sigue con su última versión válida, si:

- un campo de `tracking` no existe (`unknown_reference`) o es de otro tipo (`tracking_field_type`), o uno de los tres
  que llena el motor lleva `pattern`, `min` o `max` (`tracking_field_rule`);
- otro campo, o el de `job`, es obligatorio sin valor por defecto (`tracking_field_rule`): un punto llega sin él;
- `allows` permite `create` o `edit`, o no existe (`tracking_allows`): escribe `"allows": ["delete"]` o `[]`;
- una franja está vacía o se encima con otra del mismo día (`tracking_schedule`), el horario o el plazo salen del
  esquema o hay una llave de más;
- la pantalla lleva `keeping.freeze`, `keeping.delete` o `keeping.retain`; solo `keeping.log` se acepta
  (`tracking_keeping`);
- otra pantalla apunta a esta con una `relation`, o esta lleva `details` (`tracking_pointed`), o una carga escribe en
  ella (`tracking_load_target`);
- la pantalla tiene vista propia.

## 2. Nadie crea ni edita un punto

Los puntos entran solo por la operación del motor que sube los lotes del teléfono. Ni tú, ni la página de la app, ni la
API, ni una acción con código, ni un lote, ni una carga, ni deshacer, ni la persona a mano en un formulario crean o
editan un punto: la base de datos de la app lo rechaza con `409 conflict`, regla `tracking_point_sealed`, también al
dueño. Los registros que la pantalla ya tenía antes de declarar `tracking` se quedan y tampoco se editan.

- Una pantalla con `tracking` declara `allows` sin `create` ni `edit`. Déjale `delete` o ninguno:
  sin borrar, un trabajo que ya tiene puntos no se podría borrar. La página lista los puntos y no ofrece «Agregar»
  ni guardar cambios.
- No escribas un punto con la herramienta `capture` para «probar»: no hay forma de hacerlo, y no inventes ubicaciones.
- Borrar un punto a mano se puede si `allows` lo deja. La Actividad lo anota **sin** su ubicación: la bitácora no guarda
  ningún punto.

## 3. Cómo graba el teléfono

El teléfono graba solo cuando **la persona** inicia su recorrido, en su celular, y la persona acepta antes el aviso de
ubicación. Ella lo pausa o lo termina cuando quiera. Tú no puedes iniciarlo, ni lo inicia el dueño por ella.

- Si hay `schedule`, el teléfono no inicia fuera del horario y el recorrido se detiene al salir de él. El motor
  también lo comprueba con la hora que trae cada punto: lo que llega fuera del horario no entra.
- El motor tampoco acepta un punto tomado después de terminar el recorrido, mientras el rastreo de la pantalla estaba
  apagado, de una persona a la que ya se le quitó el acceso o más viejo que el plazo **en vigor**. Ese plazo solo existe
  desde que el dueño lo acepta (sección 4): declarar `delete_after_days` no basta para rechazar nada por viejo. Cada
  rechazo se cuenta por motivo y el celular lo dice. Lo ya guardado se conserva.
- Un recorrido que lleva mucho sin dar noticias lo cierra el motor. Quitar a una persona cierra los suyos abiertos.
  Quitar `tracking` de la pantalla, o quitar la pantalla, apaga su rastreo: cierra los recorridos abiertos y los
  teléfonos dejan de ofrecerlo.
- La fecha en que la persona aceptó queda en el motor, y el dueño la ve.
- En cada punto, el motor sella la persona (la cuenta que subió el lote, no la que diga el teléfono) y deja como hora
  de captura la que trae el punto, sin aceptar una del futuro.
- Ver los recorridos (dónde está cada persona, el recorrido de un día, el de un trabajo en su ficha) es cosa del
  celular. La computadora lista los puntos como registros.

**La regla por registro `own`.** Quien tiene una regla por registro `"own"` en esta pantalla (`people.md`) ve solo los
puntos y recorridos suyos; el dueño y `admins` ven todos. Si la gente de campo no debe verse entre sí, dale a ese grupo
`view: "own"` en la pantalla.

## 4. Borrado automático: lo acepta el dueño, no tú

Con `delete_after_days` y el sí del dueño, el motor revisa cada día y borra los puntos más viejos que el plazo en vigor
y los recorridos terminados antes de él. Nunca toca los puntos de un recorrido que sigue abierto, ni un registro que no
subió un teléfono o que ya estaba antes de declarar `tracking`, ni nada de otras pantallas. Anota cuántos borró, sin
ningún dato de ubicación. El celular borra sus copias.

- **El plazo no corre solo.** Ponerlo pide el sí del **dueño**, en «Rastreo», una pantalla del motor que se abre desde
  la de su app: él ve cuántos días y en qué pantalla, y acepta o no. **Tú no puedes aceptarlo**, ni la página, ni la
  API con los derechos de la IA: mientras no acepte, no se borra nada. Dile que ahí lo espera.
- Ese sí queda atado a la pantalla y a su campo de hora. Después, al cambiar la declaración:
  - alargar el plazo entra solo;
  - acortarlo vuelve a pedir el sí, y mientras no acepte sigue el plazo que ya había aceptado;
  - medirlo con otro campo de hora vuelve a pedir el sí, y mientras no acepte no se borra nada; renombrar la pantalla o
    ese campo con `aliases` conserva el sí;
  - quitar el plazo o `tracking` (o la pantalla) retira el sí: deja de borrarse, y volver a ponerlo lo pide otra vez.
- El sí no viaja. Un `.villa` o un respaldo traen los puntos pero no el plazo aceptado: en otra máquina no se borra nada
  hasta que su dueño lo acepte otra vez. Los respaldos ya hechos conservan lo que después se borró.
- Quitar `tracking` de la pantalla cierra los recorridos abiertos, quita el sello y conserva todos los registros: sin
  declaración ya no hay barrido que los borre.

## 5. Lo que le dices a la persona

Antes de dejar esto en marcha, dile al dueño, en palabras llanas:

- Informar a su gente que se rastrea su ubicación, para qué, cuándo y por cuánto tiempo, y pedir lo que la ley del lugar
  donde trabaja exija (avisos, consentimientos, límites al horario), le toca a **él**. VillApps solo pide a cada persona
  que acepte el aviso en su teléfono; no sustituye lo que él deba hacer. No le des consejo legal ni supongas el país.
- Que el rastreo solo graba mientras la persona lo tiene iniciado, y que el motor no guarda más que los puntos que el
  teléfono sube.
- Que por defecto los puntos se conservan para siempre: si quiere un plazo, acuérdalo con él y avísale que el sí del
  borrado lo da él en «Rastreo», la pantalla del motor.
- Que la ubicación vive en su máquina, en la base de esta app, y no sale a ningún servicio de VillApps.

Las pantallas de captura y los permisos se piden como siempre (`capture-screen.md`, `permissions.md`).
