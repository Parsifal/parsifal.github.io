# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s portfolio on GitHub Pages. One static HTML page, with optional animation and no runtime dependencies.

[The profile](index.html) is the source for both the site and the [résumé](andrey-kuranov.pdf).
[Screen styles](screen.css) default to a white page and adapt to the device’s dark preference. [Print styles](print.css)
lay out the same text on A4, hide navigation and show the full contact addresses.

## Portrait

The character grid in `index.html` traces the original photograph. The page needs no photo download.
[portrait.js](portrait.js) uses the same text to draw a moving wave of glyphs on canvas.
It stops between sweeps, off screen and in hidden tabs. The pause button works with a keyboard.
Reduced motion keeps the portrait still. Without JavaScript, the original text grid remains visible.

## Development

Run the commands from the repository root with Python 3.10+ and Make. Use Chrome or Chromium
for printing and layout checks. Set `CHROME=/path/to/chrome` if it is outside the search path.
PDF commands require Poppler (`pdfinfo` and `pdftotext`, packaged as `poppler-utils` on Ubuntu).

| Command | Purpose |
| --- | --- |
| `make serve` | Preview at [localhost](http://127.0.0.1:8000/). |
| `make assets` | Refresh versioned CSS, script, logo and download URLs after edits. |
| `make pdf` | Validate a fresh A4 print before replacing the résumé and updating asset URLs. |
| `make check` | Check unique contacts and skills, section links, local assets and sitemap. |
| `make layout` | Check both themes, motion settings, controls, cached CSS and unstyled layouts in Chrome. |

After editing profile text or print styles, run `make pdf` and commit the updated download and HTML together.
For a separate proof use `make pdf PDF=proof.pdf`. Compare it with the committed download using
`python3 -B _scripts/check_pdf.py proof.pdf`. Run `python3 -B _scripts/test_checks.py` for regression tests.

Each pull request gets a seven-day `site-preview` artifact containing screenshots and a fresh Chrome PDF.
Run `make layout PREVIEW_DIR=/path/to/previews` to capture the same screenshots locally.

## License

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
