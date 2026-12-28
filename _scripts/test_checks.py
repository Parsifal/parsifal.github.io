"""Regression tests for profile parsing and safe résumé updates."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from check_pdf import check_text, read_pdf, save_pdf
from check_site import PAGE, Portfolio


class Checks(unittest.TestCase):
    def test_wrong_contact_destination(self):
        with self.assertRaisesRegex(SystemExit, "Contact label"):
            Portfolio('<body><a href="https://t.me/wrong"><span>t.me/right</span></a></body>')

    def test_empty_contact_destinations(self):
        for url, label in [("mailto:", ""), ("mailto:hi@", "hi@"), ("https://t.me/", "t.me")]:
            with self.subTest(url=url), self.assertRaisesRegex(SystemExit, "Invalid contact"):
                Portfolio(f'<body><a href="{url}">{label}</a></body>')

    def test_duplicate_after_skill_note(self):
        html = PAGE.read_text(encoding="utf-8").replace("Fastify", "Fastify (Node.js, backend), Fastify")
        with self.assertRaisesRegex(SystemExit, "Duplicate skill"):
            Portfolio(html).check()

    def test_nested_markup(self):
        page = Portfolio(
            "<body><div hidden><div></div>hidden</div><input hidden><dd>Fas<b>ti</b>fy, Kibana</dd></body>"
        )
        self.assertEqual(page.skills, ["fastify", "kibana"])
        self.assertEqual("".join(page.words), "Fastify, Kibana")

    def test_version_only_updates_asset_attributes(self):
        html = """<script src='portrait.js'></script><p>"portrait.js"</p>
                  <img src="assets/mark.svg" alt="assets/mark.svg">"""
        updated = Portfolio(html).versioned_html()
        self.assertIn("src='portrait.js?v=", updated)
        self.assertIn('src="assets/mark.svg?v=', updated)
        self.assertIn('<p>"portrait.js"</p>', updated)
        self.assertIn('alt="assets/mark.svg"', updated)
        self.assertEqual(Portfolio(updated).versioned_html(), updated)

    def test_reordered_resume(self):
        page = Portfolio("""<body><section>
            <article><p class="period">2025</p> <h3>First</h3></article>
            <article><p class="period">2024</p> <h3>Second</h3></article>
            <p>English B2</p> <p>Indonesian A1</p>
        </section></body>""")
        for text in ["First 2024 Second 2025 English B2 Indonesian A1",
                     "First 2025 Second 2024 English A1 Indonesian B2"]:
            with self.subTest(text=text), patch("check_pdf.read_pdf", return_value=text):
                with self.assertRaisesRegex(SystemExit, "Section text"):
                    check_text(page, "stale.pdf")

    def test_stale_print_preserves_download(self):
        page = Portfolio(PAGE.read_text(encoding="utf-8").replace("</main>", "new text</main>"))
        page.check()
        with TemporaryDirectory() as directory:
            candidate = Path(directory) / "candidate.pdf"
            output = Path(directory) / "previous.pdf"
            output.write_bytes(b"previous")
            pdf = page.download.read_bytes()
            for data, reason in [(pdf[:-8], "Incomplete PDF"), (pdf, "Missing in print")]:
                candidate.write_bytes(data)
                with self.assertRaisesRegex(SystemExit, reason):
                    save_pdf(page, candidate, output)
                self.assertEqual(output.read_bytes(), b"previous")

    def test_missing_pdf_tool_has_actionable_message(self):
        with TemporaryDirectory() as directory:
            pdf = Path(directory) / "resume.pdf"
            pdf.write_bytes(b"%PDF-\n%%EOF")
            with patch("check_pdf.shutil.which", return_value=None):
                with self.assertRaisesRegex(SystemExit, "Missing PDF tool: pdfinfo.*poppler-utils"):
                    read_pdf(pdf, [])


if __name__ == "__main__":
    unittest.main()
