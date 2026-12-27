# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s portfolio on GitHub Pages. The site uses one HTML document and no client-side JavaScript.

[The profile](index.html) is the source for both the site and the [résumé](andrey-kuranov.pdf).
[Screen styles](screen.css) show the ASCII portrait and compact profile icons. [Print styles](print.css)
lay out the same text on A4, hide navigation and show the full contact addresses.

## Development

Run the commands from the repository root with Python 3.10+ and Make. Use Chrome or Chromium
for printing and layout checks. Set `CHROME=/path/to/chrome` if it is outside the search path.

| Command | Purpose |
| --- | --- |
| `make serve` | Preview at [localhost](http://127.0.0.1:8000/). |
| `make assets` | Refresh versioned stylesheet, logo and download URLs after edits. |
| `make pdf` | Print the current profile and refresh the download URL. |
| `make check` | Check unique contacts and skills, section links, local assets and sitemap. |
| `make layout` | Check narrow and wide layouts in Chrome with a primed cache and with styles disabled. |

After editing profile text or print styles, run `make pdf` and commit the updated download and HTML together.
For a separate proof use `make pdf PDF=proof.pdf`. Run `python3 -B _scripts/check_pdf.py proof.pdf` with
Poppler installed to compare the proof with the HTML and committed download.

Each pull request gets a seven-day `site-preview` artifact containing screenshots and a fresh Chrome PDF.
CI checks all contact destinations, text and page count before publication.

## License

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
