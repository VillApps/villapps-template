# Producción: cuando la app no sigue a la carpeta

Una app está **en obra** (el motor sigue la carpeta; todo lo que guardas se ve) o **en producción** (corre de una foto de
`app/`, `base/` y la página construida, y nada de lo que cambies en la carpeta surte efecto).

Antes de construir, pregúntale a la herramienta `production` del motor:

```text
{ "action": "status" }
```

- `mode` es `works` (obra) o `production`. En producción, `differs` lista los archivos de la carpeta que no son los que
  corren: tus ediciones están ahí, esperando, sin perderse. **No digas que un cambio está hecho**: di que la app está en
  producción y que se verá cuando el dueño vuelva a obra.
- Capturar, las cargas, exportar, los avisos, las acciones con código aprobadas, los permisos y las personas siguen como
  siempre. Las cargas y las fuentes corren como están en la foto; solo los archivos de `app/data/` son los de la carpeta
  (son datos), salvo los que una acción pide en `asks.files`, que son los de la foto.

## Cerrar la obra

Cuando la persona pide poner la app en producción:

```sh
npm run check
npm run build
```

```text
{ "action": "close" }
```

Es un paso. Se niega con su regla si la página no está construida (`production_needs_page`), si un archivo tiene errores
(`production_has_errors`) o si un cambio espera a la persona (`production_pending_changes`).

## Volver a obra

Solo si la persona lo pide, y en dos llamadas. La primera solo dice qué cambiaría; la segunda lleva el nombre exacto de la
app y deja una petición:

```text
{ "action": "reopen" }
{ "action": "reopen", "confirm": "My app", "note": "To add the field the store asked for." }
```

**Tú no puedes confirmarla.** La confirma el dueño, en la pantalla de producción del motor (el modo, al pie del menú).
Mientras, la app sigue en producción. Al volver, lo que agrega o amplía se aplica, lo que quita datos espera su propia
confirmación (`data-loss.md`), y la app dice que la pidió la IA. Para poner en producción una versión más nueva: vuelve,
revísala y cierra otra vez.
