# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s business card and [CV](andrey-kuranov.pdf) on GitHub Pages.

[index.html](index.html) supplies both the card and the printable résumé. [Screen styles](screen.css)
show the short introduction and portrait. [Print styles](profile.css) include the complete skills,
employment, education and availability. Edit the shared name, role and contacts in one place.

The light and dark portraits share the same silhouette. The WebPs carry the fine outline,
glasses and hair even when JavaScript is off. [Motion](motion.js) draws inside a
[shared map](assets/portrait-grid.js) of fully opaque 8 × 12 px cells. The map loads
independently so the text can start immediately and Safari needs no pixel readback.
Moving the mouse leaves a short trail of code. Tapping sends a ripple through nearby
characters. Idle motion runs at up to about 30 frames per second.
The [background code](assets/code.svg) drifts and follows the mouse
across the page. The gradient dot becomes a blinking cursor after the opening.

A color wave travels from the glasses across the text. The original text sets
the layout throughout. Temporary symbols are clipped inside a separate overlay
so they cannot move the baseline. CSS restores readable text if the script fails.
Keyboard focus, a click or a width change finishes the opening immediately.

Motion stops off screen and in hidden tabs. Reduced motion and forced colors keep the page still.
The portrait and links work without JavaScript or canvas access.

Screen fonts use a smaller Latin character set and optional loading to avoid late font swaps.
Print uses the original JetBrains Mono from `assets/mono.woff2`. Keep the print font intact.
The screen files were subset with FontTools from the four fonts at revision `b2dbade` using
`--unicodes=U+0020-007E,U+00A0,U+00B7,U+2000-206F,U+20AC,U+00E9 --layout-features=kern,mark,mkmk --flavor=woff2`.
Extend this set if future copy uses other characters.

## Beyond the code

Scroll down at the end of the card, swipe up or select **Beyond the code**. The button requests
browser fullscreen when available. The scene also fills the window when the request is denied.
Only the controls are inset around screen cutouts. With reduced motion, use the button to enter
a stationary scene and press Play to start the tour.

Drag to look around. Fly with WASD and Q/E or the touch pad, press Space to toggle autopilot,
or jump to Iris, Helix or Echo. Exit returns to the card. The tour also returns automatically.

[Flight controls](flight.js) load the particle model and renderer on demand. A local worker builds
the scene from the code portrait. [WebGL 2](light.js) renders the points and glow, with a
[Canvas 2D fallback](software.js). The drawing buffer can scale down without changing the
size of the scene. Chromium and Safari compare the canvas edges with the visible viewport.

## Development

Use Python 3.10+ and Make. Printing and layout checks use Chrome or Chromium (`CHROME=/path/to/chrome`).
PDF checks need `pdfinfo`, `pdftotext`, `pdftohtml` and `pdftoppm` from Poppler.

- `make serve` previews the site at [localhost](http://127.0.0.1:8000/).
- Export both portraits at 1152 × 1152 with identical alpha channels and update the sharing card.
  Run `python3 -B _scripts/portrait_grid.py` with Pillow installed to regenerate the row ranges.
  If the crop changes, align `glasses` in `motion.js` with the new eye position.
- `make assets` refreshes versioned asset URLs.
- `make pdf` validates and updates the résumé. Commit the PDF and HTML together after changing printable text or print styles.
- `make check` validates contacts, skills, assets, links and sitemap.
- `make layout` checks both themes, motion settings, contact targets, zoom, cached CSS and unstyled pages.
- `python3 -B _scripts/test_checks.py` runs the regression tests.

For a separate proof, run `make pdf PDF=proof.pdf` and compare it with `python3 -B _scripts/check_pdf.py proof.pdf`.
The comparison checks words, contact labels and destinations, font families, sizes, colors
and vertical positions. It ignores PDF metadata, font subset prefixes and text run boundaries.
When `profile.css` changes, the PR also compares the download with a fresh Chrome print
at 96 dpi. A comment-only edit can pass without replacing the résumé. A visual change
requires a matching download.
If a failed HTML update also prevents restoring the previous CV, `make pdf` reports the path to its backup.
Use `make layout PREVIEW_DIR=previews` for screenshots. The PR workflow checks layout stability during
loading and text animation, continuous portrait updates, pointer reversals, keyboard downloads, rotation
and the static fallback. Chromium and Safari check that at least 100 cells near the
glasses light up together within the first 500 ms of portrait animation. SafariDriver also checks
for two distinct frames during the name reveal, compares screenshots of the face afterwards and
verifies that the repeat visit reuses cached versioned assets. On runners with reduced motion
enabled, the test server inverts that preference for the test page only. The workflow keeps before and after screenshots and a PDF proof for seven days.

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt) · [DM Sans license](assets/OFL-dm-sans.txt)
