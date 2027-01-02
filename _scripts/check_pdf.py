"""Print a validated résumé or compare a fresh proof with the download."""

import argparse
import os
import re
import shutil
import subprocess
from collections import Counter
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from xml.etree import ElementTree

from check_site import PAGE, Portfolio, contact_label, local_path, require


def typography(xml):
    # Different Chrome versions split the same heading into different text runs.
    fonts = {f.get("id"): (f.get("family").split("+")[-1], f.get("size"), f.get("color"))
             for f in xml.iter("fontspec")}
    return [(char, line.get("top"), fonts[line.get("font")]) for line in xml.iter("text")
            for char in "".join(line.itertext()) if not char.isspace()]


def check_link_labels(xml, contacts, path):
    # Poppler associates text with the clickable rectangles, regardless of annotation order.
    links = xml.iter("a")
    actual = Counter((a.get("href"), "".join(a.itertext()).strip()) for a in links)
    expected = Counter((url, contact_label(url)) for url in contacts)
    require(actual == expected, f"Incorrect contact labels or destinations in {path}: {actual - expected}")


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
    xml = ElementTree.fromstring(read("pdftohtml", "-xml", "-i", "-stdout", path))
    check_link_labels(xml, contacts, path)
    return read("pdftotext", "-layout", path, "-").split(), typography(xml)


def check_text(page, path):
    words, styles = read_pdf(path, page.contacts)
    # The header changes order in print. The résumé sections must keep their sequence.
    source = Counter("".join(page.words).casefold().split())
    printed = Counter(map(str.casefold, words))
    require(source == printed, f"Missing in print: {source - printed}. Extra: {printed - source}.")
    sections = "".join(page.words[page.sections_start :]).casefold().split()
    require(sections and list(map(str.casefold, words[-len(sections) :])) == sections,
            "Section text or order differs in print.")
    return words, styles


def compare_pdf(page, proof):
    words, styles = check_text(page, proof)
    download, printed = read_pdf(page.download, page.contacts)
    require(words == download, "Download differs from the fresh print. Run make pdf.")
    require(styles == printed, "PDF typography or line positions differ. Run make pdf.")


def raster(path):
    require(shutil.which("pdftoppm"), "Install poppler-utils for PDF rendering.")
    return subprocess.check_output(["pdftoppm", "-singlefile", "-r", "96", path])


def check_print_update(before):
    """A color or spacing change can leave every word in the proof unchanged."""
    css = Path("profile.css")
    if (before / css).is_file() and (before / css).read_bytes() == css.read_bytes():
        return
    # The download may have moved or been renamed in the same change.
    old = Portfolio((before / PAGE).read_text(encoding="utf-8"))
    if not old.download_url:
        return
    previous = before / local_path(old.download_url)
    page = Portfolio(PAGE.read_text(encoding="utf-8"))
    page.check()
    require(raster(previous) != raster(page.download),
            "Print styles changed without a visible résumé update. Run make pdf and commit the PDF and HTML.")


def save_pdf(page, candidate, output):
    check_text(page, candidate)
    if output.parent.resolve() / output.name != page.download.absolute():
        candidate.replace(output)
        return

    updated = candidate.with_name(PAGE.name)
    updated.write_text(page.versioned_html(candidate), encoding="utf-8")
    backup = None
    try:
        if output.exists():
            # Keep the backup outside the disposable Chrome directory in case recovery fails.
            with NamedTemporaryFile(dir=output.parent, prefix=".print-", suffix=".bak", delete=False) as file:
                backup = Path(file.name)
            shutil.copy2(output, backup)
        require(PAGE.read_text(encoding="utf-8") == page.html, "Profile changed during printing. Retry make pdf.")
        candidate.replace(output)
        updated.replace(PAGE)
    finally:
        # The staged files reveal which replacements finished even after Ctrl+C.
        if not candidate.exists() and updated.exists():
            if backup is None:
                output.unlink()
            else:
                try:
                    backup.replace(output)
                except OSError as error:
                    raise OSError(f"Could not restore {output}. Previous PDF saved at {backup}") from error
        elif backup is not None:
            backup.unlink()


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
        compare_pdf(page, Path(args.pdf))
    print("One A4 page. Contact links and profile text match.")


if __name__ == "__main__":
    main()
