# Personas, grupos y quién usa la página

La persona dueña de la máquina puede dejar que otras personas usen una app por la red local o por internet. Todo lo de
esta página lo hace valer el motor, nunca la página ni los archivos de `app/`; la página puede leerlo y pedirle al motor
que abra la pantalla donde la persona decide.

## Cuenta, personas y grupos

- **Cuenta.** Una persona necesita cuenta solo para agregar personas y para compartir. Los grupos, los permisos y las
  reglas por registro funcionan sin ella. La pantalla de la cuenta es del motor (`useOpenPanel()('account')`); una IA
  nunca crea, vincula ni inicia sesión en una cuenta, y nunca ve una contraseña ni un código.
- **Cada persona pertenece a un grupo de la app.** Hay tres grupos reservados: `owner` (la persona dueña de la
  máquina; siempre todo), `ai` (todo lo que llega al motor por el conector de IA; también es el techo de toda página de
  la app) y `admins` (personas que administran personas, grupos y permisos y ven y cambian todo registro, pero nunca
  nada de la dueña, la máquina ni la IA). Cualquier otro grupo lo crea la dueña o un administrador
  (`^[a-z][a-z0-9_]{0,40}$`, más un nombre libre) y recibe sus permisos en la pantalla de permisos del motor, con la
  misma forma que los de la IA: se concede el contenedor y se niega por excepción (`permissions.md`). Un grupo con
  personas no se puede borrar; pasar a una persona a otro grupo o quitarla corta en el acto sus sesiones abiertas.
- **La página de un invitado nunca hace más que tu IA.** Lo que puede la página de un invitado son los permisos de su
  grupo **recortados por los de la IA**: si la dueña le negó un campo a la IA, la página del invitado no puede leerlo
  ni escribirlo, tenga lo que tenga su grupo. El resto de lo que puede el grupo, la persona lo hace en las pantallas
  propias del motor (registro completo, personas, permisos), que llaman al anfitrión con los derechos del invitado.
- La página puede pedirle al motor que abra sus pantallas para esto: `account`, `people` (con `focus`, un grupo o la
  cuenta de una persona) y `sharing`, con `<PanelButton>` o `useOpenPanel()` como en `permissions.md`.

## Quién usa la página

`client.me(appId)` (el cliente del motor que `useEngine()` le da a una vista) contesta `GET /v1/apps/{app}/me`:

```text
const { client, appId } = useEngine()
const me = await client.me(appId)
// me.group           'owner' | 'ai' | 'admins' | a group the person created
// me.person          { account, name } or null (the owner without an account, or the AI)
// me.client          { name, registered } for an AI on the connector, else null
// me.door            'local' (this machine) | 'network' (a guest, over the local network or the internet)
// me.via             'app_page' | 'engine_screen' | 'control_channel' | 'companion' (a phone)
// me.account_linked  whether this machine has an account linked
```

Úsalo para saludar a la persona o para esconder lo que su grupo no puede; el motor igual rechaza lo que debe (`403
permission_denied`). Nunca devuelve nada secreto. Los tipos son `Me`, `PersonRef` y `ClientRef` de `@villapps/base`.

## Reglas por registro

Un grupo puede ver y cambiar solo algunos registros de una pantalla de captura. Las reglas por registro no están en
los archivos de la app: viajan con los permisos del grupo (`PUT /v1/apps/{app}/grants?group=<grupo>`, clave
`row_rules`) y las hace valer la base de datos, así que una consulta, la página y el conector de la IA reciben los
mismos registros.

- Una regla es `{ screen, view?, edit? }`. Cada alcance es `"all"`, `"own"` (los registros que creó esa persona) o
  `{ field, values: [...], own? }` (los registros cuyo campo de opciones o de relación sencilla tiene uno de 1 a 200
  valores, más los suyos si `own` es verdadero).
- `edit` nunca es más amplio que `view` (`row_rule_edit_wider_than_view`); una pantalla sin regla es todos los
  registros. `owner`, `admins` y `ai` no tienen reglas por registro.
- Una escritura rechazada dice `row_rule_denied`. Una regla que nombra un campo que no existe o un valor inválido se
  rechaza con su regla (`row_rule_unknown_field`, `row_rule_field_type`, `row_rule_value_unknown`, …).
- Esquema: `base/schemas/row-rule.schema.json`.

## Invitaciones

Agregar a una persona a un grupo produce una invitación que la **persona** le da a la invitada; la IA nunca la recibe ni
la manda (`invitation_person_only`). Una IA solo puede *proponer* una (`POST /v1/apps/{app}/invitation-proposals`); la
dueña o un administrador la aprueba o la rechaza en la pantalla del motor. Lo que lleva una invitación está descrito en
`base/schemas/invitation.schema.json`: las direcciones, el puerto y la huella van juntos, solo si la app se comparte en
la red local al darla; una invitación sin ellos es de una app compartida solo por internet, y el motor del invitado
llega al anfitrión por la llave de su instalación. Es el mismo texto, se pegue o llegue dentro de un mensaje entre
motores.

## Compartir por internet

Compartir una app por internet es un interruptor aparte del de la red local, y solo lo enciende la dueña, en la
pantalla de compartir del motor (`sharing`). Una IA no puede encenderlo ni apagarlo: solo lo *propone*, con una nota
opcional (`POST /v1/apps/{app}/sharing/internet/proposals`, o la herramienta `internet` del conector cuando el motor la
anuncia), y la dueña lo confirma o lo rechaza en esa pantalla. Necesita lo mismo que la red local (cuenta y página
publicada, `publish.md`) y que el servicio de cuentas lo permita en su plan.

La app no cambia por esto: el invitado que llega por internet ve la misma página publicada, con los mismos permisos de
su grupo recortados por los de la IA, y su página habla con su propio motor igual que por la red local. Si la dueña
lo apaga, el motor corta a los invitados que entraron por internet y les niega lo que pidan después (`403
permission_denied`, regla `internet_sharing_off`; la red local apagada es `sharing_off`). La página muestra el mensaje
del motor como cualquier otro rechazo; no supongas que el invitado está en tu red.

## La regla de acceso de un grupo

Cada grupo, salvo el del dueño y el de la IA, puede tener una regla sobre **desde dónde** y **cuándo** entra su gente:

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
- Una acción que oye las entradas (`function.md`, sección 7) recibe `outside_hours` como `true` o `false` cuando el
  grupo tiene horario y `null` cuando no tiene.

## Actividad

La vista de Actividad de la base (y `useAudit({ group, person, client, screen })`) dice quién hizo cada cosa: la persona
por su nombre, el grupo, la puerta (esta máquina o la de la red, por la que entra un invitado) y, para una IA, el nombre
del cliente y si está registrado. También queda anotado a quien se le negó algo por permisos (`denied`, con la regla,
nunca los valores).

Para que los invitados vean tus pantallas propias, publica la página (`publish.md`).
