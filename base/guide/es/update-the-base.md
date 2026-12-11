# Actualizar la base

Cada app es una copia con historia, en git, del repositorio de la base, que queda como el remoto `base`. Las mejoras
de la base llegan con un pull. `base/` y `app/` nunca se pisan, así que la actualización nunca toca `app/`. Los
archivos de la raíz del repositorio (`README.md`, `AGENTS.md`, `package.json`, `tsconfig.json`…) son de la base, igual
que `base/`: cambian con una actualización. Una app se describe dentro de `app/` (`app/README.md`, `app/AGENTS.md`).

```sh
git status
git pull --no-rebase --no-edit base main
npm install
npm run check
```

- Empieza con el árbol limpio (`git status`): primero haz commit del trabajo propio de la app.
- `--no-rebase` une la base a la historia de la app (la app siempre tiene commits propios y, sin él, git se detiene con
  «Need to specify how to reconcile divergent branches»); `--no-edit` deja el mensaje de merge de git en vez de abrir
  un editor.
- `main` es la línea publicada de la base; trae la rama que le dijeron seguir a la persona si es otra.
- `npm install` trae lo que necesita la base nueva.
- `npm run check` revisa la app contra la base nueva y lista, como avisos, los archivos de `base/` que difieren de
  `base/manifest.json` (las huellas de la base como llegó). Después de una actualización limpia la lista sale vacía;
  un archivo ahí lo editó alguien en esta copia (`do-not-touch.md`).

## Cuando `package-lock.json` choca

`package-lock.json` es compartido: lo cambian tanto la base como las librerías propias de la app. Se regenera; nunca
se mezcla a mano:

```sh
git checkout --ours package-lock.json
npm install
git add package-lock.json
git commit
```

Cualquier otro choque quiere decir que se editó en esta copia un archivo fuera de `app/`, y eso incluye el `README.md`
y el `AGENTS.md` de la raíz. Gana la base, pero antes guarda lo que la persona escribió ahí: `git show HEAD:<archivo>`
imprime la versión de esta copia durante el choque. Pásalo a `app/` (la descripción de la app va en `app/README.md`, las
notas para IAs en `app/AGENTS.md`) y entonces quédate con la versión de la base del archivo:

```sh
git checkout --theirs README.md
git add README.md
git commit
```

## Lo que nunca cambia con una actualización

- Todo lo que está en `app/`, incluidos `app/package.json`, `app/README.md`, `app/AGENTS.md` y `app/.gitignore`.
- Los datos y los permisos de la persona: viven en el motor, no en el repositorio.
