# Referencia: el átomo menu

Generada de `base/schemas/menu.schema.json` con `npm run guide`. No edites esta página: no edites nada en `base/`.
Las descripciones vienen del contrato del motor y están en inglés.

Archivo: Menu atom (app/menus/<name>.json; the app menu is app/menus/main.json)

Menus are never granted: an entry is shown only when the caller may view its target screen, and a group is shown only when at least one of its items is.

## Propiedades

- `$schema` (opcional): `schemaPointer` (ver `reference/common`).
- `kind` (obligatoria): exactamente `menu`.
- `id` (obligatoria): `atomId` (ver `reference/common`).
- `aliases` (opcional): `aliases` (ver `reference/common`).
- `title` (opcional): `localizedTitle` (ver `reference/common`).
- `entries` (obligatoria): lista de `entry` (abajo), de 1 a 20 elementos.
- `home` (opcional): objeto. Added within v1 (app-state.yaml, capability screen-pieces). The home page of the app: up to 12 large accesses, in this order, and "Pending for you" (the screens that declare pending and have something pending for whoever looks, always there and never declared here; getHome). Only in the app menu (app.main). An access names a screen that exists (unknown_reference), that is not hidden (rule home_hidden_screen) and only once (duplicate_id); like a menu entry, it is never granted and shows only to who may view its screen. With it, the app opens on the home page when app.json names no home screen.
  - `accesses` (obligatoria): lista de `access` (abajo), de 1 a 12 elementos.

## Reglas por caso

- Cuando `home` está presente:
  - `id`: exactamente `app.main`

## Partes usadas arriba

### access

One large access of the home page. label: default the screen's title.

#### Propiedades

- `screen` (obligatoria): `atomId` (ver `reference/common`).
- `label` (opcional): `localizedLabel` (ver `reference/common`).
- `icon` (opcional): `icon` (abajo).

### icon

Built-in icon names. uno de `home`, `report`, `table`, `chart`, `source`, `document`, `box`, `money`, `people`, `calendar`, `folder`, `gear`, `tag`, `refresh`, `export`.

### leaf

#### Propiedades

- `label` (obligatoria): `localizedLabel` (ver `reference/common`).
- `icon` (opcional): `icon` (abajo).
- `screen` (obligatoria): `atomId` (ver `reference/common`).

### entry

Either a link to a screen or a group of links (one level).

#### Propiedades

- `label` (obligatoria): `localizedLabel` (ver `reference/common`).
- `icon` (opcional): `icon` (abajo).
- `screen` (opcional): `atomId` (ver `reference/common`).
- `items` (opcional): lista de `leaf` (abajo), de 1 a 20 elementos.

#### Reglas por caso

- Exactamente una de estas formas: `screen` o `items`
