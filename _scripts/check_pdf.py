"""Compare a fresh Chrome print, the committed download and the visible profile."""

import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

from check_site import PAGE, Portfolio, asset, require


def read_pdf(path, contacts):
    def read(command, *args):
        return subprocess.check_output([command, *args], text=True)

    info = read("pdfinfo", path)
    require(re.search(r"^Pages:\s+1$", info, re.M) and "(A4)" in info, f"Expected one A4 page: {path}")
    links = re.findall(r"Annotation\s+(\S+)", read("pdfinfo", "-url", path))
    require(Counter(links) == Counter(contacts), f"Contact links differ in {path}: {links}")
    return read("pdftotext", "-layout", path, "-")


def tokens(text):
    # Print repositions contact details, dates and headings. Preserve word counts.
    return Counter(re.findall(r"\w+", text.casefold()))


def main():
    page = Portfolio(PAGE.read_text(encoding="utf-8"))
    current = read_pdf(Path(sys.argv[1]), page.contacts)
    source = tokens("".join(page.words))
    printed = tokens(current)
    require(source == printed, f"Missing in print: {source - printed}. Extra: {printed - source}.")
    saved = read_pdf(asset(page.downloads[0]), page.contacts)
    require(current.split() == saved.split(), "Download differs from the fresh print. Run make pdf.")
    print("One A4 page. All links and profile text match the download and fresh print.")


if __name__ == "__main__":
    main()
