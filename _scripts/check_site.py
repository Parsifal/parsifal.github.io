"""Check the single HTML source and refresh content-based asset URLs on request."""

import argparse
import hashlib
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

PAGE = Path("index.html")
ORIGIN = "https://" + Path("CNAME").read_text().strip() + "/"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def asset(url):
    parsed = urlsplit(url)
    path = Path(parsed.path.lstrip("/"))
    require(not parsed.netloc and not parsed.scheme and ".." not in path.parts, f"Not local: {url}")
    require(path.is_file() and path.stat().st_size, f"Missing or empty: {path}")
    return path


def versioned(path):
    version = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
    return f"{path}?v={version}"


class Portfolio(HTMLParser):
    """Collect the printable profile separately from navigation and the decorative portrait."""

    def __init__(self, html):
        super().__init__()
        self.ids = []
        self.links = []
        self.contacts = []
        self.files = []
        self.canonical = []
        self.downloads = []
        self.words = []
        self.skills = []
        self.in_body = self.in_skill = False
        self.skip_until = None
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical.append(attrs["href"])
        elif tag == "link" and "href" in attrs:
            self.files.append(attrs["href"])
        if tag == "meta" and attrs.get("property") == "og:image":
            self.files.append(attrs["content"].removeprefix(ORIGIN))
        if "src" in attrs:
            self.files.append(attrs["src"])
        if tag == "a":
            href = attrs["href"]
            self.links.append(href)
            if "download" in attrs:
                self.files.append(href)
                self.downloads.append(href)
            elif not href.startswith("#"):
                self.contacts.append(href)
        if tag == "body":
            self.in_body = True
        if tag == "dd":
            self.in_skill = True
        if not self.skip_until and (tag == "nav" or "hidden" in attrs or
                                    attrs.get("class") in ("skip", "download")):
            self.skip_until = tag

    def handle_endtag(self, tag):
        if tag == self.skip_until:
            self.skip_until = None
        if tag == "dd":
            self.in_skill = False
        if tag == "body":
            self.in_body = False

    def handle_data(self, data):
        if self.in_body and not self.skip_until:
            self.words.append(data)
            if self.in_skill and not data.lstrip().startswith("("):
                self.skills.append(data)

    def check(self):
        require(self.canonical == [ORIGIN], "Check the canonical URL")
        require(len(self.ids) == len(set(self.ids)), "Duplicate HTML id")
        repeats = [url for url, n in Counter(self.links).items() if n > 1]
        require(not repeats, f"Duplicate links: {repeats}")
        for url in self.links:
            if url.startswith("#"):
                require(url[1:] in self.ids, f"Broken anchor: {url}")
        require(len(self.downloads) == 1, "Expected one PDF link")
        require(asset(self.downloads[0]).suffix == ".pdf", "Download must be a PDF")
        for host in ("github.com", "www.linkedin.com", "t.me"):
            require(sum(urlsplit(url).hostname == host for url in self.contacts) == 1, f"Check {host} links")
        require(sum(url.startswith("mailto:") for url in self.contacts) == 1, "Check the email link")
        skills = [s.strip().casefold() for s in ",".join(self.skills).split(",") if s.strip()]
        require(len(set(skills)) == len(skills), "Duplicate skill")
        require({"fastify", "kibana"}.issubset(skills), "Missing Fastify or Kibana")
        sitemap = ElementTree.parse("sitemap.xml")
        require([s.text for s in sitemap.findall(".//{*}loc")] == [ORIGIN], "Check the sitemap")
        require(f"Sitemap: {ORIGIN}sitemap.xml" in Path("robots.txt").read_text().splitlines(),
                "Check robots.txt")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update-assets", action="store_true")
    args = parser.parse_args()
    html = PAGE.read_text(encoding="utf-8")
    page = Portfolio(html)
    page.check()
    for url in page.files:
        path = asset(url)
        if path.suffix == ".css":
            for dep in re.findall(r'url\(["\x27]?([^"\x27)]+)', path.read_text(encoding="utf-8")):
                asset(dep)
        if path.suffix not in {".css", ".pdf", ".svg"}:
            continue
        current = versioned(path)
        if url != current:
            require(args.update_assets, f"Outdated URL for {path}. Run make assets.")
            for quote in ('"', "'"):
                html = html.replace(quote + url + quote, quote + current + quote)
    if args.update_assets and html != PAGE.read_text(encoding="utf-8"):
        PAGE.write_text(html, encoding="utf-8")
    print("Checked contacts, skills, sections, assets and sitemap.")


if __name__ == "__main__":
    main()
