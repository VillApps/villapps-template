# Un sistema con licencia

Alguien puede hacer una app y venderla a negocios como un **sistema**: cada negocio la corre como una *instancia* de una
versión publicada y paga por una **licencia**. La licencia la hace valer el motor, para todos, el dueño incluido; nada
de `app/` ni de la página puede levantarla. Esta página es para quien hace el sistema. Lo que un negocio puede agregar
sobre un sistema que compró está en `own-layer.md`.

Una app sin licencia es libre y nada de esto le aplica: la página no muestra ningún aviso de licencia.

## Qué hace la licencia

| Estado | Qué funciona |
|---|---|
| vigente | todo lo que el plan incluye |
| en gracia (la licencia terminó, sus días de gracia no) | lo mismo, con un aviso que dice la fecha en que se bloquea |
| vencida, o sin activar todavía | ver (también los archivos), consultar, exportar y respaldar; no se guarda nada (ni se suben archivos, ni se deshace, ni se acomoda una pantalla o la marca), salvo lo que el sistema declara como permitido vencido |
| una persona sin lugar | ver, consultar y exportar; no se guarda nada, ni siquiera lo permitido vencido |

- **Una licencia no borra nada**, y leer y exportar nunca se cortan. Cuando llega una licencia, todo vuelve sin
  reiniciar nada.
- Lo que cuida los datos delicados (`kept-records.md`) nunca se cierra: lo congelado y lo retirado siguen guardados, las
  lecturas e impresiones se anotan, la bitácora se comprueba y el dueño purga lo que ya cumplió su plazo.
- Lo que el plan deja fuera no se ofrece: no está en el menú, en la página ni en el conector de IA, y llamarlo contesta
  `403 permission_denied` con la regla `license_outside_plan`. Sus datos siguen ahí y salen al exportar.
- Los otros dos rechazos son `license_read_only` y `license_no_seat`.
- El dueño activa la instancia con el código que recibió el negocio y reparte los lugares, en las pantallas del motor.
  Una IA nunca activa una licencia ni reparte lugares.

## Declararla

La clave `license` de `app/app.json` (`reference/app.md` trae cada regla). Solo **declara**: quien registra la versión
del sistema en el servidor de licencias registra este bloque con ella, y lo que el motor hace valer es la licencia
firmada que emite el servidor, nunca el archivo. Cambiar el archivo de una copia instalada no gana nada.

```text
{
  "kind": "app",
  "id": "clinic",
  "title": { "en": "Clinic", "es": "Clínica" },
  "language": "en",
  "api_version": "1.0",
  "license": {
    "grace_days": 7,
    "allowed_when_expired": ["action:app.appointments.edit", "function:app.cancel_appointment"],
    "plans": {
      "basico": ["screen:app.reports", "query:app.income", "function:app.close_month"],
      "completo": []
    }
  }
}
```

- `grace_days` (0 a 90): los días en que todo sigue funcionando, con un aviso, al terminar la licencia.
- `allowed_when_expired`: lo que sigue funcionando vencida, para lo que no puede esperar o la ley obliga a registrar.
  Acciones que escriben (`action:app.<pantalla>.create`, `edit` o `delete`), funciones, herramientas y pasos de IA. Una
  función permitida escribe solo lo que nombra su `asks.writes`, así que conviene más «cancelar» como función que abrir
  toda la edición de una pantalla. Leer y exportar no se listan: siempre funcionan.
- `plans`: por nombre de plan, los átomos que ese plan **deja fuera**: pantallas, consultas, herramientas, funciones y
  pasos de IA. Los campos y las acciones siguen a su pantalla; un menú esconde solo lo que no se ve. Un plan con la
  lista vacía no deja nada fuera.
- Un plan que deja fuera una pantalla debe dejar fuera también sus consultas, herramientas y funciones: cada una se
  mira por sí misma.
- Una referencia a un átomo que la app no tiene es el aviso `license_unknown_atom`.

## Construirlo y probarlo

- **En la carpeta de la app el bloque no hace nada** (aviso `license_needs_system`): el sistema se desarrolla como app
  libre.
- La licencia vale en una instancia de una versión publicada. Cuando un sistema ya tiene una instancia con licencia en
  un motor, todas sus instancias ahí la llevan, diga lo que diga el archivo.
- Una versión que el servidor de licencias aún no conoce sigue operando, pero sus átomos nuevos quedan fuera del plan y
  nada vale como permitido vencido, hasta que se registre (`license_unregistered_version`, que la app le dice al dueño).
- Registra cada versión nueva, con su bloque, antes de que los negocios se actualicen a ella. Su tarjeta de registro,
  la que registras en el servidor de licencias, la da el motor donde está instalada: en su pantalla de personas,
  «Tarjeta de registro», de la versión que corre la app (una foto sin el bloque `license` se rechaza). Trae los
  planes: la pide el dueño, nunca la IA.
- Después publica la versión en el servidor de licencias como la que se ofrece: las licencias que emite la llevan como
  `offer`. El motor la trae solo y la comprueba; no cambia ninguna instancia, y las instancias nuevas siguen naciendo
  en la de antes hasta que se aplique. Para retirarla, deja de ofrecerla: se va al refrescarse las licencias.
- Aplicarla es un acto del dueño, en la pantalla de personas del motor (`updateSystem`). La página le dice a quien
  administra que la versión está lista, o por qué no se pudo traer; a un administrador le dice que solo el dueño la aplica.

## Qué muestra la página

Todo lo muestra la base, en el idioma de la persona, y lo mantiene al día sola: el aviso de gracia, la solo lectura y
dónde pagar, sin activar, sin lugar, una versión nueva lista para aplicar (a quien administra) y lo que no cuadra en
la licencia. A quien ocupa un lugar mientras el negocio mantiene viva su suscripción y ya pagó algún cobro, su cuenta de
VillApps está al corriente sin pagar la suya (Términos de Servicio, cláusula 12); se le dice que, con su permiso, puede
detener su cobro propio, cuando el servidor de licencias da la dirección; puede cerrar el aviso, y no vuelve mientras la
página siga abierta. Una
pantalla de captura no ofrece lo que el motor niega y dice por qué; un `403` dice el motivo de la licencia
(`EngineErrorNotice`).

Tus vistas propias no necesitan nada especial: pregunta a `useGrants()` antes de ofrecer una escritura
(`permissions.md`) y muestra los errores con `EngineErrorNotice`. Si una vista quiere decir más,
`useEngine().status?.license` es la licencia (`LicenseStatus`), ausente en una app libre. En una prueba,
`fake.setLicense({ state: 'expired' })` del `FakeEngine` pone una, y
`fake.deny('action:app.appointments.create', { rule: 'license_read_only' })` lo que niega.
