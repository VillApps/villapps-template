# What `check` and `test` say about a screen

What `npm run check` and `npm test` report when a screen breaks the good practices (`good-practices.md`): loose
measures, long texts, more than one primary button, a screen that redraws while idle.

`npm run check` (`check-your-work.md`) fails on a loose measure and gives notices for long texts:

```text
app/screens/board/board.css:12  padding: 10px → var(--space-3) (or, if it really needs a measure of its own, write "/* own-measure: <reason> */" on that line)
app/messages/en.json: orders.button.save_all (en): 6 words, the limit is 4
```

- **A measure line** says file and line, the property and value, and the name to use: change it to that name (or the
  nearest one you prefer). It makes `check` fail.
- **A long text** says file, message key, language and the words it has against the limit. It is a notice, not a
  failure: shorten it, and if it cannot be shorter, tell the person why.
- **`npm test`** also sweeps every custom view of the app, by itself, and names the screen that fails: "shows 2 primary
  buttons at once" (keep one) or "re-renders N elements per idle second" (a clock or timer is redrawing the whole
  screen: move its state to a small child), or "did not mount" (the view failed: its error comes with it).

If you are copying an example of this guide, it already passes all of this.
