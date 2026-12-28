"""Print a validated résumé or compare a fresh proof with the download."""

import argparse
import os
import re
import shutil
import subprocess
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

from check_site import PAGE, Portfolio, require


def read_pdf(path, contacts):
    def read(command, *args):
        require(shutil.which(command), f"Missing PDF tool: {command}. Install poppler-utils.")
        return subprocess.check_output([command, *args], text=True, env={**os.environ, "LC_ALL": "C"})

    # Poppler can recover truncated files. A fresh Chrome print must be complete.
    data = path.read_bytes()
    require(data.startswith(b"%PDF-") and data.rstrip().endswith(b"%%EOF"), f"Incomplete PDF: {path}")
    info = read("pdfinfo", path)
    require(re.search(r"^Pages:\s+1$", info, re.M) and "(A4)" in info, f"Expected one A4 page: {path}")
    links = re.findall(r"Annotation\s+(\S+)", read("pdfinfo", "-url", path))
    require(Counter(links) == Counter(contacts), f"Contact links differ in {path}: {links}")
    return read("pdftotext", "-layout", path, "-")


def check_text(page, path):
    words = read_pdf(path, page.contacts).split()
    # Print repositions dates and uppercases headings. Keep punctuation and word counts.
    source = Counter("".join(page.words).casefold().split())
    printed = Counter(map(str.casefold, words))
    require(source == printed, f"Missing in print: {source - printed}. Extra: {printed - source}.")
    # Dates float to the right in print. Counting words alone misses swapped dates.
    text = " ".join(words)
    for job in page.jobs:
        require(" ".join(job.split()) in text, f"Job dates differ in print: {job}")
    return words


def save_pdf(page, candidate, output):
    check_text(page, candidate)
    if output.parent.resolve() / output.name != page.download.absolute():
        candidate.replace(output)
        return

    updated = candidate.with_name(PAGE.name)
    updated.write_text(page.versioned_html(candidate), encoding="utf-8")
    require(PAGE.read_text(encoding="utf-8") == page.html, "Profile changed during printing. Retry make pdf.")
    candidate.replace(output)
    updated.replace(PAGE)


def print_pdf(page, chrome, output):
    require(chrome, "Set CHROME to a Chrome or Chromium executable.")
    require(output.suffix == ".pdf", "Choose a .pdf output path")
    with TemporaryDirectory(dir=output.parent.resolve(), prefix=".print-") as tmp:
        candidate = Path(tmp) / "resume.pdf"
        flags = [chrome, "--headless", "--disable-gpu", "--no-pdf-header-footer"]
        flags.extend([f"--user-data-dir={tmp}/profile", f"--print-to-pdf={candidate}"])
        subprocess.run([*flags, PAGE.resolve().as_uri()], check=True, timeout=60)
        save_pdf(page, candidate, output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chrome")
    parser.add_argument("pdf")
    args = parser.parse_args()
    page = Portfolio(PAGE.read_text(encoding="utf-8"))
    page.check()
    if args.chrome is not None:
        output = Path(args.pdf) if args.pdf else page.download
        print_pdf(page, args.chrome, output)
    else:
        proof = check_text(page, Path(args.pdf))
        saved = read_pdf(page.download, page.contacts)
        require(proof == saved.split(), "Download differs from the fresh print. Run make pdf.")
    print("One A4 page. Contact links and profile text match.")


if __name__ == "__main__":
    main()
