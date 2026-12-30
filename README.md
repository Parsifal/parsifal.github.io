# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s portfolio and [CV](andrey-kuranov.pdf) on GitHub Pages.

Edit [index.html](index.html) once for both formats. [Screen styles](screen.css) hide the extra skills,
work history and noncommercial project marked with `.detail`. [Print styles](profile.css) handle A4 printing.

The browser shows the finished code portrait for the active theme, with a repeating
[code texture](assets/code.svg) behind it. [Motion](motion.js) draws a single wave of changing
characters and mouse highlights on a separate transparent layer. It leaves the base image in
place, stops drawing when idle and pauses off screen. The overlay follows the WebPs’ 12 × 22 px
glyph grid. If canvas access is blocked, the picture stays visible. Section rules, skill icons
and timeline markers animate once as they come into view. Reduced motion and forced colors
disable these effects.

Preloaded screen fonts are optional so late downloads cannot reflow text that is already on
screen. Printing uses its own font rules.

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
layout stays stable while the portrait animates, exercises mouse and scroll effects and compares
the settled view with the return from Experience. It keeps previews and a PDF for seven days.

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
