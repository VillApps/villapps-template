# Lo que no se toca, y por qué

| No toques | Por qué | En su lugar |
|---|---|---|
| nada de `base/` | llega con cada actualización de la base: una edición se pisa o hace chocar la actualización, y `npm run check` la lista | tu propio archivo en `app/` (una vista, un tipo de campo, un texto con la misma clave) |
| `base/example/` | es el modelo de la base y se reemplaza al actualizar | copia a `app/` lo que necesites |
| el `package.json` de la raíz, `package-lock.json` a mano, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `.gitattributes` | son de la base | librerías: `npm install <librería> -w app`; lo que se ignora: `app/.gitignore` |
| el `README.md` y el `AGENTS.md` de la raíz | son de la base, como todo archivo de la raíz; el `AGENTS.md` es la entrada de toda IA y se queda como un apuntador corto | para qué sirve la app: `app/README.md`; notas de esta app para las IAs: `app/AGENTS.md` |
| `LICENSE` y `NOTICE` de la raíz | son la licencia de la plantilla y su titular, y deben acompañar a toda copia | la licencia de la app misma: `app/LICENSE` (`what-this-is.md`) |
| el motor, su programa y su carpeta de datos | guarda los datos de la persona y hace valer sus permisos; nada de la app pide cambiarlo | archivos de átomos en `app/` |
| la base de datos | la app nunca la toca directo | consultas (`own-view.md`), pantallas de captura y cargas (`load.md`) |
| las contraseñas y llaves de una base externa | solo el dueño las escribe, en la pantalla Fuentes del motor | una fuente sin ellas (`source.md`) |
| los permisos | son decisión de la persona | `suggested_grants` en un archivo, y díselo a la persona (`permissions.md`) |

Todo archivo de la raíz del repositorio es de la base; la app se describe dentro de `app/`: `app/README.md` dice para
qué sirve.

## Si crees que la base está mal

No la parches. Rodéalo en `app/` y dile a la persona lo que encontraste, en palabras llanas, para que se le reporte a
quien mantiene la base. Si de verdad se editó la base, `npm run check` lista los archivos; después de una
actualización, `git checkout --theirs <archivo>` (durante el choque) o `git checkout base/main -- <archivo>` devuelve
la versión de la base.

## Archivos generados de la base

Las páginas de referencia de esta guía (`<idioma>/reference/`) se generan de `base/schemas/` con `npm run guide`, y
`base/manifest.json` con `npm run manifest`. Los dos los corre solo quien mantiene la base, nunca en una app.
