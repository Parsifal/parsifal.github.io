"""Check the static site without fetching external URLs. Run from the project root."""

import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree

DOMAIN = Path("CNAME").read_text().strip()
ORIGIN = f"https://{DOMAIN}"
PAGES = (Path("index.html"), Path("cv/index.html"))
CSS_URL = re.compile(r"""url\(\s*['"]?([^'"()]+?)['"]?\s*\)""", re.IGNORECASE)


def check_link(source, link):
    if not link:
        raise SystemExit(f"{source} has an empty link")
    url = urlsplit(urljoin(f"{ORIGIN}/{source}", link))
    if url.netloc != DOMAIN:
        return
    path = Path(unquote(url.path).lstrip("/"))
    if ".." in path.parts:
        raise SystemExit(f"{source} links outside the site: {link}")
    if url.path.endswith("/") or path.is_dir():
        path /= "index.html"
    if not path.is_file() or not path.stat().st_size:
        raise SystemExit(f"{source} links to a missing or empty file: {link}")
    return path


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.source = source
        self.canonical = []
        self.stylesheets = set()
        self.ids = set()
        self.fragments = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            if attrs["id"] in self.ids:
                raise SystemExit(f"{self.source} has duplicate id {attrs['id']!r}")
            self.ids.add(attrs["id"])
        if "src" in attrs:
            check_link(self.source, attrs["src"])
        if "href" in attrs:
            target = check_link(self.source, attrs["href"])
            fragment = urlsplit(attrs["href"]).fragment
            if target and target.suffix == ".html" and fragment:
                self.fragments.append((target, unquote(fragment)))
            if target and attrs.get("rel") == "stylesheet":
                self.stylesheets.add(target)
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical.append(attrs.get("href"))
        if tag == "meta" and attrs.get("property") in ("og:image", "og:url"):
            check_link(self.source, attrs.get("content"))


def main():
    pages = {}
    urls = []
    stylesheets = set()
    for source in PAGES:
        page = Page(source)
        page.feed(source.read_text(encoding="utf-8"))
        page.close()
        pages[source] = page
        url = urljoin(f"{ORIGIN}/{source}", "./")
        if page.canonical != [url]:
            raise SystemExit(f"{source} must have one canonical URL matching {url}")
        urls.append(url)
        stylesheets.update(page.stylesheets)

    for source, page in pages.items():
        for target, fragment in page.fragments:
            if target not in pages or fragment not in pages[target].ids:
                raise SystemExit(f"{source} links to missing anchor {target}#{fragment}")

    for source in sorted(stylesheets):
        for link in CSS_URL.findall(source.read_text(encoding="utf-8")):
            check_link(source, link)

    sitemap = ElementTree.parse("sitemap.xml")
    locations = sitemap.findall("sm:url/sm:loc", {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"})
    if sorted(node.text or "" for node in locations) != sorted(urls):
        raise SystemExit("sitemap.xml must list each canonical page exactly once")
    if f"Sitemap: {ORIGIN}/sitemap.xml" not in Path("robots.txt").read_text().splitlines():
        raise SystemExit("robots.txt must point to the sitemap on the configured domain")
    print(f"Checked {len(urls)} pages, local links, stylesheets and sitemap.")


if __name__ == "__main__":
    main()
