# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s portfolio and [CV](andrey-kuranov.pdf) on GitHub Pages.

Edit [index.html](index.html) once for both formats. [Screen styles](screen.css) hide the extra skills,
work history and noncommercial project marked with `.detail`. [Print styles](profile.css) handle A4 printing.

The browser selects one pre-rendered code portrait for the active theme. The WebPs preserve the
finished glyphs from the original renderer, with a repeating [code texture](assets/code.svg) behind
them. The portrait works without scripts or web fonts. Preloaded screen fonts are optional so late
downloads cannot reflow text that is already on screen. Printing uses its own font rules.

The mobile menu opens natively. [Navigation](navigation.js) tracks the active section and closes
the menu on link selection, outside interaction, Escape and desktop resize.

## Development

Use Python 3.10+ and Make. Printing and layout checks use Chrome or Chromium (`CHROME=/path/to/chrome`).
PDF checks need `pdfinfo`, `pdftotext` and `pdftohtml` from Poppler.

- `make serve` previews the site at [localhost](http://127.0.0.1:8000/).
- `make assets` refreshes versioned asset URLs.
- `make pdf` validates and updates the résumé. Commit the PDF and HTML together after editing profile text or print styles.
- `make check` validates contacts, skills, assets, links and sitemap.
- `make layout` checks both themes, motion settings, navigation, cached CSS and unstyled pages.
- `python3 -B _scripts/test_checks.py` runs the regression tests.

For a separate proof, run `make pdf PDF=proof.pdf` and compare it with `python3 -B _scripts/check_pdf.py proof.pdf`.
The comparison checks the text and the address under each clickable contact label. When `profile.css`
changes, the PR preview compares the PDFs linked by both revisions, even across a rename.
If a failed HTML update also prevents restoring the previous CV, `make pdf` reports the path to its backup.
Use `make layout PREVIEW_DIR=previews` for screenshots. The PR workflow also checks that the
first view stays stable after the fonts and navigation script arrive and after scrolling back.
It keeps previews and a PDF for seven days.

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
