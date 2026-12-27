# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s portfolio on GitHub Pages. One static HTML page, with optional animation and no runtime dependencies.

[The profile](index.html) is the source for both the site and the [résumé](andrey-kuranov.pdf).
[Screen styles](screen.css) default to a white page and adapt to the device’s dark preference. [Print styles](print.css)
keep dates and skills in sync and expand the experience notes marked with `class="detail"` on A4.

## Portrait

The character grid in `index.html` traces the original photograph. The page needs no photo download.
[portrait.js](portrait.js) redraws individual cells on canvas as short runs of characters decode at different speeds.
Moving a pointer across the silhouette sends a violet ripple through nearby glyphs. The page uses no video or playback
controls. The renderer sleeps off screen and in hidden tabs. Reduced motion keeps the portrait still, including during
pointer input. Without JavaScript or canvas support, the HTML character grid remains visible.

## Development

Run the commands from the repository root with Python 3.10+ and Make. Use Chrome or Chromium for printing and layout
checks. Set `CHROME=/path/to/chrome` if it is outside the search path. PDF commands require Poppler (`pdfinfo` and
`pdftotext`, packaged as `poppler-utils` on Ubuntu).

| Command       | Purpose                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------- |
| `make serve`  | Preview at [localhost](http://127.0.0.1:8000/).                                               |
| `make assets` | Refresh versioned CSS, script, logo and download URLs after edits.                            |
| `make pdf`    | Validate a fresh A4 print before replacing the résumé and updating asset URLs.                |
| `make check`  | Check unique contacts and skills, section links, local assets and sitemap.                    |
| `make layout` | Check both themes, motion settings, pointer input, cached CSS and unstyled layouts in Chrome. |

After editing profile text or print styles, run `make pdf` and commit the updated download and HTML together. For a
separate proof use `make pdf PDF=proof.pdf`. Compare it with the committed download using
`python3 -B _scripts/check_pdf.py proof.pdf`. Run `python3 -B _scripts/test_checks.py` for regression tests.

Each pull request gets a seven-day `site-preview` artifact containing screenshots and a fresh Chrome PDF. Run
`make layout PREVIEW_DIR=/path/to/previews` to capture the same screenshots locally.

## License

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
