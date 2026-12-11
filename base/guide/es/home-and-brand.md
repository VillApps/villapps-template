# Portada, marca y cómo se acomoda una pantalla

## Portada

`home` en `app/menus/main.json`, junto a `entries`: hasta 12 accesos grandes, en ese orden.

```json fragment=menu-part
{
  "home": {
    "accesses": [
      { "screen": "app.deliveries", "icon": "table" },
      { "screen": "app.visits", "label": { "en": "New visit", "es": "Visita nueva" }, "icon": "calendar" }
    ]
  }
}
```

- «Pendiente de ti» siempre está, con toda pantalla que declara `pending` (`screen-pieces.md`): no se declara nunca.
- La app abre en la portada solo si `app/app.json` no tiene `home`; si lo tiene, la portada queda en el menú.
- Un acceso lo ve solo quien puede ver su pantalla, y no puede nombrar una oculta (regla `home_hidden_screen`).

## Marca

`brand` en `app/app.json`, cada clave opcional, y el logo como archivo en `app/brand/`:

```json fragment=app-part
{ "brand": { "company": "My company", "color": "#1f7a5c", "second_color": "#0f4d8a", "logo": "logo.svg" } }
```

```svg file=app/brand/logo.svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#1f7a5c"/></svg>
```

- Sale bajo la marca VillApps, que no se puede quitar. `color` es el acento; el texto que va encima y el tema oscuro se
  calculan por contraste. Cada color de la base sigue siendo una variable de CSS, así que tus vistas lo siguen.
- El logo es un PNG, JPEG, WebP o SVG por su contenido, de hasta 2 MB. Un SVG con `script`, `foreignObject`, un atributo
  `on…`, `javascript:` o una referencia fuera del archivo se rechaza (regla `brand_logo_svg_unsafe`).
- **La marca del dueño gana** sobre esta, entera. La pone en una pantalla del motor (tu página la abre con
  `openPanel("brand")`; la de una app de un servidor, también desde «Mis servidores» en su computadora); tú no puedes, y
  editar el archivo no cambia la suya.

## Cómo se acomodan la ficha y la lista

`layout` en una pantalla de captura pone sus bloques en una rejilla de 12 columnas. Sin ella la ficha se ve como siempre;
casi siempre basta.

```json fragment=screen-part
{
  "layout": {
    "form": [
      { "block": "client", "x": 0, "y": 0, "width": 8, "height": 2 },
      { "block": "status", "x": 8, "y": 0, "width": 4, "height": 2 },
      { "block": "notes", "x": 0, "y": 2, "width": 12, "height": 3 },
      { "block": "detail.app.delivery_lines", "x": 0, "y": 5, "width": 12, "height": 8 },
      { "block": "part_of", "x": 0, "y": 13, "width": 6, "height": 2, "hidden": true }
    ]
  }
}
```

- Un bloque es un campo por su nombre, o un detalle como `detail.<id de pantalla>`. `list` acomoda `table` y `panel`, solo
  en una pantalla con `panel`. Altos mínimos: 2 un campo, 4 un `file` o una `location`, 5 un `photo`, `video` o `audio`, 6 un
  detalle; en la lista, 4 la tabla y 2 el panel. Lo que queda sin lugar va al final, a lo ancho; una ventana angosta
  apila los bloques.
- Un bloque oculto conserva su caja, y el que se encima con uno anterior baja hasta quedar debajo de él: los ocultos van al
  final, o dejan un hueco.
- Un campo `required` sin `default`, y la tabla, no se pueden ocultar. Ocultar solo quita un campo de la ficha: **un campo
  lo protegen los permisos, no la disposición**.
- **El dueño acomoda en la propia pantalla** (Acomodar formulario), y lo suyo gana sobre el archivo, parte por parte,
  también después de que lo edites. Si tu disposición no se ve, es por eso: dilo; solo él la restablece, con ese mismo
  botón.
