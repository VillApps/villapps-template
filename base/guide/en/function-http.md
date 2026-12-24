# Calling another service, with a key

How an action with code calls a service on the internet with `ctx.http`, and uses a key it never sees. It belongs to
`function.md`.

When the action has to ask something of a service on the internet, it calls it with `ctx.http`, and if that service
needs a key, the code uses `ctx.secret` and never sees the key. The action is `app/functions/<name>/function.json` with
its `main.js`, and the owner approves what it asks for (`asks`) before it runs.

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

- `asks.hosts` lists each `host:port` it may call, exactly: `api.example.com:443` lets `https://api.example.com/…`
  through and nothing else (not `www.api.example.com`, not port 8443, not `http://`, which is port 80). A call
  anywhere else is refused with `function_host_not_asked` and nothing leaves the computer.
- `ctx.http(url, { method, headers, body, basic })` answers `{ status, headers, body }`, with the body as text
  (`JSON.parse(answer.body)` for JSON). `method` is `GET` by default; `body` is a text, or any other value that goes
  as JSON; `basic: { user, password }` makes the basic sign-in header for you. Do not set `Host`, `Content-Length`
  or `Connection`: the engine does.
- **No redirects.** A `3xx` comes back as the answer; the engine never follows it to another address.
- **No local or private addresses.** A name that leads to this computer or to the local network (`localhost`,
  `192.168.…`, `10.…` and the like) is refused with `function_host_private`. Use the service's public name. The one
  exception is an IP address written as such in `hosts` (`"192.168.1.20:8080"`, `"127.0.0.1:18690"`): the owner
  approves exactly that address, so the call goes through.
- **Answers up to 10 MiB** (change it in `limits.md`), within the run's time (`function_http_response_too_large`, `function_http_timeout`).
- **Keys.** Each key goes in `asks.secrets` with its `name`, a `label` that tells the owner what it is, and the one
  `host` it is for (which must also be in `hosts`). The owner types it on the engine's screen, never in a chat, a file
  or the app: do not ask for it, write it or put it in `app/`. Until every key is typed the action shows
  `missing_secrets` and does not run.
- **The code never sees a key.** `ctx.secret(name)` gives a stand-in text. Put it, as it is, in the address, a header,
  the body or `basic`: the engine swaps it for the key only when the call goes **over `https` to that key's own
  `host:port`**. Toward any other address, or over `http`, the call does not go out (`function_secret_wrong_host`,
  `function_secret_needs_https`). Do not cut, encode or change the stand-in: changed, it goes out as it is, and the
  key does not. Whatever comes back (the answer, the log, the result, an error) has the key crossed out as
  `[secret]`, also when the service sends it back.
- **What is left: guessing.** The crossing out shows when a text is the key, so code the owner approved can test
  guesses of a short or common key: send each guess to an approved service that echoes what it receives (or save it
  in its own data and read it back) and see whether it comes back as `[secret]`. Tell the owner to use long random
  keys, the ones the service generates, and to approve only services they trust.
- **What is left: echoes.** The crossing out only catches the key and its usual encodings. A service that sends back
  what it receives, even transformed (reversed, encoded another way, compressed, cut into pieces), lets the action's
  code read the key. Tell the owner to approve a key only for a service they trust, and to use a long key generated
  by that service.
