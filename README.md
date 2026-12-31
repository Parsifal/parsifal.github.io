# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s business card and [CV](andrey-kuranov.pdf) on GitHub Pages.

[index.html](index.html) supplies both the card and the printable résumé. [Screen styles](screen.css)
show the short introduction and portrait. [Print styles](profile.css) include the complete skills,
employment, education and availability. Edit the shared name, role and contacts in one place.

The browser chooses one code portrait for the system theme. The two WebPs have the same
144 × 96 character grid with 8 × 12 px cells. [Motion](motion.js) reads the grid once per image
and animates independent groups of characters above it. Moving the mouse leaves a short,
fading trail of code. The [background code](assets/code.svg) drifts and follows the mouse
across the page. The gradient dot becomes a blinking cursor after the opening.

Real text stays in the HTML throughout. The first frame uses the short code strings in
`data-type`. JavaScript measures the rendered letters and clears temporary highlights
in a wave from the portrait. CSS restores the text if the script fails to load.
Keyboard focus, a click or a width change finishes the opening immediately.

Motion stops off screen and in hidden tabs. Reduced motion and forced colors keep the page still.
The portrait and links work without JavaScript or canvas access.

Screen fonts use a smaller Latin character set and optional loading to avoid late font swaps.
Print uses the original JetBrains Mono from `assets/mono.woff2`. Keep the print font intact.
The screen files were subset with FontTools from the four fonts at revision `b2dbade` using
`--unicodes=U+0020-007E,U+00A0,U+00B7,U+2000-206F,U+20AC,U+00E9 --layout-features=kern,mark,mkmk --flavor=woff2`.
Extend this set if future copy uses other characters.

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
loading and text animation, continuous portrait updates, pointer reversals, keyboard downloads, rotation
and the static fallback. It keeps before and after screenshots and a PDF proof for seven days.

On macOS, SafariDriver checks a fresh visit and a repeat visit. It compares two portrait frames
during the name reveal, then compares screenshots of the face after the text settles. On a Mac
with Reduce Motion enabled, only the local test responses invert that media feature. The public
site always follows the visitor’s preference. To run the check locally, enable Safari remote
automation and use `python3 -B _scripts/safari.py` with Selenium and Pillow installed.

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt) · [DM Sans license](assets/OFL-dm-sans.txt)
