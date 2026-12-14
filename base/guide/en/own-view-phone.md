# An own view on the phone

What changes when the person opens your own screens, reports and panels (`View.tsx`, `Panel.tsx`) on the phone; part
of `own-view.md`.

The person also opens your own screens, reports and panels on the phone, from the published page: for a change to show
there, publish again (`publish.md`). There each piece runs alone, isolated and with the same permissions:

- **Make it work at 390 px wide**, with no sideways page scroll: columns that stack (`flex-wrap`, `minmax(0, 1fr)`) and
  each wide table inside `<div className="table-wrap">`. Reports already do it.
- **It loads nothing from outside**: no images, fonts, code or map background. What you import from your own folder
  (an image, a font, a library) goes inside; a worker in a file of its own does not.
- **There is no `localStorage`, `sessionStorage`, IndexedDB or cookies**: touching them throws. If you use them to
  remember a preference, wrap them in `try` and carry on without them.
- **There are no devices, location, file uploads, exporting, printing or engine screens**: what the base brings does not
  offer those buttons. Offer your own only when `useEngine().embedded` is `false`.
- **There are no AI steps and no audit log**: `useAiStep` and `useAudit` answer no, to the owner too.
- A write of a screen with `biometrics` is confirmed by the person on their phone; unconfirmed, it answers no.
- **It catches up every so often**, not at once, and it needs a connection.
- If a piece fails, it fails alone and the phone says so; the others open.
