# Una vista propia en el celular

Lo que cambia cuando la persona abre tus pantallas, reportes y paneles propios (`View.tsx`, `Panel.tsx`) en el celular;
parte de `own-view.md`.

La persona abre tus pantallas propias, tus reportes y tus paneles también en el celular, desde la página publicada: para
que vea un cambio, publica otra vez (`publish.md`). Ahí cada pieza corre sola, aislada y con los mismos permisos:

- **Hazla servir a 390 px de ancho**, sin desplazar la página a lo ancho: columnas que se apilan (`flex-wrap`,
  `minmax(0, 1fr)`) y cada tabla ancha dentro de `<div className="table-wrap">`. Los reportes ya lo hacen.
- **No carga nada de fuera**: ni imágenes, ni fuentes, ni código, ni el fondo de un mapa. Lo que importas desde tu
  carpeta (una imagen, una fuente, una librería) va dentro; un *worker* en su propio archivo no.
- **No hay `localStorage`, `sessionStorage`, IndexedDB ni cookies**: tocarlos lanza un error. Si los usas para recordar
  una preferencia, envuélvelos en `try` y sigue sin ellos.
- **No hay aparatos, ubicación, subida de archivos, exportar, imprimir ni pantallas del motor**: lo que trae la base no
  ofrece esos botones. Lo tuyo, ofrécelo solo si `useEngine().embedded` es `false`.
- **No hay pasos de IA ni bitácora**: `useAiStep` y `useAudit` contestan que no, también a la persona dueña.
- Una escritura de una pantalla con `biometrics` la confirma la persona en su celular; sin confirmar, contesta que no.
- **Se pone al día cada tanto**, no al momento, y necesita conexión.
- Si una pieza falla, falla sola y el celular lo dice; las demás abren.
