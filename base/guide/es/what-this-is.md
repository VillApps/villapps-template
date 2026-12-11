# Qué es esto, dicho de frente

Lee esto una vez antes de cambiar o correr nada, y dile a la persona, en palabras llanas, lo que le importa.

## Una plantilla abierta sobre un motor cerrado

- **La plantilla es abierta.** `base/` y los archivos de la raíz del repositorio se publican bajo la Licencia Apache
  2.0. Cualquiera puede leerlos, copiarlos, cambiarlos y compartirlos bajo esa licencia.
- **El motor es cerrado y gratuito.** `villapps-engine` es un programa aparte, que se entrega compilado, y que guarda
  los datos y hace valer los permisos. Su código no está en este repositorio ni se publica. Tiene su propia licencia
  de uso, que viene con él, y no cuesta nada, tampoco para un negocio. Lo que se publica de él es su contrato: las
  reglas de cada archivo y su API local (`base/schemas/`, `base/sdk/`).
- Una app hecha con esta plantilla no funciona sin el motor instalado en la máquina.

## El código lo escribió una IA

El código de esta plantilla lo escribió una IA, dirigida y probada por quien la mantiene. **Nadie de fuera lo ha
auditado.** Tiene pruebas, y el motor revisa cada archivo y cada escritura, pero eso no es una auditoría. La licencia
lo entrega «tal cual», sin garantía. Dilo si la persona piensa apoyarse en él para algo que importa, y lee el código
del que dependas.

## Correr el repositorio de otro es correr su código

Una app es un repositorio, y un repositorio trae código que corre en la máquina. `npm install` baja las librerías que
nombran sus archivos `package.json`, el de `app/package.json` incluido, y corre sus scripts de instalación.
`npm run dev` y los demás comandos corren programas del repositorio con el usuario de la persona. Las vistas y los
tipos de campo propios corren en la ventana de la app, y una acción con código corre en un proceso del motor cuando
el dueño la aprueba.

- Un repositorio de alguien que la persona no conoce es el código de ese alguien. **Léelo antes de `npm install` y
  antes de `npm run dev`**: `app/`, y si `base/` y la raíz fueron cambiados.
- `npm run check` lista los archivos de `base/` que difieren de `base/manifest.json`. Eso solo enseña un cambio
  frente al manifiesto que vino en el mismo repositorio: quien cambió `base/` pudo cambiar también el manifiesto.
  Compara contra el repositorio público de la plantilla cuando importe.
- El motor le pide a la persona aprobar una app la primera vez que corre, y hace valer los permisos que la persona
  pone en todo lo que pasa por él. No encierra lo que el código de un repositorio hace fuera de él.

## Qué sale de la máquina

Esto es lo que mandan hacia fuera el motor y el código de la base. Se comprobó contra el código del motor.

**Con el motor instalado, sin cuenta de VillApps, sin mapa aceptado y sin IA ni fuentes conectadas, el motor solo
manda hacia fuera su consulta de actualización y, cuando hay una versión nueva, la descarga de esa versión del mismo
servidor:**

- Un motor instalado con su instalador le pregunta a VillApps Labs si hay una versión nueva a lo más una vez por día
  (el día de UTC). Mira si toca al arrancar y después una vez por cada hora que pasa encendido. Si al servidor no le
  llegó nada (sin red, por ejemplo), lo intenta otra vez dentro de la hora; una vez que la consulta le llegó, haya
  contestado o no, no vuelve a preguntar hasta el día siguiente.
- La consulta lleva dos valores y nada más: **la versión instalada del motor y el tipo de equipo** (sistema operativo
  y procesador, por ejemplo `aarch64-apple-darwin`). No lleva cuenta, ni identificador de la máquina o de la
  instalación, ni el nombre de una app, ni datos.
- **El servidor ve la dirección de red (IP) de donde viene la consulta**, como cualquier servidor con cualquier
  conexión. No la guarda: suma uno a un conteo por día, versión y tipo de equipo, y ese conteo es todo lo que conserva.
- Si hay una versión nueva, el motor la baja del mismo servidor sin preguntar antes, y ese servidor otra vez ve la
  dirección. No la instala hasta que el dueño de la máquina la aprueba.
- Un motor que no corre desde su carpeta instalada (una copia suelta) no pregunta nada.

**Cuando la persona acepta el fondo de un mapa**, la ventana de la app se lo pide al proveedor del mapa: el estilo,
los mosaicos de la zona que se mira, las fuentes y los iconos. El proveedor es OpenFreeMap (`tiles.openfreemap.org`),
salvo que el dueño haya elegido MapTiler (`api.maptiler.com`) con una clave suya, que viaja en esas peticiones. **El
proveedor ve la zona que se mira y la dirección de red (IP)**, bajo sus propios términos. La ventana no pide nada
antes de que la persona acepte, y le pide solo a ese proveedor. Cuando el dueño apaga el fondo, un mapa abierto
después ya no pide nada; uno que ya estaba abierto sigue pidiendo hasta que se cierra. La aceptación se guarda por
persona y por proveedor; otro proveedor vuelve a preguntar.

**Todo lo demás sale solo porque la persona lo encendió**, y manda lo que esa función necesita: una cuenta de
VillApps y compartir por internet; una IA que la persona conecta, que recibe lo que la persona le deja leer; una
fuente externa, una función o una entrada que la app declara; un sistema que se vende con licencia. La licencia de
uso del motor enumera lo que manda cada una.

Fuera del motor, las herramientas que corres hablan con sus propios servidores: `npm install` baja las librerías del
registro de npm, y `git pull` habla con donde esté alojado el repositorio.

## Qué cubre la licencia

- **La plantilla** —`base/` y los archivos de la raíz— está bajo la Licencia Apache 2.0. El texto está en `LICENSE` y
  el titular en `NOTICE`, los dos en la raíz; deben acompañar a toda copia.
- **`app/` es de quien hace la app.** La plantilla no pone nada ahí salvo un `app/package.json` pelado, y no reclama
  nada sobre ella. La persona puede darle a su app la licencia que quiera: va en `app/LICENSE`. Sin una, su app es
  simplemente suya. Un sitio que aloje el repositorio seguirá mostrando la licencia de la raíz, que es la de la
  plantilla.
- **El motor no es abierto.** No está bajo la Licencia Apache: tiene su propia licencia de uso, que viene con él. Esa
  licencia dice que las apps que corren sobre el motor no son obras derivadas de él.
- **Los nombres no se licencian.** La licencia no da ningún derecho sobre los nombres ni el logo de VillApps:
  `base/TRADEMARKS.md`. Cómo contribuir a la plantilla está en `base/CONTRIBUTING.md`, y cómo avisar de una
  vulnerabilidad, en `base/SECURITY.md`.

## Ninguna IA en particular, ningún país en particular

- **Esta guía no supone ninguna IA.** Cualquier asistente que lea archivos y corra comandos puede seguirla, y también
  una persona. Nada aquí depende de un proveedor, un modelo o un producto; donde una página dice «la IA», es la que
  la persona use.
- **No supone ningún país.** Los idiomas, las monedas, los formatos de fecha, las reglas de impuestos y las leyes son
  de la persona: pregunta, no supongas. Los textos de una app pueden estar en cualquier idioma, también de derecha a
  izquierda (`texts.md`).
