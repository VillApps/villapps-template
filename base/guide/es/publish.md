# Publicar la página para los invitados

Un invitado corre el mismo programa VillApps en su máquina y **no** tiene la carpeta de tu app. Por eso la página que
ve es una copia empaquetada que el motor anfitrión guarda y sirve:

```sh
npm run publish    # vite build, then asks the engine to take dist/
```

- El motor lee `dist/` por su cuenta, dentro de la carpeta que aprobó la persona: el comando no manda ninguna ruta.
  Exige `index.html`, nada que enlace fuera de `dist/` y que quepa en el disco. No hay tope de archivos ni de peso, salvo
  el que ponga quien administra el equipo en `data/limits.json` (`archive_max_entries`, `archive_max_photo_bytes`); un rechazo dice la regla (`page_invalid`) y el archivo. Guarda la copia actual y la anterior.
- La dueña sigue abriendo la app desde el servidor de desarrollo; publicar nunca cambia eso. Publicar no pide
  confirmación: la página es código de la IA y siempre corre bajo el techo de la IA (`people.md`).
- **Compartir necesita una página publicada** (`sharing_needs_page`), por la red local y por internet; el invitado ve
  la misma copia llegue como llegue (`people.md`). Después de cambiar tus pantallas propias, publica otra vez. La
  pantalla de compartir del motor dice cuándo se publicó la página y avisa cuando los átomos (pantallas, campos,
  consultas) cambiaron después; los átomos no van en la copia: el invitado los lee en vivo del anfitrión, con sus
  permisos.
- El comando necesita el motor corriendo y la app aprobada por la persona (`npm run dev` la abre). No instala nada y
  nunca arma un ejecutable.
- Escribe la página para la máquina de cualquier invitado y para cualquier IA: no supongas una IA, un idioma ni un país
  en particular; los textos van en cada idioma que tenga la app (`texts.md`).

## En el celular

Las pantallas propias, los reportes y los paneles también se abren en el celular, desde la página publicada. El comando
construye para eso una segunda salida, `dist/embed/` (`embed.js` y `embed.css`), y la publica con lo demás.

- Una página publicada antes no la trae: después de actualizar la base (`update-the-base.md`), publica otra vez.
- Si esa segunda construcción falla, el comando lo dice con el motivo y publica lo demás; en el celular esas piezas no
  se abren hasta corregirlo y publicar otra vez.
- Cómo se escribe una pantalla que sirva en el celular: `own-view-phone.md`.
