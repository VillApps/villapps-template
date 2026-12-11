# VillApps template

An open template for apps that run on the VillApps engine. An app is changed by editing files in `app/`, by a person or
by the AI that person works with; the engine, a separate program, stores the data and enforces the permissions the
person sets.

This repository is either the template itself or an app made from it: every app is a git copy of the template. The
files at the root, this one included, belong to the template and arrive with its updates: do not edit them in an app.
What a particular app is for goes in `app/README.md`; its notes for AIs, in `app/AGENTS.md`.

## Said up front

- **This is an open template on a closed engine.** The template is open, under the Apache License 2.0. The engine is
  closed, free of charge, and has its own license of use. An app does not work without the engine installed.
- **The code of the template was written by an AI, and no outside party has audited it.** It comes "as is", with no
  warranty.
- **Running a repository from someone you do not know is running their code.** Read it before `npm install` and
  before `npm run dev`.
- **What leaves the machine.** With the engine installed, no account, no map accepted and no AI or source connected,
  the engine sends out only its update check (its version and the type of computer) and, when there is a new
  version, the download of that version from the same server, before anyone approves installing it. The server sees
  the network address the requests come from and does not store it.

All of it, with the detail, is in the guide: [`base/guide/en/what-this-is.md`](base/guide/en/what-this-is.md)
(Spanish: [`base/guide/es/what-this-is.md`](base/guide/es/what-this-is.md)).

## Run it

It needs Node.js 22.12 or later and the VillApps engine installed.

```sh
npm install
npm run dev      # starts the app
npm run check    # the engine checks every file of app/ and TypeScript checks the code
```

In a bare copy of the template `app/` holds only `package.json`, so there is no app yet: `npm run dev` and
`npm run check` say so. `npm run example` starts the example app of the template, with example data.

## Where to get the engine

The engine is not in this repository. It is a separate program, closed and free of charge, also for a business, that
is installed with its own installer and comes with its own license of use. Running it on one machine, without adding
people or sharing, needs no account.

If the engine is not installed, `npm run dev` and `npm run check` stop and say where to download it. If it is
installed somewhere else, point the `VILLAPPS_ENGINE` environment variable at its program.

## What is where

- `app/` is the app: its declarations, its own screens and field types, and its libraries in `app/package.json`. It
  belongs to whoever makes the app.
- `base/` is the template. In an app it arrives with `git pull --no-rebase --no-edit base main` and is not edited.
  Its documentation is [`base/README.md`](base/README.md).
- The guide, written for AIs and readable by anyone, is [`base/guide/`](base/guide/README.md), in English and in
  Spanish. It assumes no particular AI and no particular country. [`AGENTS.md`](AGENTS.md) is the short entry for an
  AI.

## License

The template — `base/` and the files at the root — is under the Apache License 2.0: the text is in
[`LICENSE`](LICENSE) and the copyright holder in [`NOTICE`](NOTICE).

`app/` belongs to whoever makes the app, who may give it any license they choose by putting it in `app/LICENSE`.

The engine is not open and is not under the Apache License: it has its own license of use, which comes with it.

## Trademarks, contributing and security

- [Trademark policy](base/TRADEMARKS.md): what you can and cannot do with the VillApps names and logo.
- [Contributing](base/CONTRIBUTING.md): how a contribution travels, and the contribution agreement it needs.
- [Security policy](base/SECURITY.md): how to report a vulnerability in private.
