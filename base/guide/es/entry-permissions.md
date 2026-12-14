# Quién puede crear una liga y qué hace falta

Quién puede crear la liga de una entrada, qué necesita el motor y qué revoca una liga; parte de `entry.md`.

Una entrada es un archivo `app/entries/<nombre>.json` (un átomo `entry`) que dice a qué pantalla de captura escribe y
qué campos acepta; una persona crea una liga de ella, y quien tiene la liga escribe esos campos y no lee nada
(`entry.md`).

- **El dueño**, de cualquier entrada. **Cualquier otra persona, y la página de la app, solo de un formulario**, si se
  le concedió `entry:app.intake` (o la app entera) y podría hacer esa misma escritura: crear o editar en esa pantalla,
  cada campo declarado y, si es de un registro, ese registro. La página del propio dueño actúa con los permisos de la
  IA (`permissions.md`), así que lo que el dueño le quitó a la IA también se rechaza ahí. Un `hook` se le niega a todos
  menos al dueño (`owner_only`).
- **Un grupo con una regla por fila en esa tabla** no crea ligas de una entrada que cree registros ahí, ni de una que
  escriba el campo que mira la regla (`entry_row_rule`), porque lo enviado se escribe sin reglas por fila: la crea el
  dueño.
- **En la página de la app cada quien, también el dueño, ve y revoca solo las ligas que creó ahí.** La pantalla
  **Entradas** del motor se las muestra todas al dueño.
- **Una liga dura mientras quien la creó pudiera crearla.** Si sale de la app, o pierde (o la IA, si la creó la página del
  dueño) la entrada, la acción o un campo, el motor la revoca (`revoked_reason`: `creator_lost_permission`).
- **Un motor en modo servidor, con una cuenta que tenga la conexión de pago.** En la computadora del propio dueño una
  liga se rechaza (`entries_need_server`; sin cuenta, `account_required`) y `available()` viene vacío: algo tiene que
  estar encendido para recoger lo que llega. Si el motor está apagado un rato, lo enviado espera hasta 30 días; si la
  entrada no está o tiene errores, lo enviado espera un día y después se rechaza (`entry_unavailable`).
- A lo más 500 ligas abiertas en una app (`entry_links_full`).
- **Tras restaurar un respaldo, las ligas se crean de nuevo.** No van en el respaldo: lo que se envíe por las que ya se
  habían dado no se escribe, y el motor las revoca solo cuando la app se restauró encima. El secreto de un `hook` se queda
  si la app se restaura encima, en la misma máquina, y sigue teniendo ese `hook`; si se restaura como otra app o en otra
  máquina, se vuelve a escribir.
- Si la computadora se quita de su cuenta, el motor revoca las ligas que dio (`account_changed`), aunque se ligue otra
  vez: se crean otras.
