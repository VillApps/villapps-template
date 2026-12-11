# What not to touch, and why

| Do not touch | Why | Instead |
|---|---|---|
| anything in `base/` | it arrives with every update of the base: an edit is overwritten or makes the update conflict, and `npm run check` lists it | your own file in `app/` (a view, a field type, a text with the same key) |
| `base/example/` | it is the model of the base and is replaced on updates | copy what you need into `app/` |
| the root `package.json`, `package-lock.json` by hand, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `.gitattributes` | they belong to the base | libraries: `npm install <lib> -w app`; ignores: `app/.gitignore` |
| the root `README.md` and `AGENTS.md` | they belong to the base like every file at the root; `AGENTS.md` is the entry of every AI and stays a short pointer | what the app is for: `app/README.md`; notes of this app for AIs: `app/AGENTS.md` |
| `LICENSE` and `NOTICE` at the root | they are the license of the template and its copyright holder, and must stay with every copy | the license of the app itself: `app/LICENSE` (`what-this-is.md`) |
| the engine, its program and its data folder | it holds the person's data and enforces their permissions; nothing in the app needs it changed | atom files in `app/` |
| the database | the app never touches it directly | queries (`own-view.md`), capture screens and loads (`load.md`) |
| passwords and keys of an external database | only the owner types them, on the engine's Sources screen | a source without them (`source.md`) |
| permissions | they are the person's decision | `suggested_grants` in a file, and tell the person (`permissions.md`) |

Every file at the root of the repository belongs to the base; the app describes itself inside `app/`: `app/README.md`
says what the app is for.

## If you think the base is wrong

Do not patch it. Work around it in `app/` and tell the person what you found, in plain words, so it can be reported
to whoever maintains the base. If the base really was edited, `npm run check` lists the files; after an update,
`git checkout --theirs <file>` (during the conflict) or `git checkout base/main -- <file>` brings the base's version
back.

## Generated files of the base

The reference pages of this guide (`<language>/reference/`) are generated from `base/schemas/` with `npm run guide`,
and `base/manifest.json` with `npm run manifest`. Both are run only by whoever maintains the base, never in an app.
