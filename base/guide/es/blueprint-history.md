# Historial y «qué cambió»

Cómo decir qué cambió en el plano, cuándo y quién. Es de `blueprint.md`.

## Leer el historial

`action: "history"` de la herramienta `blueprint` dice qué cambió, cuándo y quién:

```text
{"action":"history","part":"pa-5t6y7u8i","since":"2026-03-01"}
```

- Con `part`, la historia de esa parte; sin ella, la de todo el proyecto.
- `since`: fecha `AAAA-MM-DD` (o con hora); trae solo lo posterior.
- Cada entrada: `at`, `by` (`ai`, `owner` o `moved`), `name`, `message` y `fields` (lo que cambió, con `part`) o `items`
  (lo que tocó). La más nueva primero.
- Si trae `next_cursor`, repite la llamada con `cursor` igual a él.

Úsalo si pregunta qué cambió o quién, o al retomar, para ver qué tocó la persona. Cuéntaselo en palabras llanas.
