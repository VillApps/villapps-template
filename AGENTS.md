# AGENTS.md

This repository is a VillApps app: an open template (`base/`) plus the app itself (`app/`), running on the VillApps
engine, a separate program that stores the data and enforces the permissions the person sets.

- **Work only in `app/`.** Never edit `base/`, the files at the root of this repository or the engine: they arrive
  with updates of the base, and an edit there is lost or makes the update conflict.
- **The guide is `base/guide/`**: start with `base/guide/en/start.md` (Spanish: `base/guide/es/start.md`). It has a
  recipe for each kind of request and a reference of every file, generated from `base/schemas/`.
- **The commands:**
  - `npm run check`: the engine checks every file of `app/` and TypeScript checks the code.
  - `npm test -- <piece>`: the short tests of one piece, e.g. `npm test -- app/screens/<name>`.
  - `npm run dev`: starts the app, only if it is not running already (saved files show in the open app by themselves).
  - `npm run photo -- --version <x.y.z>`: with everything committed, builds the page and leaves a photo of the app in `.villapps/photos/<x.y.z>/` (`--out <folder>` to choose another); it prints a JSON line with the result.
- **At the start, read the blueprint summary; after each change, note what was done and what follows** (`base/guide/en/pick-up.md`).
- What this particular app is for goes in **`app/README.md`**, and its notes for AIs (its conventions) in
  **`app/AGENTS.md`**: both are the app's. The root `README.md` and this file belong to the base.

Este repositorio es una app de VillApps. Trabaja solo en `app/`; la guía en español empieza en `base/guide/es/start.md`.
