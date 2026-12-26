# [parsifal.dev](https://parsifal.dev/)

Andrey Kuranov’s personal site and [résumé](https://parsifal.dev/cv/) on GitHub Pages.
The site uses plain HTML, CSS and JavaScript. It needs no build step or package installation.

## Local development

Run `make serve` from the project root. Open the [home page](http://127.0.0.1:8000/) or the
[résumé](http://127.0.0.1:8000/cv/). To use another port, run `make serve PORT=8080`.

| Command              | Purpose                                                      | Requires           |
| -------------------- | ------------------------------------------------------------ | ------------------ |
| `make serve`         | Preview both pages on localhost.                             | Python 3           |
| `make check`         | Check JavaScript, links, anchors, assets and both PDFs.      | Python 3, Node.js  |
| `make` or `make pdf` | Rebuild the [PDF](cv/andrey-kuranov.pdf) when inputs change. | Chrome or Chromium |
| `make watch`         | Check for changes every two seconds and rebuild as needed.   | Chrome or Chromium |

## Editing the site

- Edit [index.html](index.html) and [index.css](index.css) for the home page.
  [index.js](index.js) runs the Bali clock and ASCII portrait effects.
- Edit [cv/index.html](cv/index.html) for the résumé and [cv/index.css](cv/index.css) for its screen and print layouts.
- Both pages share [assets/base.css](assets/base.css), the font and the logo in [assets](assets/).

After editing the résumé, run `make -B pdf` to force a fresh print. If Chrome is outside the search path,
use `make -B pdf CHROME="/path/to/chrome"`. Review the single A4 page and commit both PDF paths with the source.
The default build also copies the result to `cv/cv.pdf` so earlier links still work. A custom `PDF=…`
output leaves both downloads alone. `make check` checks that the two committed downloads match.

On pull requests, the `Check site` workflow attaches a `site-preview` artifact with Chrome screenshots
of the home page and résumé at phone and desktop widths and a fresh `current.pdf`. The artifact is
available for seven days. CI compares the download with that print and checks that both fit on one A4 page.

## License

[MIT](LICENSE) · [JetBrains Mono license](assets/OFL.txt)
