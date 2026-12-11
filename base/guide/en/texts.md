# Texts and languages

Every text the person sees is in their language when the app has it, and falls back when it does not. There are two
kinds of texts.

## Texts inside atom files

Titles, labels and descriptions in `screen.json`, `menus/*.json`, queries and tools are either a map by language or a
plain string in the app's language (`"language"` in `app/app.json`):

```json fragment=field
{ "name": "place", "label": { "en": "Place", "es": "Lugar", "pt-BR": "Local" }, "type": "text" }
```

```json fragment=field
{ "name": "place", "label": "Place", "type": "text" }
```

A missing language falls back to the app's language. Labels are up to 40 characters, titles 80, descriptions 1000.
Language tags are BCP 47 (`es`, `en`, `pt-BR`).

## Texts of your own code

Views and field types use keys: `const t = useT()` and then `t('risk_board.retry')`, or
`t('risk_chart.count', { n: 3 })` for a text with `{n}` in it. The texts live in one flat file per language:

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

- Write a new text in one language and the app works: a missing key is looked up in the person's language, then the
  app's language, then English, then Spanish, and at last the key itself is shown. Add the other languages when you
  can.
- Start your keys with the name of the screen or field type they belong to (`risk_board.…`), so they never collide
  with the base's.
- A text with an amount (`n` or `total`) may have a form per amount: the key plus `.one`, `.two`, `.few`, `.many` or
  `.zero`, the ones its language has (`Intl.PluralRules`). Without the form, the key itself is used:

```json fragment=messages
{ "risk_chart.count": "{n} open tasks", "risk_chart.count.one": "{n} open task" }
```

- A key of yours with the same name as one of the base replaces the base's text.
- A field type of your own carries its texts in its folder, as `messages.json` with one map per language
  (`own-field-type.md`).
- `const { text } = useI18n()` turns a text from an atom file (a map by language or a string) into the person's
  language: `text(screen.title)`.

## Six languages and two reading directions

The base and the engine speak Spanish (`es`), English (`en`), Chinese (`zh-CN`), Russian (`ru`), Hindi (`hi`) and Arabic
(`ar`). Each person sees the one their system asks for; the app's own texts are in the languages you wrote, and a missing
one falls back as above. Write the languages of the people who use the app, not all six by habit:

```json fragment=field
{ "name": "deadline", "label": { "es": "Límite", "en": "Deadline", "zh-CN": "截止日期", "ru": "Срок", "hi": "समय सीमा", "ar": "الموعد النهائي" }, "type": "date" }
```

In Arabic the whole page reads from right to left. Your code follows it by itself if you write:

- **Logical CSS:** `margin-inline-start`, `padding-inline-end`, `inset-inline`, `border-inline-start`, `text-align: start`,
  `inline-size`; never `left` or `right`. `grid` and `flex` already turn around.
- `<bdi>` around a name, a code or a number inside a sentence, and `dir="ltr"` on what is always read left to right (a
  code, a path, coordinates).
- `useI18n().language` with `Intl.DateTimeFormat`, `Intl.NumberFormat` and `Intl.PluralRules` for dates, figures and
  amounts. Never build a sentence by joining pieces: use one text with `{placeholders}`.
- An arrow or an icon that points somewhere is mirrored with `[dir='rtl']`; photos, charts and logos are not.

## Names are not texts

Ids, file and folder names, table, field and parameter names are lower-case ASCII letters, digits and underscores,
and never change with the language. The values of a `choice` are stored as written: they are data, in the person's
language.
