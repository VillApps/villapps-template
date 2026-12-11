# Home page, brand and how a screen is arranged

## Home page

`home` in `app/menus/main.json`, next to `entries`: up to 12 large accesses, in that order.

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

- "Pending for you" is always there, with every screen that declares `pending` (`screen-pieces.md`): never declare it.
- The app opens on the home page only when `app/app.json` has no `home`; with one, the home page stays in the menu.
- An access shows only to who may view its screen, and cannot name a hidden one (rule `home_hidden_screen`).

## Brand

`brand` in `app/app.json`, each key optional, and the logo as a file in `app/brand/`:

```json fragment=app-part
{ "brand": { "company": "My company", "color": "#1f7a5c", "second_color": "#0f4d8a", "logo": "logo.svg" } }
```

```svg file=app/brand/logo.svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#1f7a5c"/></svg>
```

- It shows under the VillApps brand, which cannot be removed. `color` is the accent; the text over it and the dark theme
  are worked out by contrast. Every colour of the base is still a CSS variable, so your views follow it.
- The logo is a PNG, JPEG, WebP or SVG told by its content, up to 2 MB. An SVG with `script`, `foreignObject`, an `on…`
  attribute, `javascript:` or a reference outside the file is refused (rule `brand_logo_svg_unsafe`).
- **The owner's brand wins** over this one as a whole. They set it on an engine screen (your page opens it with
  `openPanel("brand")`; that of a server's app, also from "My servers" on their computer); you cannot, and editing the
  file does not change theirs.

## How the form and the list are arranged

`layout` in a capture screen puts its blocks on a grid of 12 columns. Without it the form shows as always; that is usually
enough.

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

- A block is a field by its name, or a detail as `detail.<screen id>`. `list` arranges `table` and `panel`, only on a
  screen with `panel`. Minimum heights: 2 a field, 4 a `file` or a `location`, 5 a `photo`, `video` or `audio`, 6 a
  detail; in the list, 4 the table and 2 the panel. What is left without a place goes at the end, full width; a narrow
  window stacks the blocks.
- A hidden block keeps its box, and a block that overlaps an earlier one moves below it: put the hidden ones last, or they
  leave a gap.
- A `required` field without a `default`, and the table, cannot be hidden. Hiding only takes a field off the form:
  **permissions, not layout, protect a field**.
- **The owner arranges on the screen itself** (Arrange form), and what they arrange wins over the file, part by part, also
  after you edit it. If your layout does not show, that is why: say so; only they can reset it, with that same button.
