# [parsifal.dev](https://parsifal.dev/)

A static portfolio on GitHub Pages. [One HTML file](index.html) feeds both the site and the [A4 résumé](andrey-kuranov.pdf).
[Shared styles](profile.css) define the typography and print layout. [Screen styles](screen.css) hide the extra experience notes marked with `.detail`.
The [portrait](portrait.js) animates the HTML character grid. It pauses out of view and stays still with reduced motion or JavaScript disabled.

## Development

Use Python 3.10+ and Make. Printing and layout checks use Chrome or Chromium (`CHROME=/path/to/chrome`).
PDF checks need `pdfinfo` and `pdftotext` from Poppler.

- `make serve` previews the site at [localhost](http://127.0.0.1:8000/).
- `make assets` refreshes versioned asset URLs.
- `make pdf` validates and updates the résumé. Commit the PDF and HTML together after editing profile text or print styles.
- `make check` validates contacts, skills, assets, links and sitemap.
- `make layout` checks both themes, motion settings, pointer input, stale CSS and unstyled pages.
- `python3 -B _scripts/test_checks.py` runs the regression tests.

For a separate proof, run `make pdf PDF=proof.pdf` and compare it with `python3 -B _scripts/check_pdf.py proof.pdf`.
Use `make layout PREVIEW_DIR=previews` for screenshots. Each PR keeps previews and a PDF for seven days.

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
