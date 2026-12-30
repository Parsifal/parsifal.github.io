# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s business card and [CV](andrey-kuranov.pdf) on GitHub Pages.

[index.html](index.html) supplies both the card and the printable résumé. [Screen styles](screen.css)
show the short introduction and portrait. [Print styles](profile.css) include the complete skills,
employment and education sections. Edit the shared name, role and contacts in one place.

The browser chooses one code portrait for the system theme. The two WebPs have the same
144 × 96 character grid with 8 × 12 px cells. [Motion](motion.js) reads the grid once per image
and animates independent groups of characters above it. A mouse adds a local trail. The
[background code](assets/code.svg) drifts slowly. Text decodes once when it enters the viewport.

The pause button stops the effects. The portrait stops updating off screen or in a hidden tab.
Reduced motion and forced colors keep the page still. The underlying image works without
scripting or canvas access. Optional screen fonts prevent late font swaps.

## Development

Use Python 3.10+ and Make. Printing and layout checks use Chrome or Chromium (`CHROME=/path/to/chrome`).
PDF checks need `pdfinfo`, `pdftotext` and `pdftohtml` from Poppler.

- `make serve` previews the site at [localhost](http://127.0.0.1:8000/).
- `make assets` refreshes versioned asset URLs.
- `make pdf` validates and updates the résumé. Commit the PDF and HTML together after changing printable text or print styles.
- `make check` validates contacts, skills, assets, links and sitemap.
- `make layout` checks both themes, motion settings, contact targets, zoom, cached CSS and unstyled pages.
- `python3 -B _scripts/test_checks.py` runs the regression tests.

For a separate proof, run `make pdf PDF=proof.pdf` and compare it with `python3 -B _scripts/check_pdf.py proof.pdf`.
The comparison checks the text and the address under each clickable contact label. When `profile.css`
changes, the PR preview compares the PDFs linked by both revisions, even across a rename.
If a failed HTML update also prevents restoring the previous CV, `make pdf` reports the path to its backup.
Use `make layout PREVIEW_DIR=previews` for screenshots. The PR workflow checks layout stability during
loading and text animation, continuous portrait updates, mouse and keyboard interaction, rotation
and the static fallback. It keeps before and after screenshots and a PDF proof for seven days.

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
