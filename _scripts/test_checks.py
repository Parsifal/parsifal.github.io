"""Regression tests for profile parsing and safe résumé updates."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from check_pdf import save_pdf
from check_site import PAGE, Portfolio


class Checks(unittest.TestCase):
    def test_wrong_contact_destination(self):
        with self.assertRaisesRegex(SystemExit, "Contact label"):
            Portfolio('<body><a href="https://t.me/wrong"><span>t.me/right</span></a></body>')

    def test_nested_markup(self):
        page = Portfolio("<body><div hidden><div></div>hidden</div><input hidden>"
                         "<dd>Fas<b>ti</b>fy, Kibana</dd></body>")
        self.assertEqual(page.skills, ["fastify", "kibana"])
        self.assertEqual("".join(page.words), "Fastify, Kibana")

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


if __name__ == "__main__":
    unittest.main()
