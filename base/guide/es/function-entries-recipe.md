# Receta: avísame cuando alguien entre desde una computadora nueva

«Avísame cuando alguien entre desde una computadora nueva, por internet o fuera de horario»: la receta entera.
Pertenece a `function.md`; lo que hacen `triggers.entries`, `ctx.event` y `ctx.notify` está en `function-entries.md`.

La acción corre sola en cada entrada (`entered`) y en cada entrada negada (`refused`); `ctx.event` trae `type`,
`name`, `group`, `device` (`{ id, name, system, new }`), `route`, `phone`, `at` (UTC), `local` (la hora de pared de la
máquina) y `rule`. `ctx.notify` pide `"notify": true` en `asks` y un texto de 140 caracteres como máximo.

Solo toca `app/`: una pantalla que guarda cada entrada y una acción que la escribe y avisa cuando importa. La pantalla
no lleva `notices`: la acción decide a quién se avisa (los avisos manuales funcionan en una pantalla sin ellos, salvo
que el dueño haya apagado sus avisos).

```json file=app/screens/entries/screen.json
{
  "$schema": "../../../base/schemas/screen.schema.json",
  "kind": "screen",
  "id": "app.entries",
  "title": { "en": "Entries", "es": "Entradas" },
  "table": "entries",
  "fields": [
    { "name": "who", "label": { "en": "Who", "es": "Quién" }, "type": "text", "max": 120 },
    { "name": "group", "label": { "en": "Group", "es": "Grupo" }, "type": "text", "max": 60 },
    { "name": "device", "label": { "en": "Device", "es": "Dispositivo" }, "type": "text", "max": 120 },
    { "name": "new_device", "label": { "en": "New device", "es": "Dispositivo nuevo" }, "type": "boolean", "default": false },
    { "name": "route", "label": { "en": "Route", "es": "Ruta" }, "type": "choice", "options": ["local", "private_network", "internet"] },
    { "name": "phone", "label": { "en": "Phone", "es": "Teléfono" }, "type": "boolean", "default": false },
    { "name": "entered_at", "label": { "en": "When", "es": "Cuándo" }, "type": "datetime" },
    { "name": "refused_rule", "label": { "en": "Refused because", "es": "Rechazada por" }, "type": "text", "max": 120 },
    { "name": "summary", "label": { "en": "Summary", "es": "Resumen" }, "type": "text", "max": 140 }
  ],
  "list": { "columns": ["id", "entered_at", "who", "device", "route", "summary"], "order": { "column": "id", "dir": "desc" } }
}
```

```json file=app/functions/notify_entries/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.notify_entries",
  "title": { "en": "Notify entries", "es": "Avisar entradas" },
  "description": { "en": "Keeps each entry or refusal and tells the owner when it is a new device, comes over the internet, is outside hours or was refused.", "es": "Guarda cada entrada o rechazo y avisa al dueño si es un dispositivo nuevo, llega por internet, es fuera de horario o fue rechazada." },
  "triggers": { "entries": { "events": ["entered", "refused"] } },
  "asks": {
    "writes": [{ "screen": "app.entries", "actions": ["create"] }],
    "notify": true
  }
}
```

```js file=app/functions/notify_entries/main.js
const WORK_DAYS = [1, 2, 3, 4, 5]
const WORK_FROM = 8
const WORK_TO = 18

export default async function (ctx) {
  const e = ctx.event
  const outsideHours = !WORK_DAYS.includes(e.local.weekday) || e.local.hour < WORK_FROM || e.local.hour >= WORK_TO
  const reasons = []
  if (e.type === 'refused') reasons.push('refused')
  if (e.device.new === true) reasons.push('new device')
  if (e.route === 'internet') reasons.push('internet')
  if (e.outside_hours ?? outsideHours) reasons.push('outside hours')

  const device = e.device.name ?? ''
  const summary = `${e.name} (${e.group}), ${device}, ${e.route}${reasons.length ? ': ' + reasons.join(', ') : ''}`.slice(0, 140)
  const values = {
    who: e.name,
    group: e.group,
    device,
    new_device: e.device.new === true,
    route: e.route,
    phone: Boolean(e.phone),
    entered_at: e.at,
    summary,
  }
  if (e.rule) values.refused_rule = e.rule
  const created = await ctx.records.create('app.entries', values)
  if (reasons.length === 0) return { notified: false }

  await ctx.notify('app.entries', created.record.id, { to: ['owner'], text: summary })
  return { notified: true, reasons }
}
```

- **Dile a la persona, en palabras llanas**, qué la espera: que la acción `app.notify_entries` necesita su aprobación en
  la pantalla del motor (mostrará que escribe `app.entries`, avisa y corre en cada entrada) y **con qué grupo debe
  correr**. Tiene que ser un grupo que vea `app.entries`; si corre con el grupo de la IA, la IA puede leer lo que la
  acción guarda (nombres, dispositivos, rutas). Cualquier cambio posterior al código la devuelve a esperar aprobación.
- Primero se guarda el registro y después sale el aviso: si el aviso se niega (un tope, avisos apagados), la corrida
  falla pero la entrada queda guardada.
- **Fuera de horario** lo calcula la acción: `WORK_DAYS` (0 es domingo), `WORK_FROM` y `WORK_TO`, arriba de `main.js`,
  son los días y las horas de trabajo, en la hora local de la máquina donde corre el motor; cámbialos por los del
  negocio. La acción los compara con `e.local.weekday` y `e.local.hour`; `e.at` y `Date` son UTC.
- Agrega los campos a la pantalla antes que la acción: `ctx.records.create` rechaza un valor que no cabe.
- **Pruébala.** Las pruebas de `function-test.md` no corren el código: tras aprobarla, entra una vez desde una computadora o
  un teléfono que no sea del dueño y mira la lista y el aviso.
