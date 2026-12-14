# La regla de acceso de un grupo

Las personas de una app pertenecen a grupos (`people.md`). Cada grupo, salvo el del dueño y el de la IA, puede tener una
regla sobre **desde dónde** y **cuándo** entra su gente:

- **Desde dónde**: «Solo desde la red local», «Desde la red local y la red privada virtual» o «Desde donde sea»
  (lo normal, sin límite). Un grupo que no es «Desde donde sea» no puede entrar desde el teléfono.
- **Horario** (opcional): franjas por día de la semana, en la hora de pared de la máquina donde corre el motor. Fuera de
  ellas la regla dice qué pasa: **solo avisar** (entran y el suceso de entrada marca `outside_hours`), **no dejar
  entrar, pero dejar terminar** (una entrada nueva se niega; quien ya está dentro sigue hasta que termine su sesión, a
  lo más un día) o **no dejar entrar y sacar** (una entrada nueva se niega y a quien ya está dentro se le corta en menos
  de un minuto).

Solo la pone una persona, en la pantalla del grupo en el motor. La IA no puede: no hay operación para ello, y editar un
archivo no cambia nada. La regla de `admins` solo la pone el dueño, en su máquina o desde «Mis servidores». Si se lo
piden, dile a la persona dónde hacerlo (la pantalla `people` del motor, en el grupo) y qué significa cada opción.

- La dueña en su máquina y su teléfono, el dueño del negocio y quien administra el servidor desde fuera nunca se ven
  afectados por la regla de un grupo.
- Con compartir por internet apagado nadie entra por internet, diga lo que diga la regla.
- Un rechazo dice por qué en palabras llanas (`403 permission_denied`, regla `group_local_only` u `outside_hours`);
  muestra el mensaje del motor como cualquier otro rechazo.
- La regla se queda en la máquina y se conserva al restaurar el sistema, igual que los permisos; nunca va en un archivo
  `.villa`.
- Una acción que oye las entradas (`function-entries.md`) recibe `outside_hours` como `true` o `false` cuando el grupo
  tiene horario y `null` cuando no tiene.
