# Referencia: el átomo app

Generada de `base/schemas/app.schema.json` con `npm run guide`. No edites esta página: no edites nada en `base/`.
Las descripciones vienen del contrato del motor y están en inglés.

Archivo: App atom (app/app.json)

The app's card: its id on this engine, its name, its default language and the minimum minor version of the local API it needs. Exactly one per app folder, at app/app.json.

## Propiedades

- `$schema` (opcional): `schemaPointer` (ver `reference/common`).
- `kind` (obligatoria): exactamente `app`.
- `id` (obligatoria): `appId` (ver `reference/common`).
- `title` (obligatoria): `localizedTitle` (ver `reference/common`).
- `description` (opcional): `localizedDescription` (ver `reference/common`).
- `language` (obligatoria): `languageTag` (ver `reference/common`). Default language of the app: texts without this language fall back to it, and engine messages use it when the caller sends no Accept-Language.
- `api_version` (obligatoria): texto, patrón `^1\.(0|[1-9][0-9]{0,3})$`. Minimum version of the local API this app needs, "1.<minor>". The engine refuses to load an app that needs a newer minor than it serves (rule api_version_unsupported).
- `home` (opcional): `atomId` (ver `reference/common`). Screen opened first. Default: the first screen of the main menu; added within v1: when the main menu declares home, the home page.
- `currency` (opcional): objeto, al menos 1. Added within v1 (capability field-types-2). How currency fields are shown in this app: the currency (ISO 4217; without it, $) and 0 or 2 decimals (default 2). It changes only how a value is shown: currency is always stored with two decimals. A code outside the engine's table keeps the last valid file (rule unknown_currency).
  - `code` (opcional): `currencyCode` (ver `reference/common`).
  - `decimals` (opcional): uno de `0`, `2`.
- `suggested_grants` (opcional): `suggestedGrants` (ver `reference/common`).
- `brand` (opcional): objeto, al menos 1. Added within v1 (app-state.yaml, capability screen-pieces). The brand of the app's owner: company name, accent colour and logo, each optional. It shows under the VillApps brand, which is always on top and cannot be removed. The brand the owner sets wins over this one as a whole, and no edit of this file changes it (getBrand, setBrand).
  - `company` (opcional): `company` (abajo).
  - `color` (opcional): `color` (abajo). Accent of the app: buttons, focus, links, chips and the first two series of the charts. The text over it is chosen by contrast and the dark theme uses a lighter variant.
  - `second_color` (opcional): `color` (abajo). Second tone of the gradient. Default: derived from color.
  - `logo` (opcional): texto, patrón `^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$`. Name of a file in app/brand/ (a regular file, no link; rule brand_logo_missing). PNG, JPEG, WebP or SVG told by its content, whatever its extension says and, unless it is SVG, with a whole header that tells its size (rule brand_logo_type), up to 2 MB, 2097152 bytes, and 4096 pixels a side (rule brand_logo_too_large). An SVG is refused (rule brand_logo_svg_unsafe, with the reason in the message) unless it is UTF-8 and, without its XML declaration, comments and doctype, one svg element, and when it has a script, foreignObject, handler or listener element, an on* attribute or the text javascript:, in any case; also refused: a reference to anything outside the file (only #fragment and data: images that are not SVG), entities, processing instructions, elements of another vocabulary that run or load (HTML), a declared encoding other than UTF-8, and one nested or grown past what a logo needs (256 levels, 200000 nodes). A file that breaks a rule keeps the app's last valid version, with the diagnostic on /brand/logo.
- `license` (opcional): `license` (abajo).

## Partes usadas arriba

### company

As it must be seen, not translated. texto, de 1 a 60 caracteres.

### color

texto, patrón `^#[0-9a-fA-F]{6}$`.

### license

Added within v1 (license.yaml): what the maker of a system declares for selling it with a license. It does nothing in an app registered from a folder (warning license_needs_system); in the photo of a system it makes its instances licensed. It only declares: the license server registers it with each version of the system, and the engine enforces the signed license, never this file. A reference to an atom the system does not have is a warning (license_unknown_atom). An own layer cannot carry it (layer_license_key).

#### Propiedades

- `grace_days` (obligatoria): entero, de 0 a 90. Days everything still works, with a warning, after the license ends.
- `allowed_when_expired` (opcional): lista de `allowedRef` (abajo), a lo más 500 elementos, sin repetidos. What still works once expired (cancelling, closing, what the law obliges to record): actions that write, functions, tools and AI steps. Viewing, querying, exporting and backing up always work and are not listed.
- `plans` (opcional): objeto, claves: texto, patrón `^[a-z][a-z0-9_-]{0,40}$`, → lista de `plannedRef` (abajo), a lo más 2000 elementos, sin repetidos, a lo más 20. By plan name, the atoms that plan leaves out. A plan with an empty list, or that is not named here, leaves out nothing.

### allowedRef

An action that writes, a function, a tool or an AI step. texto, patrón `^((function|tool|ai-step):[a-z][a-z0-9]{0,15}\.[a-z][a-z0-9_]{0,40}|action:[a-z][a-z0-9]{0,15}\.[a-z][a-z0-9_]{0,40}\.(create|edit|delete))$`.

### plannedRef

What a plan may leave out: a screen, a query, a tool, a function, an AI step, a load, an external source or an entry from the internet (with its screen out, a load and an entry are out too; with its source out, so is a query that reads it). texto, patrón `^(screen|query|tool|function|ai-step|load|source|entry):[a-z][a-z0-9]{0,15}\.[a-z][a-z0-9_]{0,40}$`.
