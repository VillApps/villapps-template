# Update the base

Each app is a git copy, with its history, of the base repository, kept as the git remote `base`. Improvements of the
base arrive with one pull. `base/` and `app/` never overlap, so the update never touches `app/`. The files at the root
of the repository (`README.md`, `AGENTS.md`, `package.json`, `tsconfig.json`…) belong to the base, like `base/`: they
change with an update. An app describes itself inside `app/` (`app/README.md`, `app/AGENTS.md`).

```sh
git status
git pull --no-rebase --no-edit base main
npm install
npm run check
```

- Start with a clean tree (`git status`): commit the app's own work first.
- `--no-rebase` merges the base into the app's history (the app always has commits of its own, and without it git
  stops with "Need to specify how to reconcile divergent branches"); `--no-edit` keeps git's merge message instead of
  opening an editor.
- `main` is the base's published line; pull the branch the person was told to follow if it is another one.
- `npm install` brings what the new base needs.
- `npm run check` checks the app against the new base and lists, as notices, the files of `base/` that differ from
  `base/manifest.json` (the fingerprints of the base as it arrived). After a clean update the list is empty; a file
  there was edited by someone in this copy (`do-not-touch.md`).

## When `package-lock.json` conflicts

`package-lock.json` is shared: both the base and the app's own libraries change it. It is regenerated, never merged by
hand:

```sh
git checkout --ours package-lock.json
npm install
git add package-lock.json
git commit
```

Any other conflict means a file outside `app/` was edited in this copy, and that includes the root `README.md` and
`AGENTS.md`. The base wins, but first save what the person wrote there: `git show HEAD:<file>` prints this copy's
version during the conflict. Move it into `app/` (the description of the app goes in `app/README.md`, notes for AIs in
`app/AGENTS.md`), then keep the base's version of the file:

```sh
git checkout --theirs README.md
git add README.md
git commit
```

## What never changes on an update

- Everything under `app/`, including `app/package.json`, `app/README.md`, `app/AGENTS.md` and `app/.gitignore`.
- The person's data and permissions: they live in the engine, not in the repository.
