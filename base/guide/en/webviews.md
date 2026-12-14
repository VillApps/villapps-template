# The same page on each system

The app's page is shown in a desktop window that uses the web view of the system it runs on: WebKit on macOS and on
Linux, and the Chromium-based WebView2 on Windows. The same code can therefore look or behave a little differently on
each computer; anything that looks wrong on one of them is a fault of that screen, to be fixed in its own files.

The template's tests run in jsdom (a simulated page, not a real web view). They do not catch layout, CSS rendering,
scrolling, fonts, native controls or any difference between these web views: you test that yourself in your own window (the engine's `window` tool; see the topic `villapps/check-your-work`), which
uses the web view of this computer's system: it does not cover the other two or a real phone.

## How to write views that work everywhere

- Use standard HTML, CSS and JavaScript that current versions of both WebKit and Chromium support. Avoid features
  that only one browser has, browser prefixes, and APIs marked experimental.
- Do not depend on the look of native controls (date pickers, selects, scroll bars, focus rings): they are drawn by
  each system. Style the box around them, not their insides.
- Do not assume a font: give a family list that ends in a generic family (`system-ui, sans-serif`), and leave room
  for longer texts in other languages.
- Use the base's CSS variables (`--bg`, `--text`, `--ok-bg`…) for colours, so dark mode works on every system.
- Size things with CSS (`grid`, `flex`, `rem`, `%`), not by measuring the window in code.
- Format dates and numbers for the person with the standard `Intl` objects of the page, not by hand.
- Libraries: prefer ones that draw with SVG or canvas and are tested in more than one browser (`own-library.md`).
- The app's data comes only from the engine, through `@villapps/base`. The page has no Node.js and no direct access
  to the disk: do not use libraries that need them.

## Checking

Use `npm run dev` and test the screen in your window. If the person reports something that looks different on another computer,
ask what system it is, fix the view's own files and keep the fix inside `app/`.
