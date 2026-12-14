# Qué protege una entrada y qué ven las personas

Qué decirle a la persona sobre la seguridad de una entrada, y dónde se ve lo que llegó o se rechazó; parte de
`entry.md`.

Una entrada es un archivo `app/entries/<nombre>.json` (un átomo `entry`) que dice a qué pantalla de captura escribe y
qué campos acepta; una persona crea una liga de ella, y quien tiene la liga escribe esos campos y no lee nada
(`entry.md`).

## Qué protege y qué no

Díselo a la persona tal cual cuando pregunte, o cuando los datos sean delicados:

- **Lo enviado pasa por los servidores de VillApps, solo cifrado.** El navegador cifra el formulario para la llave de
  esa liga antes de enviarlo; los servidores guardan el mensaje sellado hasta que el motor lo recoge (30 días a lo más)
  y no pueden leerlo. El formulario mismo (su título, su introducción, sus títulos de campo y opciones) no es secreto.
- **La página del formulario la sirve VillApps**: el cifrado vale mientras VillApps sirva la página honesta.
- **El aviso de un `hook` existe en claro un instante** en la memoria de esos servidores, mientras se cifra: el otro
  servicio no puede cifrar para tu motor.
- **Una liga filtrada, en el peor caso, agrega un registro** (o escribe el suyo, si está atada a uno) que las personas
  ven que llegó por una entrada. Se puede revocar, y no lee nada.
- El motor no abre ningún puerto para esto: él va y recoge.

## Qué ven las personas

Lo que llegó es un registro normal, con `entry:app.intake` como autor, y la vista de Actividad lo muestra con la entrada
como quién y **Entrada de internet** como la vía. Crear y revocar ligas queda en la bitácora, que el dueño y los
administradores leen en las pantallas del motor. Lo rechazado nunca llega a la app: el dueño ve en la pantalla
**Entradas** del motor, por liga, por qué la revocó el motor si lo hizo, cuántos envíos se rechazaron y la última razón (`expired`, `used`, `unknown_field`,
`invalid_value`, `bad_signature`…), nunca los valores; `links()` trae las mismas cuentas (`rejected`, `last_rejection`)
a una página tuya.
