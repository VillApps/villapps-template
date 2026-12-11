# Textos e idiomas

Cada texto que la persona ve sale en su idioma cuando la app lo tiene, y tiene respaldo cuando no. Hay dos clases de
textos.

## Textos dentro de los archivos de átomos

Los títulos, etiquetas y descripciones de `screen.json`, `menus/*.json`, consultas y herramientas son un mapa por
idioma o un texto simple en el idioma de la app (`"language"` en `app/app.json`):

```json fragment=field
{ "name": "place", "label": { "en": "Place", "es": "Lugar", "pt-BR": "Local" }, "type": "text" }
```

```json fragment=field
{ "name": "place", "label": "Place", "type": "text" }
```

Un idioma que falta usa el de la app. Las etiquetas son de hasta 40 caracteres, los títulos de 80 y las descripciones
de 1000. Las etiquetas de idioma son BCP 47 (`es`, `en`, `pt-BR`).

## Textos de tu propio código

Las vistas y los tipos de campo usan claves: `const t = useT()` y luego `t('risk_board.retry')`, o
`t('risk_chart.count', { n: 3 })` para un texto que lleva `{n}`. Los textos viven en un archivo plano por idioma:

```json file=app/messages/en.json
{
  "risk_board.loading": "Reading…",
  "risk_board.retry": "Read again",
  "risk_board.empty": "No open tasks.",
  "risk_chart.tasks": "Open tasks",
  "risk_chart.failed": "The chart could not be drawn:"
}
```

```json file=app/messages/es.json
{
  "risk_board.loading": "Leyendo…",
  "risk_board.retry": "Leer de nuevo",
  "risk_board.empty": "No hay tareas abiertas.",
  "risk_chart.tasks": "Tareas abiertas",
  "risk_chart.failed": "No se pudo dibujar la gráfica:"
}
```

- Escribe un texto nuevo en un solo idioma y la app funciona: una clave se busca en el idioma de la persona, luego en
  el de la app, luego en inglés, luego en español, y al final se muestra la clave misma. Agrega los otros idiomas
  cuando puedas.
- Empieza tus claves con el nombre de la pantalla o del tipo de campo al que pertenecen (`risk_board.…`), para que
  nunca choquen con las de la base.
- Un texto con una cantidad (`n` o `total`) puede tener una forma por cantidad: la clave más `.one`, `.two`, `.few`,
  `.many` o `.zero`, las que tiene su idioma (`Intl.PluralRules`). Sin la forma, se usa la clave a secas:

```json fragment=messages
{ "risk_chart.count": "{n} open tasks", "risk_chart.count.one": "{n} open task" }
```

- Una clave tuya con el mismo nombre que una de la base reemplaza el texto de la base.
- Un tipo de campo propio lleva sus textos en su carpeta, como `messages.json` con un mapa por idioma
  (`own-field-type.md`).
- `const { text } = useI18n()` pasa un texto de un archivo de átomo (un mapa por idioma o un texto simple) al idioma de
  la persona: `text(screen.title)`.

## Seis idiomas y dos sentidos de lectura

La base y el motor hablan español (`es`), inglés (`en`), chino (`zh-CN`), ruso (`ru`), hindi (`hi`) y árabe (`ar`). Cada
persona ve el que pide su sistema; los textos de la app están en los idiomas que escribiste, y uno que falta cae como
arriba. Escribe los idiomas de la gente que usa la app, no los seis por costumbre:

```json fragment=field
{ "name": "deadline", "label": { "es": "Límite", "en": "Deadline", "zh-CN": "截止日期", "ru": "Срок", "hi": "समय सीमा", "ar": "الموعد النهائي" }, "type": "date" }
```

En árabe toda la página se lee de derecha a izquierda. Tu código la sigue solo si escribes:

- **CSS lógico:** `margin-inline-start`, `padding-inline-end`, `inset-inline`, `border-inline-start`, `text-align: start`,
  `inline-size`; nunca `left` ni `right`. `grid` y `flex` ya se voltean.
- `<bdi>` alrededor de un nombre, un código o un número dentro de una frase, y `dir="ltr"` en lo que siempre se lee de
  izquierda a derecha (un código, una ruta, unas coordenadas).
- `useI18n().language` con `Intl.DateTimeFormat`, `Intl.NumberFormat` e `Intl.PluralRules` para fechas, cifras y
  cantidades. Nunca armes una frase pegando pedazos: usa un texto con `{marcadores}`.
- Una flecha o un ícono que apunta a un lado se refleja con `[dir='rtl']`; las fotos, las gráficas y los logos no.

## Los nombres no son textos

Los ids, los nombres de archivos y carpetas, y los de tablas, campos y parámetros van en letras ASCII minúsculas,
dígitos y guiones bajos, y nunca cambian con el idioma. Los valores de un `choice` se guardan como se escribieron: son
datos, en el idioma de la persona.
