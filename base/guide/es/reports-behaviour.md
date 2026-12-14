# Lo que la base hace por un reporte

Lo que un reporte hace solo (permisos, errores, exportar, celular) y cómo ir más allá; parte de `reports.md`.

Un reporte es una pantalla con `"view": "custom"` y, a su lado, un `report.ts` que exporta `defineReport({ … })` de
`@villapps/base`; cada pieza lee un átomo de consulta que resume en su propio SQL (`reports.md`).

- **Lo que no se comparte no se ve.** Si la persona le reserva a la IA un campo que una consulta lee, cada pieza
  (indicador, gráfica, tabla o vista agrupada) sobre esa consulta dice «Reservado» con el campo, nunca un 0 ni una gráfica vacía; el resto del reporte
  funciona. Cuando la persona lo vuelve a compartir, las cifras aparecen solas.
- **Una consulta, un permiso.** Todas las piezas sobre una consulta quedan reservadas juntas cuando se reserva un campo
  que lee. Pon un campo que la persona pueda reservar (un costo, un sueldo) en una consulta propia: el resto del reporte
  sigue sin él.
- **Los problemas en palabras, en su lugar.** Una columna que la consulta no devuelve, un `order` que no es serie, un
  tipo que no existe o una opción fuera de rango (un `limit` de 0, un `period` como `"2026-13"`, `bins` de 1) se dicen
  en su tarjeta, nombrándola; las demás siguen. Una `currency` que no existe o un `layout` que nombra una gráfica que no
  hay, repite una o deja una fuera se dicen en el reporte.
- **Señales, no números inventados.** Un total en cero, una meta en cero, un valor que no es número o un ciclo en un
  sankey se dicen bajo su gráfica.
- **Sus botones de exportar.** PDF, imprimir, los datos de cada pieza de las consultas de `exports` y el PNG de cada
  gráfica, para quien puede exportar: `export.md`.
- **También en el celular**, desde la página publicada, sin exportar ni imprimir: `own-view-phone.md`.
- **Una lectura por consulta.** Las piezas sobre la misma consulta y los mismos parámetros comparten una lectura.

Un tipo de gráfica que la base no trae es una carpeta propia: `own-chart.md`. Para poner un reporte dentro de una vista
propia, `<Report report={…} />` de `@villapps/base` pinta lo mismo; `actions` y `pieceActions` son los huecos donde pones
botones junto al título del reporte y de cada pieza (reciben su consulta, sus parámetros y, en una gráfica, su `svg`).
