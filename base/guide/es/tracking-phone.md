# Los puntos del recorrido y el teléfono

Cómo entran los puntos de una pantalla con `tracking`, cómo graba el teléfono un recorrido y quién ve qué puntos. Es de
`tracking.md`, que declara `tracking` en una pantalla de captura: los teléfonos de las personas suben puntos de
ubicación al motor, y cada punto es un registro de esa pantalla.

## Nadie crea ni edita un punto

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

## Cómo graba el teléfono

El teléfono graba solo cuando **la persona** inicia su recorrido, en su celular, y la persona acepta antes el aviso de
ubicación. Ella lo pausa o lo termina cuando quiera. Tú no puedes iniciarlo, ni lo inicia el dueño por ella.

- Si hay `schedule`, el teléfono no inicia fuera del horario y el recorrido se detiene al salir de él. El motor
  también lo comprueba con la hora que trae cada punto: lo que llega fuera del horario no entra.
- El motor tampoco acepta un punto tomado después de terminar el recorrido, mientras el rastreo de la pantalla estaba
  apagado, de una persona a la que ya se le quitó el acceso o más viejo que el plazo **en vigor**. Ese plazo solo existe
  desde que el dueño lo acepta (sección 2 de `tracking.md`): declarar `delete_after_days` no basta para rechazar nada
  por viejo. Cada rechazo se cuenta por motivo y el celular lo dice. Lo ya guardado se conserva.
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
