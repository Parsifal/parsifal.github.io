# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s portfolio and [CV](andrey-kuranov.pdf) on GitHub Pages.

Edit [index.html](index.html) once for both formats. [Screen styles](screen.css) hide the extra skills,
work history and noncommercial project marked with `.detail`. [Shared styles](profile.css) also handle A4 printing.
The [portrait renderer](portrait.js) samples the selected WebP and draws the profile using characters
from its own source. The picture stays visible until the first frame is ready, then fades into the
3.2-second entrance. After that, only mouse movement over the portrait
triggers an effect. Reduced motion and forced colors skip both effects. Without JavaScript or canvas
readback, the picture stays visible. The mobile menu uses a native disclosure so it works before the
script loads and when scripting is disabled.

## Development

Use Python 3.10+ and Make. Printing and layout checks use Chrome or Chromium (`CHROME=/path/to/chrome`).
PDF checks need `pdfinfo`, `pdftotext` and `pdftohtml` from Poppler.

- `make serve` previews the site at [localhost](http://127.0.0.1:8000/).
- `make assets` refreshes versioned asset URLs.
- `make pdf` validates and updates the résumé. Commit the PDF and HTML together after editing profile text or print styles.
- `make check` validates contacts, skills, assets, links and sitemap.
- `make layout` checks both themes, scroll reveals, motion settings, pointer input, stale CSS and unstyled pages.
- `python3 -B _scripts/test_checks.py` runs the regression tests.

For a separate proof, run `make pdf PDF=proof.pdf` and compare it with `python3 -B _scripts/check_pdf.py proof.pdf`.
The comparison checks the text and the address under each clickable contact label. When `profile.css`
changes, the PR preview compares the PDFs linked by both revisions, even across a rename.
If a failed HTML update also prevents restoring the previous CV, `make pdf` reports the path to its backup.
Use `make layout PREVIEW_DIR=previews` for screenshots. Each PR keeps previews and a PDF for seven days.

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
