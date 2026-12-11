# What this is, said up front

Read this once before you change or run anything, and tell the person what matters to them in plain words.

## An open template on a closed engine

- **The template is open.** `base/` and the files at the root of the repository are published under the Apache
  License 2.0. Anyone may read, copy, change and share them under that license.
- **The engine is closed and free of charge.** `villapps-engine` is a separate program, delivered compiled, that
  stores the data and enforces the permissions. Its source is not in this repository and is not published. It has its
  own license of use, which comes with it, and it costs nothing, also for a business. What is published about it is
  its contract: the rules of every file and its local API (`base/schemas/`, `base/sdk/`).
- An app made from this template does not work without the engine installed on the machine.

## The code was written by an AI

The code of this template was written by an AI, directed and tested by its maintainer. **No outside party has audited
it.** It has tests, and the engine checks every file and every write, but that is not an audit. The license gives it
"as is", with no warranty. Say so if the person plans to rely on it for something that matters, and read the code you
depend on.

## Running someone else's repository runs their code

An app is a repository, and a repository holds code that runs on the machine. `npm install` downloads the libraries
its `package.json` files name, `app/package.json` included, and runs their install scripts. `npm run dev` and the
other commands run programs of the repository with the person's user. Own views and field types run in the app's
window, and an action with code runs in a process of the engine once the owner approves it.

- A repository from someone the person does not know is that person's code. **Read it before `npm install` and
  before `npm run dev`**: `app/`, and whether `base/` and the root were changed.
- `npm run check` lists the files of `base/` that differ from `base/manifest.json`. That only shows a change against
  the manifest that came in the same repository: whoever changed `base/` could change the manifest too. Compare
  against the public repository of the template when it matters.
- The engine asks the person to approve an app the first time it runs, and enforces the permissions the person sets on
  everything that goes through it. It does not confine what the code of a repository does outside it.

## What leaves the machine

This is what the engine and the code of the base send out. It was checked against the engine's code.

**With the engine installed, no VillApps account, no map accepted, and no AI or source connected, the engine sends
out only its update check and, when there is a new version, the download of that version from the same server:**

- An engine installed with its installer asks VillApps Labs whether there is a new version at most once per day (the
  day of UTC). It looks whether it is time when it starts and then once every hour it is running. If nothing reached
  the server (no network, for example), it tries again within the hour; once the request reached the server, answered
  or not, it does not ask again until the next day.
- The request carries two values and nothing else: **the installed version of the engine and the type of computer**
  (operating system and processor, for example `aarch64-apple-darwin`). It carries no account, no identifier of the
  machine or of the installation, no name of an app, and no data.
- **The server sees the network (IP) address the request comes from**, as any server does with any connection. It
  does not store it: it adds one to a count per day, version and type of computer, and that count is all it keeps.
- If there is a new version, the engine downloads it from the same server without asking first, and that server
  again sees the address. It does not install it until the owner of the machine approves it.
- An engine that does not run from its installed folder (a loose copy) does not ask at all.

**When the person accepts the background of a map**, the app's window asks the map provider for it: the style, the
tiles of the zone being looked at, the fonts and the icons. The provider is OpenFreeMap (`tiles.openfreemap.org`)
unless the owner chose MapTiler (`api.maptiler.com`) with a key of their own, which travels in those requests. **The
provider sees the zone being looked at and the network (IP) address**, under its own terms. The window asks nothing
before the person accepts, and asks only that provider. When the owner turns the background off, a map opened after
that asks nothing; a map that was already open keeps asking until it is closed. Accepting is kept per person and per
provider; a different provider asks again.

**Everything else goes out only because the person turned it on**, and sends what that feature needs: a VillApps
account and sharing over the internet; an AI the person connects, which receives what the person lets it read; an
external source, a function or an entry that the app declares; a system sold with a license. The engine's license of
use lists what each one sends.

Outside the engine, the tools you run talk to their own servers: `npm install` downloads the libraries from the npm
registry, and `git pull` talks to wherever the repository is hosted.

## What the license covers

- **The template** — `base/` and the files at the root — is under the Apache License 2.0. The text is in `LICENSE`
  and the copyright holder in `NOTICE`, both at the root; they must stay with every copy.
- **`app/` belongs to whoever makes the app.** The template puts nothing there except a bare `app/package.json`, and
  claims nothing over it. The person may give their app any license they choose: put it in `app/LICENSE`. Without
  one, their app is simply theirs. A site that hosts the repository will still show the license at the root, which is
  the template's.
- **The engine is not open.** It is not under the Apache License: it has its own license of use, which comes with it.
  That license says the apps that run on the engine are not derivative works of it.
- **The names are not licensed.** The license gives no right to the VillApps names or logo: `base/TRADEMARKS.md`.
  Contributing to the template is in `base/CONTRIBUTING.md`, and reporting a vulnerability in `base/SECURITY.md`.

## No particular AI, no particular country

- **This guide assumes no particular AI.** Any assistant that reads files and runs commands can follow it, and so can
  a person. Nothing here depends on a vendor, a model or a product; where a page says "the AI", it means whichever
  one the person uses.
- **It assumes no particular country.** Languages, currencies, date formats, tax rules and laws are the person's:
  ask, do not assume. The texts of an app can be in any language, right to left included (`texts.md`).
