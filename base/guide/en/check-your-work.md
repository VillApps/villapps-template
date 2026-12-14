# Check your work

Before you tell the person a change is done, check it in this order.

## 1. `npm run check`

```sh
npm run check
```

It does two things and fails if either fails:

- **The atoms**, with the engine's own `villapps-engine check`: every file in `app/` against the rules of
  `base/schemas/` and the rules between files (a menu entry pointing to a screen that does not exist, a relation to a
  missing screen, a total on a field that is not a number…). One line per problem:

  ```text
  my_app  error  app/screens/visits/screen.json  /list/totals/0  [totals_not_numeric]  …  (the last valid version keeps running)
  ```

  That is the app, the severity, the **file**, the **field** inside the file, the **rule** and the message. If the
  engine is running for this app, `check` asks it, so it also sees what needs the database (preparing the SQL of the
  queries, changes that narrow a type, removals that hold data); if not, it checks the folder itself and lists what it
  could not check.
- **The code**, with TypeScript (`tsc`): your views and field types against the types of `@villapps/base`.

It also fails on a loose measure (a padding, gap, font size, height or radius that is not a name of the base) and gives notices for long button and menu texts: how to read them and fix them is in `good-practices-check.md`.

It also lists, apart and only as notices, the files of `base/` that differ from the base as it arrived
(`base/manifest.json`). They never make `check` fail; they mean someone edited the base (`do-not-touch.md`).

If it says it cannot find the engine program, it tells where it looked: the person installs the engine, or points
`VILLAPPS_ENGINE` at it. `npm run check -- --types-only` checks only the code.

## 2. What the app does with a file it cannot accept

Nothing goes down. The engine keeps the **last valid version** of that file and the rest of the app works; the open
app shows "Some app files have problems" with the same file, field and rule, and "The app keeps running with the last
valid version." A file that never had a valid version is unavailable until you fix it. Fix the file and save: the
notice goes away by itself.

## 3. `npm test -- <piece>`

```sh
npm test -- app/screens/risk_board
```

Runs only the tests whose path contains that text, in seconds, against a fake engine (no database). A view of yours
can have its own test next to it (`app/screens/<name>/View.test.tsx`); the model is
`base/example/app/screens/overview/View.test.tsx`, which opens the view from the menu, checks what it shows and that it
updates itself when a table changes. A test of yours imports only from `@villapps/base/testing` (`FakeEngine`,
`renderApp`, `atomEntry`) and from `@villapps/base`, never from other files of `base/`. When you copy the model into
`app/`, change its `describe.skipIf(…)` line to a plain `describe(…)`: that line makes the example's tests run only when
the example is what is being tested, and in a copy it would skip the test without a word. `npm test` alone runs every
test.

These tests run in jsdom, not in a real web view, so they do not catch how the page looks or lays out (CSS, scrolling,
fonts, native controls) or what differs between the system web views (`webviews.md`): you test that yourself in your own window (section 4).

## 4. Test it yourself, in your own window

Before you say it is done, do not ask the person to look at it: open the app in your own window (the engine's `window`
tool, which the person does not see), use it, read its errors and its plan, try it at phone size and as the people who
will use it, and run `tests` to go through the whole app. How to do it, step by step and with its limits, is served by
the engine's `guide` tool under the topic `villapps/check-your-work`; this page does not repeat it.

So that there is an app to open:

- If the app is already open, **do not start anything**: saved files show in it by themselves (atoms through the
  engine, code through the development server).
- If it is not running, `npm run dev` starts the development server and asks the engine to open this app. The first
  time, the person approves the app in the engine's own screen.
- `npm run example` does the same with the example app of the base (`base/example/`) and offers to load its example
  data (the person confirms that load in the engine's screen). Read it as a working model; never edit it for your app.
- If the app's folder is moved or renamed, VillApps keeps the app's data. The person tells VillApps the new folder in
  «App details», inside «Your apps». If you run `npm run dev` from the new folder, VillApps opens that screen with the
  new folder already proposed. VillApps never moves the folder.
- The app's id is not changed by hand in `app/app.json`: the engine refuses the app and asks to put it back. The person
  changes it in «App details», which renames everything VillApps keeps of the app. Afterwards the AI connection must be
  made again with the new id; if the app was shared, people must be invited again and phones linked again.
- The person removes the app in «App details» (with a `.villa` copy in Downloads or with nothing kept), or approves it
  in the approvals when their AI prepared it. The AI sees what removing would lose and never removes by itself. The
  app's folder is not touched; a later `npm run dev` registers it as a new, empty app.

If you are connected to the app's engine as a tool, its `atoms` tool lists every atom with its state (`valid`,
`using_last_valid`, `pending_change`, `unavailable`) and its `guide` tool serves this same guide. Its `loads` tool previews a load without writing
anything (`load.md`) and its `sources` tool says whether an external database is connected (`source.md`): a query with a
source is only checked there, when it is first used.

## Tell the person

Say in plain words what changed and where to see it ("the Tasks list has a new Risk column"), and anything that is
waiting for them: a change to confirm (`data-loss.md`), a permission to grant (`permissions.md`), a load whose counts wait
for their yes on the engine's Loads screen (`load.md`) or a source to connect on its Sources screen (`source.md`). A load
that waits is not done: do not say the data is in.
