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


def contact_label(url):
    if url.startswith("mailto:"):
        return url.removeprefix("mailto:")
    return re.sub(r"^https://(?:www\.)?", "", url).rstrip("/")


def local_path(url):
    parsed = urlsplit(url)
    path = Path(parsed.path.lstrip("/"))
    require(not parsed.netloc and not parsed.scheme and ".." not in path.parts, f"Not local: {url}")
    require(path.resolve().is_relative_to(Path.cwd()), f"Asset outside project: {url}")
    return path


def asset(url):
    path = local_path(url)
    require(path.is_file() and path.stat().st_size, f"Missing or empty: {path}")
    return path


def versioned_url(path, source):
    version = hashlib.sha256(source.read_bytes()).hexdigest()[:12]
    return f"{path}?v={version}"


def versioned_css(css):
    def replace(match):
        path = asset(match[1])
        return match[0].replace(match[1], versioned_url(path, path))

    return re.sub(r'url\(["\x27]?([^"\x27)]+)', replace, css)


class Portfolio(HTMLParser):
    """Collect the printable profile separately from navigation and the decorative portrait."""

    def __init__(self, html):
        super().__init__()
        self.html = html
        self.ids = set()
        self.links = set()
        self.contacts = []
        self.files = {}
        self.canonical = []
        self.download_url = None
        self.words = []
        self.sections_start = None
        self.skills = []
        self.in_body = False
        self.skipped = []
        self.contact_start = None
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            require(attrs["id"] not in self.ids, "Duplicate HTML id")
            self.ids.add(attrs["id"])
        resource = attrs.get("srcset" if tag == "source" else "src")
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical.append(attrs["href"])
        elif tag == "link":
            resource = attrs.get("href")
        elif tag == "meta" and attrs.get("property") == "og:image":
            resource = attrs["content"].removeprefix(ORIGIN)
        elif tag == "a":
            href = attrs["href"]
            require(href not in self.links, f"Duplicate link: {href}")
            self.links.add(href)
            if "download" in attrs:
                require(self.download_url is None, "Duplicate PDF link")
                self.download_url = resource = href
            elif not href.startswith("#"):
                self.contacts.append(href)
                self.contact_start = len(self.words)
        if resource is not None:
            self.files[self.get_starttag_text()] = resource
        if tag == "body":
            self.in_body = True
        if tag == "section" and self.sections_start is None:
            self.sections_start = len(self.words)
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
            label = "".join(self.words[self.contact_start :]).strip()
            expected = contact_label(url)
            if url.startswith("mailto:"):
                require(re.fullmatch(r"[^@\s]+@[^@\s/?#]+", expected), f"Invalid contact: {url}")
            elif url != ORIGIN:
                require(urlsplit(url).path.strip("/"), f"Invalid contact: {url}")
            require(label == expected, f"Contact label {label!r} does not match {url}")
            self.contact_start = None
        if tag == "dd":
            # A skill note may contain commas and may be followed by more skills.
            group = re.sub(r"\s*\([^()]*\)", "", "".join(self.words[self.skill_start :]))
            self.skills.extend(s.strip().casefold() for s in group.split(",") if s.strip())
        if tag == "body":
            self.in_body = False

    def handle_data(self, data):
        if self.in_body and not self.skipped:
            self.words.append(data)

    def check(self):
        require(self.canonical == [ORIGIN], "Check the canonical URL")
        for url in self.links:
            if url.startswith("#"):
                require(url[1:] in self.ids, f"Broken anchor: {url}")
        require(self.download_url, "Expected one PDF link")
        self.download = local_path(self.download_url)
        require(self.download.suffix == ".pdf", "Download must be a PDF")
        require(ORIGIN in self.contacts, "Check the homepage link")
        hosts = [urlsplit(ORIGIN).netloc, "github.com", "www.linkedin.com", "t.me", "www.instagram.com"]
        expected = Counter([("https", host) for host in hosts] + [("mailto", "")])
        targets = Counter((t.scheme, t.netloc) for t in map(urlsplit, self.contacts))
        require(targets == expected, "Expected one email and one HTTPS link per profile")
        require(len(set(self.skills)) == len(self.skills), "Duplicate skill")
        require(any(self.skills), "Empty skills list")
        sitemap = ElementTree.parse("sitemap.xml")
        require([s.text for s in sitemap.findall(".//{*}loc")] == [ORIGIN], "Check the sitemap")
        require(f"Sitemap: {ORIGIN}sitemap.xml" in Path("robots.txt").read_text().splitlines(), "Check robots.txt")

    def versioned_html(self, candidate=None):
        """Calculate all URLs before replacing the download or the HTML."""
        html = self.html
        for tag, url in self.files.items():
            if candidate and url == self.download_url:
                path, source = self.download, candidate
            else:
                path = source = asset(url)
            if path.suffix == ".css":
                css = path.read_text(encoding="utf-8")
                require(css == versioned_css(css), f"Outdated URLs in {path}. Run make assets.")
            if path.suffix not in {".css", ".jpg", ".js", ".pdf", ".svg", ".woff2", ".webp"}:
                continue
            current = versioned_url(path, source)
            if tag.startswith("<meta") and ORIGIN in tag:
                url, current = ORIGIN + url, ORIGIN + current
            if url != current:
                pattern = rf"""(\s(?:href|src|srcset|content)\s*=\s*)(["']){re.escape(url)}\2"""
                updated, count = re.subn(pattern, rf"\1\g<2>{current}\2", tag)
                require(count == 1, f"Quote the asset URL: {url}")
                html = html.replace(tag, updated)
        return html


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update-assets", action="store_true")
    args = parser.parse_args()
    page = Portfolio(PAGE.read_text(encoding="utf-8"))
    page.check()
    if args.update_assets:
        for url in page.files.values():
            path = local_path(url)
            if path.suffix == ".css":
                css = path.read_text(encoding="utf-8")
                updated = versioned_css(css)
                if css != updated:
                    path.write_text(updated, encoding="utf-8")
    updated = page.versioned_html()
    if updated != page.html:
        require(args.update_assets, "Outdated asset URLs. Run make assets.")
        PAGE.write_text(updated, encoding="utf-8")
    print("Checked contacts, skills, sections, assets and sitemap.")


if __name__ == "__main__":
    main()
