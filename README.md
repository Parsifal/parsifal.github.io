# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s portfolio and [CV](andrey-kuranov.pdf) on GitHub Pages.

Edit [index.html](index.html) once for both formats. [Screen styles](screen.css) hide the extra skills,
work history and noncommercial project marked with `.detail`. [Shared styles](profile.css) also handle A4 printing.
[Text and portrait effects](portrait.js) share a set of symbols. As each block enters view, a temporary
canvas draws glyphs over the unresolved letters. CSS highlights mask those letters without changing
the text or its line breaks. Browsers without the Custom Highlight API show the finished text.
The portrait pauses off screen. Both effects respect reduced motion and forced colors, and the page
works without JavaScript.

## Development

Use Python 3.10+ and Make. Printing and layout checks use Chrome or Chromium (`CHROME=/path/to/chrome`).
PDF checks need `pdfinfo` and `pdftotext` from Poppler.

- `make serve` previews the site at [localhost](http://127.0.0.1:8000/).
- `make assets` refreshes versioned asset URLs.
- `make pdf` validates and updates the résumé. Commit the PDF and HTML together after editing profile text or print styles.
- `make check` validates contacts, skills, assets, links and sitemap.
- `make layout` checks both themes, scroll reveals, motion settings, pointer input, stale CSS and unstyled pages.
- `python3 -B _scripts/test_checks.py` runs the regression tests.

For a separate proof, run `make pdf PDF=proof.pdf` and compare it with `python3 -B _scripts/check_pdf.py proof.pdf`.
Use `make layout PREVIEW_DIR=previews` for screenshots. Each PR keeps previews and a PDF for seven days.

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
