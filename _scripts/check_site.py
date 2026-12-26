"""Check the static site without fetching external URLs. Run from the project root."""

import argparse
import hashlib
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
        self.updates = {}

    def check_asset(self, link):
        target = check_link(self.source, link)
        if target and target.suffix in {".css", ".js", ".pdf"}:
            version = hashlib.sha256(target.read_bytes()).hexdigest()[:12]
            current = urlsplit(link)._replace(query=f"v={version}").geturl()
            if current != link:
                self.updates[link] = current
        return target

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            if attrs["id"] in self.ids:
                raise SystemExit(f"{self.source} has duplicate id {attrs['id']!r}")
            self.ids.add(attrs["id"])
        if "src" in attrs:
            self.check_asset(attrs["src"])
        if "href" in attrs:
            target = self.check_asset(attrs["href"])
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update-assets", action="store_true", help="Refresh local CSS, JS and PDF URLs")
    args = parser.parse_args()
    pages = {}
    urls = []
    stylesheets = set()
    for source in PAGES:
        page = Page(source)
        page.feed(source.read_text(encoding="utf-8"))
        page.close()
        if page.updates and not args.update_assets:
            raise SystemExit(f"{source} has outdated links to {', '.join(page.updates)}. Run make assets.")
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

    for source, page in pages.items():
        if not page.updates:
            continue
        html = source.read_text(encoding="utf-8")
        for old, new in page.updates.items():
            for quote in ('"', "'"):
                html = html.replace(quote + old + quote, quote + new + quote)
        source.write_text(html, encoding="utf-8")
        print(f"Updated asset versions in {source}.")
    print(f"Checked {len(urls)} pages, local links, stylesheets and sitemap.")


if __name__ == "__main__":
    main()
