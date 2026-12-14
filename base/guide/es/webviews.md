# La misma página en cada sistema

La página de la app se muestra en una ventana de escritorio que usa la vista web del sistema donde corre: WebKit en
macOS y en Linux, y WebView2, basada en Chromium, en Windows. Por eso el mismo código puede verse o comportarse un poco
distinto en cada computadora; lo que se vea mal en una de ellas es una falla de esa pantalla, y se arregla en sus
propios archivos.

Las pruebas de la plantilla corren en jsdom (una página simulada, no una vista web de verdad). No detectan el acomodo,
el CSS dibujado, el desplazamiento, las fuentes, los controles nativos ni diferencia alguna entre estas vistas web: eso
lo pruebas tú en tu ventana (`window` del motor; ver el tema `villapps/check-your-work`), que usa la vista web del
sistema de esta computadora: no cubre las otras dos ni un teléfono de verdad.

## Cómo escribir vistas que funcionen en todas

- Usa HTML, CSS y JavaScript estándar que soporten las versiones actuales tanto de WebKit como de Chromium. Evita lo
  que solo tiene un navegador, los prefijos de navegador y las APIs marcadas como experimentales.
- No dependas del aspecto de los controles nativos (selectores de fecha, listas, barras de desplazamiento, marcos de
  foco): los dibuja cada sistema. Dale estilo a la caja que los rodea, no a su interior.
- No supongas una fuente: da una lista de familias que termine en una genérica (`system-ui, sans-serif`), y deja
  espacio para textos más largos en otros idiomas.
- Usa las variables de CSS de la base (`--bg`, `--text`, `--ok-bg`…) para los colores, para que el modo oscuro funcione
  en todos los sistemas.
- Dimensiona con CSS (`grid`, `flex`, `rem`, `%`), no midiendo la ventana en el código.
- Da formato a fechas y números para la persona con los objetos estándar `Intl` de la página, no a mano.
- Librerías: prefiere las que dibujan con SVG o canvas y se prueban en más de un navegador (`own-library.md`).
- Los datos de la app llegan solo del motor, por `@villapps/base`. La página no tiene Node.js ni acceso directo al
  disco: no uses librerías que los necesiten.

## Cómo revisarlo

Usa `npm run dev` y pruébala en tu ventana. Si la persona reporta algo que se ve distinto en otra computadora, pregunta qué
sistema es, arregla los archivos propios de la vista y deja el arreglo dentro de `app/`.
