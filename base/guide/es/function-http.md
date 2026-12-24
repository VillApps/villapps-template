# Llamar a otro servicio, con una llave

Cómo una acción con código llama a un servicio de internet con `ctx.http` y usa una llave que nunca ve. Pertenece a
`function.md`.

Cuando la acción tiene que preguntarle algo a un servicio de internet, lo llama con `ctx.http`, y si ese servicio pide
una llave, el código usa `ctx.secret` y nunca ve la llave. La acción es `app/functions/<nombre>/function.json` con su
`main.js`, y el dueño aprueba lo que pide (`asks`) antes de que corra.

```json file=app/functions/check_address/function.json
{
  "$schema": "../../../base/schemas/function.schema.json",
  "kind": "function",
  "id": "app.check_address",
  "title": { "en": "Check an address", "es": "Revisar una dirección" },
  "description": { "en": "Asks the address service whether a postal code exists.", "es": "Pregunta al servicio de direcciones si un código postal existe." },
  "input": {
    "type": "object",
    "required": ["postal_code"],
    "properties": { "postal_code": { "type": "string", "maxLength": 12 } }
  },
  "asks": {
    "hosts": ["api.example.com:443"],
    "secrets": [
      { "name": "address_key", "label": { "en": "Key of the address service", "es": "Llave del servicio de direcciones" }, "host": "api.example.com:443" }
    ]
  }
}
```

```js file=app/functions/check_address/main.js
export default async function (ctx) {
  const key = await ctx.secret('address_key')
  const code = encodeURIComponent(ctx.input.postal_code)
  const answer = await ctx.http(`https://api.example.com/v1/postal-codes/${code}`, {
    headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
  })
  if (answer.status === 404) return { exists: false }
  if (answer.status !== 200) throw new Error(`The address service answered ${answer.status}`)
  const found = JSON.parse(answer.body)
  return { exists: true, city: found.city }
}
```

- `asks.hosts` lista cada `host:puerto` al que puede llamar, exacto: `api.example.com:443` deja pasar
  `https://api.example.com/…` y nada más (ni `www.api.example.com`, ni el puerto 8443, ni `http://`, que es el puerto
  80). Una llamada a cualquier otro lado se niega con `function_host_not_asked` y nada sale de la computadora.
- `ctx.http(url, { method, headers, body, basic })` contesta `{ status, headers, body }`, con el cuerpo en texto
  (`JSON.parse(answer.body)` para JSON). `method` es `GET` por omisión; `body` es un texto, o cualquier otro valor, que
  va como JSON; `basic: { user, password }` arma por ti la cabecera de entrada básica. No pongas `Host`,
  `Content-Length` ni `Connection`: los pone el motor.
- **Sin redirecciones.** Un `3xx` vuelve como respuesta; el motor nunca lo sigue a otra dirección.
- **Sin direcciones locales ni privadas.** Un nombre que lleva a esta computadora o a la red local (`localhost`,
  `192.168.…`, `10.…` y parecidas) se niega con `function_host_private`. Usa el nombre público del servicio. La
  única excepción es una dirección IP escrita tal cual en `hosts` (`"192.168.1.20:8080"`, `"127.0.0.1:18690"`): el
  dueño aprueba exactamente esa dirección, así que la llamada pasa.
- **Respuestas de hasta 10 MiB** (se cambia en `limits.md`), dentro del tiempo de la corrida (`function_http_response_too_large`,
  `function_http_timeout`).
- **Llaves.** Cada llave va en `asks.secrets` con su `name`, un `label` que le dice al dueño qué es, y el único `host`
  al que sirve (que también va en `hosts`). El dueño la escribe en la pantalla del motor, nunca en un chat, un archivo
  o la app: no la pidas, no la escribas ni la pongas en `app/`. Mientras falte alguna, la acción dice
  `missing_secrets` y no corre.
- **El código nunca ve una llave.** `ctx.secret(name)` da un texto que la representa. Ponlo, tal cual, en la
  dirección, una cabecera, el cuerpo o `basic`: el motor lo cambia por la llave solo cuando la llamada va **por
  `https` al `host:puerto` de esa llave**. Hacia cualquier otra dirección, o por `http`, la llamada no sale
  (`function_secret_wrong_host`, `function_secret_needs_https`). No recortes, codifiques ni cambies ese texto:
  cambiado, sale tal cual, y la llave no. Lo que vuelve (la respuesta, la bitácora, el resultado, un error) trae la
  llave tachada como `[secret]`, también si el servicio la devuelve.
- **Lo que queda: adivinar.** El tachado deja ver cuándo un texto es la llave, así que un código que el dueño aprobó
  puede probar candidatos de una llave corta o común: mandar cada uno a un servicio aprobado que repite lo que recibe
  (o guardarlo en sus propios datos y leerlo de vuelta) y ver si vuelve como `[secret]`. Dile al dueño que use llaves
  largas al azar, las que genera el servicio, y que apruebe solo servicios de confianza.
- **Lo que queda: el eco.** El tachado solo atrapa la llave y sus codificaciones comunes. Un servicio que devuelve lo
  que recibe, aunque sea transformado (al revés, codificado de otra forma, comprimido, en pedazos), deja que el
  código de la acción lea la llave. Dile al dueño que apruebe una llave solo para un servicio de confianza y que use
  una llave larga generada por ese servicio.
