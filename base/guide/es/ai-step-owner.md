# Lo que decide la dueña de un paso de IA

El criterio de la dueña (`criterion`) de un paso que resuelve la IA, y lo demás que decide: la concesión, qué IA, los
límites y el registro de cada corrida. Pertenece a `ai-step.md`.

Un paso es `app/ai-steps/<nombre>.json`: `instructions` dice qué hacer y cómo contestar, `output` es la forma de la
respuesta y `criterion` es la regla con la que decide (`title` y `help` para la dueña, `default` el de fábrica).

## El criterio de la dueña

Qué es urgente, cuánto es demasiado, con qué tono: eso lo decide la dueña, y cambia sin ti. Ponlo en `criterion`, nunca
dentro de `instructions`; ahí deja qué hacer y la forma de la respuesta.

- El motor manda el criterio vigente después de `instructions` y le dice a la IA que manda donde digan cosas distintas:
  el texto de la dueña si lo hay o, si no, `default`. Un cambio rige desde la siguiente corrida.
- **Dile a la dueña dónde cambiarlo**: la pantalla «Pasos con IA» del motor, en la de su app; si la app está en un
  servidor, el enlace «Pasos con IA» de esa app en «Mis servidores». Ahí lee la instrucción entera y el criterio de cada
  paso, escribe otro (hasta 4000 caracteres) o vuelve al de fábrica, también con la app en producción y en un paso que no
  declara `criterion`. Ahí lee `default`: escríbelo en su idioma, como una regla que se entienda sola.
- Ni tú ni la página leen o cambian lo que escribió. Si te pide otro criterio, dile dónde escribirlo; cambia `default`
  solo si el de fábrica está mal, y avísale que no rige mientras ella tenga el suyo.
- **Un criterio no puede pedir nada fuera de `output`**: la respuesta se sigue revisando contra sus campos y opciones, así
  que uno que pide un tercer nivel falla con `ai_step_answer_invalid`. Di en `help` qué puede decidir; un nivel nuevo es
  un cambio de `output` y del código.
- La vista **Actividad** de la base dice de cada corrida si rigió el criterio de la dueña o el de fábrica.

## Lo que decide la dueña

- **La concesión.** Correr un paso pide `ai-step:<id>`; conceder la app entera trae sus pasos, como sus consultas y
  herramientas. La persona puede negar un paso en la pantalla de permisos del motor (`permissions.md`).
- **Qué IA contesta.** La dueña elige, en la pantalla «Pasos con IA» del motor, qué IA de esta máquina resuelve los
  pasos de todas las apps, o ninguna. Escribe instrucciones que cualquier IA pueda seguir: nunca supongas cuál es.
- **Con qué criterio.** El `criterion` de cada paso, en la pantalla «Pasos con IA» de la app («El criterio de la dueña»,
  arriba).
- **Cuánto.** Cada app tiene un límite de corridas al día y cuántas a la vez, en la misma pantalla.
- **Qué pasó.** Cada corrida (respondida, fallida o negada) sale en la vista **Actividad** de la base: qué paso, de
  qué proceso, qué IA y versión, cuánto tardó, y qué recibió y qué contestó.
- **En un servidor.** Un motor que corre como servicio (modo servidor) llama a la IA como el usuario propio del
  servicio: la IA tiene que estar instalada y con la sesión iniciada para ese usuario, y eso lo prepara quien opera el
  servidor.
