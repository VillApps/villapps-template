# Glosario

Un nombre por concepto: usa el **Término** en la app y con la persona. Las palabras de **También se dice** son como
otras personas o herramientas llaman a lo mismo; no son nombres en VillApps, así que no las escribas en la app. `Página` es la página de la guía que lo explica.

| Término | Qué es | También se dice | Página |
|---|---|---|---|
| app | Lo que la persona construye y usa: la carpeta `app/`, sus átomos y sus datos | aplicación, programa | architecture |
| base | La plantilla abierta de `base/`: llega por actualización y no se edita en una app | plantilla, framework | update-the-base |
| motor | El programa cerrado y aparte que guarda los datos, revisa cada archivo y hace valer los permisos | anfitrión, backend | architecture |
| átomo | Un archivo de la app que el motor lee y revisa; su clase es `screen`, `menu`, `query`, `tool`… | componente, archivo de configuración | architecture |
| pantalla | Un átomo: una carpeta `app/screens/<nombre>/` | pestaña | capture-screen |
| pantalla de captura | Una pantalla que la base dibuja desde su `screen.json`: lista y ficha sobre una tabla | formulario, formulario de captura | capture-screen |
| registro | Una fila de la tabla de una pantalla de captura | fila, ítem | capture-screen |
| campo | Un valor de un registro, declarado en `fields` de una pantalla | columna, propiedad | add-a-field |
| tipo de campo | El `type` de un campo (`text`, `choice`…), o uno propio | tipo de dato, widget | add-a-field |
| menú | `menus/main.json`: las entradas que abren pantallas | navegación, barra de navegación | capture-screen |
| entrada de menú | Una línea de un menú que abre una pantalla | opción de menú, enlace | capture-screen |
| consulta | Un átomo: una sentencia SQL de solo lectura; las vistas y reportes leen solo por ella | SQL, conjunto de datos | own-view |
| reporte | Una pantalla que la base dibuja desde una declaración: filtros, indicadores, gráficas, tablas | tablero, analítica | reports |
| indicador | Una cifra de un reporte que resume una columna | KPI, métrica, ficha | reports |
| gráfica | Un dibujo de las filas de una consulta en un reporte: uno de los 21 tipos de la base, o uno propio | gráfico, plot | reports |
| vista propia | Una pantalla con `"view": "custom"` y un `View.tsx` que escribes | vista personalizada, vista a tu medida | own-view |
| herramienta | Un átomo que ofrece una consulta o una acción con código a toda IA conectada | herramienta de IA, llamada de función | ai-tool |
| IA | La IA que esté conectada a la app por el motor: el grupo `ai` | asistente, agente, modelo | permissions |
| paso de IA | Un átomo: una petición a la IA dentro de un proceso, con respuesta de forma declarada | prompt, llamada a la IA | ai-step |
| acción con código | Un átomo `function`: código que el motor corre cuando el dueño lo aprueba | función, script, tarea programada | function |
| carga | Un átomo: cómo se lee un Excel o CSV a una pantalla de captura; la persona confirma cada corrida | importación, subida | load |
| fuente | Un átomo: una base PostgreSQL externa que una consulta lee en vivo, solo lectura | base externa, origen de datos | source |
| entrada | Un átomo: un enlace que deja a alguien de fuera escribir los campos declarados de una pantalla de captura | formulario público, webhook | entry |
| blueprint | El mapa del negocio de la persona que guarda la herramienta `blueprint`, visto en «Tu proyecto» | mapa, plano, plan | blueprint |
| área | Una parte del negocio en el blueprint; contiene procesos | departamento | blueprint-map |
| proceso | Una manera de hacer algo, en un área; contiene partes | flujo, workflow | blueprint-map |
| parte | Una idea, función o pendiente de un proceso, con su estado | tarea, por hacer | blueprint-map |
| lote | Un `write` de la herramienta blueprint: todos sus cambios o ninguno | conjunto de cambios, actualización | blueprint |
| obra | El modo en que el motor sigue la carpeta: lo que guardas se ve | modo desarrollo, borrador | production |
| producción | El modo en que la app corre de una foto de la carpeta: los cambios esperan | en vivo, versión final | production |
| grupo | Personas que comparten permisos: `owner`, `ai`, `admins` o uno que crea el dueño | rol, equipo | people |
| permiso | Lo que un grupo puede hacer sobre una pantalla, una consulta, una acción o la app entera; negar gana. Los archivos y el contrato escriben una `grant` (`grants`, `replaceGrants`) | privilegio, derecho de acceso, concesión | permissions |
| dueño | La persona dueña de la máquina; todo lo hace, solo en las pantallas del motor | usuario, titular | permissions |
| persona | El humano para quien trabajas; también cada humano que el dueño agrega a un grupo | usuario final, cliente | people |
| invitado | Una persona que el dueño agregó y que usa la página publicada por una red | convidado, usuario remoto | people |
| aprobaciones | La pantalla del motor donde la persona aprueba o confirma lo que preparaste | cambios pendientes, cambios por confirmar | permissions |
| servidor | Una máquina con VillApps que la persona liga, en «Mis servidores» | motor remoto | operate-villapps |
| instancia | Una app creada en un servidor desde un sistema instalado; sus archivos son la versión del sistema más su capa propia | copia, despliegue | licensed-system |
| ventana | La ventana de la app que la persona tiene abierta; `show` la lleva a una pantalla | pestaña del navegador, marco | with-the-person |
| archivo `.villa` | Un archivo con una copia de una app que la persona abre en VillApps | archivo comprimido, paquete | operate-villapps |
| respaldo | Una copia guardada de los datos de la app, con sus permisos, que la persona restaura | instantánea, volcado | operate-villapps |
