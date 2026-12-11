# Reference: the menu atom

Generated from `base/schemas/menu.schema.json` by `npm run guide`. Do not edit this page: edit nothing in `base/`.

File: Menu atom (app/menus/<name>.json; the app menu is app/menus/main.json)

Menus are never granted: an entry is shown only when the caller may view its target screen, and a group is shown only when at least one of its items is.

## Properties

- `$schema` (optional): `schemaPointer` (see `reference/common`).
- `kind` (required): exactly `menu`.
- `id` (required): `atomId` (see `reference/common`).
- `aliases` (optional): `aliases` (see `reference/common`).
- `title` (optional): `localizedTitle` (see `reference/common`).
- `entries` (required): list of `entry` (below), from 1 to 20 items.
- `home` (optional): object. Added within v1 (app-state.yaml, capability screen-pieces). The home page of the app: up to 12 large accesses, in this order, and "Pending for you" (the screens that declare pending and have something pending for whoever looks, always there and never declared here; getHome). Only in the app menu (app.main). An access names a screen that exists (unknown_reference), that is not hidden (rule home_hidden_screen) and only once (duplicate_id); like a menu entry, it is never granted and shows only to who may view its screen. With it, the app opens on the home page when app.json names no home screen.
  - `accesses` (required): list of `access` (below), from 1 to 12 items.

## Rules by case

- When `home` is present:
  - `id`: exactly `app.main`

## Parts used above

### access

One large access of the home page. label: default the screen's title.

#### Properties

- `screen` (required): `atomId` (see `reference/common`).
- `label` (optional): `localizedLabel` (see `reference/common`).
- `icon` (optional): `icon` (below).

### icon

Built-in icon names. one of `home`, `report`, `table`, `chart`, `source`, `document`, `box`, `money`, `people`, `calendar`, `folder`, `gear`, `tag`, `refresh`, `export`.

### leaf

#### Properties

- `label` (required): `localizedLabel` (see `reference/common`).
- `icon` (optional): `icon` (below).
- `screen` (required): `atomId` (see `reference/common`).

### entry

Either a link to a screen or a group of links (one level).

#### Properties

- `label` (required): `localizedLabel` (see `reference/common`).
- `icon` (optional): `icon` (below).
- `screen` (optional): `atomId` (see `reference/common`).
- `items` (optional): list of `leaf` (below), from 1 to 20 items.

#### Rules by case

- Exactly one of these forms: `screen` or `items`
