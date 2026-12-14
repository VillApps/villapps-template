# Qué dicen `check` y `test` de una pantalla

Lo que avisan `npm run check` y `npm test` cuando una pantalla no sigue las buenas prácticas (`good-practices.md`):
medidas sueltas, textos largos, más de un botón principal, una pantalla que redibuja en reposo.

`npm run check` (`check-your-work.md`) falla con una medida suelta y da avisos por los textos largos (la salida sale en el idioma de la sesión; aquí, en inglés):

```text
app/screens/board/board.css:12  padding: 10px → var(--space-3) (or, if it really needs a measure of its own, write "/* own-measure: <reason> */" on that line)
app/messages/en.json: orders.button.save_all (en): 6 words, the limit is 4
```

- **Una línea de medida** dice archivo y línea, la propiedad y el valor, y el nombre que debes usar: cámbialo por ese
  nombre (o por el cercano que prefieras). Hace fallar a `check`.
- **Un texto largo** dice archivo, clave del mensaje, idioma y las palabras que trae frente al límite. Es un aviso, no
  un fallo: acórtalo y, si no se puede, dile a la persona por qué.
- **`npm test`** también barre solo cada vista propia de la app y nombra la pantalla que falla: «shows 2 primary buttons
  at once» (deja una) o «re-renders N elements per idle second» (un reloj o temporizador redibuja la pantalla entera:
  pasa su estado a un hijo pequeño) o «did not mount» (la vista falló: trae su error). Esos mensajes salen en inglés.

Si copias un ejemplo de esta guía, ya pasa todo esto.
