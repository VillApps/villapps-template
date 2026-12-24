# Publishing the page for guests

A guest runs the same VillApps program on their machine and does **not** have your app folder. So the page they see is
a built copy that the host engine stores and serves:

```sh
npm run publish    # vite build, then asks the engine to take dist/
```

- The engine reads `dist/` itself, inside the folder the person approved: the command sends no path. It requires
  `index.html`, nothing that links outside `dist/`, and that it fits on the disk. There is no cap on files or size,
  unless the machine's operator sets one in `data/limits.json` (`archive_max_entries`, `archive_max_photo_bytes`); a
  rejection says the rule (`page_invalid`) and the file. It keeps the current copy and the previous one.
- The owner keeps opening the app from the development server; publishing never changes that. Publishing needs no
  confirmation: the page is AI code and always runs under the AI's ceiling (`people.md`).
- **Sharing needs a published page** (`sharing_needs_page`), on the local network and on the internet; the guest sees
  the same copy however they arrive (`people.md`). After you change your own screens, publish again. The engine's
  sharing screen says when the page was published and warns when the atoms (screens, fields, queries) changed after
  that; the atoms are not in the copy: the guest reads them live from the host, with their permissions.
- The command needs the engine running and the app approved by the person (`npm run dev` opens it). It does not
  install anything and never builds an executable.
- Write the page for any guest's machine and any AI: do not assume a particular AI, language or country; texts go in
  every language the app has (`texts.md`).

## On the phone

Own screens, reports and panels also open on the phone, from the published page. For that the command builds a second
output, `dist/embed/` (`embed.js` and `embed.css`), and publishes it with the rest.

- A page published earlier does not have it: after updating the base (`update-the-base.md`), publish again.
- If that second build fails, the command says so with the reason and publishes the rest; on the phone those pieces do
  not open until you fix it and publish again.
- How to write a screen that works on the phone: `own-view-phone.md`.
