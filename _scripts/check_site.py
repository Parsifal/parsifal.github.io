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
VOID = "area base br col embed hr img input link meta param source track wbr".split()


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def local_path(url):
    parsed = urlsplit(url)
    path = Path(parsed.path.lstrip("/"))
    require(not parsed.netloc and not parsed.scheme and ".." not in path.parts, f"Not local: {url}")
    return path


def asset(url):
    path = local_path(url)
    require(path.is_file() and path.stat().st_size, f"Missing or empty: {path}")
    return path


class Portfolio(HTMLParser):
    """Collect the printable profile separately from navigation and the decorative portrait."""

    def __init__(self, html):
        super().__init__()
        self.html = html
        self.ids = []
        self.links = []
        self.contacts = []
        self.files = []
        self.canonical = []
        self.download_url = None
        self.words = []
        self.skills = []
        self.in_body = False
        self.skipped = []
        self.contact_start = None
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
                require(self.download_url is None, "Duplicate PDF link")
                self.download_url = href
            elif not href.startswith("#"):
                self.contacts.append(href)
                self.contact_start = len(self.words)
        if tag == "body":
            self.in_body = True
        if tag == "dd":
            self.skill_start = len(self.words)
        skip = tag == "nav" or "hidden" in attrs or "download" in attrs or "skip" in attrs.get("class", "").split()
        if tag not in VOID and (self.skipped or skip):
            self.skipped.append(tag)

    def handle_endtag(self, tag):
        if self.skipped and tag == self.skipped[-1]:
            self.skipped.pop()
        if tag == "a" and self.contact_start is not None:
            url = self.contacts[-1]
            label = "".join(self.words[self.contact_start:]).strip()
            expected = re.sub(r"^(mailto:|https://(?:www\.)?)", "", url).rstrip("/")
            require(label == expected, f"Contact label {label!r} does not match {url}")
            self.contact_start = None
        if tag == "dd":
            group = "".join(self.words[self.skill_start:]).partition(" (")[0]
            self.skills.extend(s.strip().casefold() for s in group.split(",") if s.strip())
        if tag == "body":
            self.in_body = False

    def handle_data(self, data):
        if self.in_body and not self.skipped:
            self.words.append(data)

    def check(self):
        require(self.canonical == [ORIGIN], "Check the canonical URL")
        require(len(self.ids) == len(set(self.ids)), "Duplicate HTML id")
        repeats = [url for url, n in Counter(self.links).items() if n > 1]
        require(not repeats, f"Duplicate links: {repeats}")
        for url in self.links:
            if url.startswith("#"):
                require(url[1:] in self.ids, f"Broken anchor: {url}")
        require(self.download_url, "Expected one PDF link")
        self.download = local_path(self.download_url)
        require(self.download.suffix == ".pdf", "Download must be a PDF")
        require(ORIGIN in self.contacts, "Check the homepage link")
        targets = [urlsplit(url) for url in self.contacts]
        expected = [urlsplit(ORIGIN).netloc, "github.com", "www.linkedin.com", "t.me"]
        require(Counter((t.scheme, t.netloc) for t in targets) ==
                Counter([("https", host) for host in expected] + [("mailto", "")]),
                "Expected one email and one HTTPS link per profile")
        require(len(set(self.skills)) == len(self.skills), "Duplicate skill")
        require({"fastify", "kibana"}.issubset(self.skills), "Missing Fastify or Kibana")
        sitemap = ElementTree.parse("sitemap.xml")
        require([s.text for s in sitemap.findall(".//{*}loc")] == [ORIGIN], "Check the sitemap")
        require(f"Sitemap: {ORIGIN}sitemap.xml" in Path("robots.txt").read_text().splitlines(),
                "Check robots.txt")

    def versioned_html(self, candidate=None):
        """Calculate all URLs before replacing the download or the HTML."""
        html = self.html
        for url in dict.fromkeys(self.files):
            if candidate and url == self.download_url:
                path, source = self.download, candidate
            else:
                path = source = asset(url)
            if path.suffix == ".css":
                for dep in re.findall(r'url\(["\x27]?([^"\x27)]+)', path.read_text(encoding="utf-8")):
                    asset(dep)
            if path.suffix in {".css", ".js", ".pdf", ".svg"}:
                version = hashlib.sha256(source.read_bytes()).hexdigest()[:12]
                current = f"{path}?v={version}"
                if url != current:
                    require(f'"{url}"' in html or f"'{url}'" in html, f"Quote the asset URL: {url}")
                    for quote in ('"', "'"):
                        html = html.replace(quote + url + quote, quote + current + quote)
        return html


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update-assets", action="store_true")
    args = parser.parse_args()
    page = Portfolio(PAGE.read_text(encoding="utf-8"))
    page.check()
    updated = page.versioned_html()
    if updated != page.html:
        require(args.update_assets, "Outdated asset URLs. Run make assets.")
        PAGE.write_text(updated, encoding="utf-8")
    print("Checked contacts, skills, sections, assets and sitemap.")


if __name__ == "__main__":
    main()
