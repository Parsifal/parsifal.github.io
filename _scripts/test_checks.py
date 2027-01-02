"""Regression tests for profile parsing and safe résumé updates."""

import unittest
from pathlib import Path
from queue import Empty
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch
from xml.etree import ElementTree

from check_layout import Handler, wait_for_result
from check_pdf import check_link_labels, check_print_update, typography, check_text, read_pdf, save_pdf
from check_site import ORIGIN, PAGE, Portfolio, local_path, versioned_css


class Checks(unittest.TestCase):
    def test_browser_exits_before_reporting(self):
        browser = Mock()
        browser.poll.return_value = 127
        with patch.object(Handler.results, "get", side_effect=Empty):
            with self.assertRaisesRegex(SystemExit, "status 127.*dark"):
                wait_for_result(browser, "dark")

    def test_browser_can_report_after_a_poll(self):
        browser = Mock()
        browser.poll.return_value = None
        with patch.object(Handler.results, "get", side_effect=[Empty, "PASS"]):
            self.assertEqual(wait_for_result(browser, "light"), "PASS")

    def test_layout_timeout_is_bounded(self):
        with patch("check_layout.monotonic", side_effect=[0, 46]):
            with self.assertRaisesRegex(SystemExit, "did not report.*light"):
                wait_for_result(Mock(), "light")

    def test_wrong_contact_destination(self):
        with self.assertRaisesRegex(SystemExit, "Contact label"):
            Portfolio('<body><a href="https://t.me/wrong"><span>t.me/right</span></a></body>')

    def test_empty_contact_destinations(self):
        for url, label in [("mailto:", ""), ("mailto:hi@", "hi@"), ("https://t.me/", "t.me")]:
            with self.subTest(url=url), self.assertRaisesRegex(SystemExit, "Invalid contact"):
                Portfolio(f'<body><a href="{url}">{label}</a></body>')

    def test_trailing_slash_only_allowed_on_web_profiles(self):
        Portfolio('<body><a href="https://t.me/parsifal_dev/">t.me/parsifal_dev</a></body>')
        with self.assertRaisesRegex(SystemExit, "Invalid contact"):
            Portfolio('<body><a href="mailto:hi@parsifal.dev/">hi@parsifal.dev</a></body>')

    def test_duplicate_after_skill_note(self):
        html = PAGE.read_text(encoding="utf-8").replace("<dd>", "<dd>Example (a, b), Example, ", 1)
        with self.assertRaisesRegex(SystemExit, "Duplicate skill"):
            Portfolio(html).check()

    def test_nested_markup(self):
        page = Portfolio(
            "<body><div hidden><div></div>hidden</div><input hidden><dd>Fas<b>ti</b>fy, Kibana</dd></body>"
        )
        self.assertEqual(page.skills, ["fastify", "kibana"])
        self.assertEqual("".join(page.words), "Fastify, Kibana")

    def test_version_only_updates_asset_attributes(self):
        html = """<script src='motion.js'></script><p>"motion.js"</p>
                  <img src="assets/mark.svg" alt="assets/mark.svg">"""
        updated = Portfolio(html).versioned_html()
        self.assertIn("src='motion.js?v=", updated)
        self.assertIn('src="assets/mark.svg?v=', updated)
        self.assertIn('<p>"motion.js"</p>', updated)
        self.assertIn('alt="assets/mark.svg"', updated)
        self.assertEqual(Portfolio(updated).versioned_html(), updated)

    def test_sharing_card_keeps_absolute_url(self):
        url = ORIGIN + "assets/card.jpg?v="
        html = f'<meta property="og:image" content="{url}old">'
        updated = Portfolio(html).versioned_html()
        self.assertIn(url, updated)
        self.assertNotIn("?v=old", updated)
        self.assertEqual(Portfolio(updated).versioned_html(), updated)

    def test_portrait_and_font_versions(self):
        html = '<source srcset="assets/portrait-dark.webp"><img src="assets/portrait-light.webp">'
        updated = Portfolio(html).versioned_html()
        self.assertEqual(updated.count("?v="), 2)
        self.assertEqual(Portfolio(updated).versioned_html(), updated)
        for font, sheet in [("mono-screen", "screen.css"), ("mono", "profile.css")]:
            updated = versioned_css(f'src: url("assets/{font}.woff2?v=stale")')
            self.assertNotIn("stale", updated)
            self.assertEqual(versioned_css(updated), updated)
            self.assertIn(updated, PAGE.with_name(sheet).read_text())

    def test_reordered_resume(self):
        page = Portfolio("""<body><section>
            <article><h3>First</h3> <p class="period">2025</p></article>
            <article><h3>Second</h3> <p class="period">2024</p></article>
            <p>English B2</p> <p>Indonesian A1</p>
        </section></body>""")
        for text in ["First 2024 Second 2025 English B2 Indonesian A1",
                     "First 2025 Second 2024 English A1 Indonesian B2"]:
            with self.subTest(text=text), patch("check_pdf.read_pdf", return_value=(text.split(), [])):
                with self.assertRaisesRegex(SystemExit, "Section text"):
                    check_text(page, "stale.pdf")

    def test_pdf_labels_follow_destinations_in_any_order(self):
        contacts = ["https://github.com/Parsifal", "https://www.linkedin.com/in/parsifal-dev"]
        xml = """<pdf2xml><page>
          <text><a href="https://www.linkedin.com/in/parsifal-dev"><b>linkedin.com/in/parsifal-dev</b></a></text>
          <text><a href="https://github.com/Parsifal">github.com/Parsifal</a></text>
        </page></pdf2xml>"""
        check_link_labels(ElementTree.fromstring(xml), contacts, "reordered.pdf")
        swapped = xml.replace(contacts[0], "TEMP").replace(contacts[1], contacts[0]).replace("TEMP", contacts[1])
        with self.assertRaisesRegex(SystemExit, "Incorrect contact labels"):
            check_link_labels(ElementTree.fromstring(swapped), contacts, "swapped.pdf")

    def test_print_typography(self):
        xml = """<page><fontspec id="0" family="AAAA+Mono" size="14" color="#6034df"/>
            <text top="51" font="0">CV</text></page>"""
        def styles(source):
            return typography(ElementTree.fromstring(source))
        split = xml.replace("CV", 'C</text><text top="51" font="0">V')
        self.assertEqual(styles(xml), styles(split.replace("AAAA", "BBBB")))
        self.assertNotEqual(styles(xml), styles(xml.replace("#6034df", "#7044cf")))
        self.assertNotEqual(styles(xml), styles(xml.replace("51", "52")))

    def test_print_style_edit_checks_fresh_render(self):
        with TemporaryDirectory() as directory, patch("check_pdf.print_pdf") as render:
            before = Path(directory)
            css = before / "profile.css"
            css.write_bytes(Path("profile.css").read_bytes())
            check_print_update(before, "chrome")
            render.assert_not_called()
            css.write_text("/* different source, possibly the same layout */")
            with patch("check_pdf.raster", side_effect=[b"same", b"same", b"new", b"old"]):
                check_print_update(before, "chrome")
                with self.assertRaisesRegex(SystemExit, "Print styles differ"):
                    check_print_update(before, "chrome")
            self.assertEqual(render.call_count, 2)

    def test_asset_stays_in_project(self):
        self.assertEqual(local_path("assets/mark.svg?v=1"), Path("assets/mark.svg"))
        with TemporaryDirectory(dir=".") as directory:
            link = Path(directory) / "linked"
            link.symlink_to(Path.cwd().parent, target_is_directory=True)
            with self.assertRaisesRegex(SystemExit, "outside project"):
                local_path(str(link.absolute().relative_to(Path.cwd())))

    def test_html_replace_failure_rolls_back_download(self):
        page = Portfolio(PAGE.read_text(encoding="utf-8"))
        page.check()
        pdf = page.download.read_bytes()
        with TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            html = root / "index.html"
            html.write_text(page.html, encoding="utf-8")
            page.download = root / "download.pdf"
            stage = root / "stage"
            stage.mkdir()
            candidate = stage / "resume.pdf"
            replace = Path.replace

            def fail_html(source, target):
                if target == html:
                    raise failure
                return replace(source, target)

            for failure in (PermissionError("HTML locked"), KeyboardInterrupt()):
                for previous in (None, b"previous"):
                    with self.subTest(failure=type(failure), previous=previous):
                        page.download.unlink(missing_ok=True)
                        if previous:
                            page.download.write_bytes(previous)
                        candidate.write_bytes(pdf)
                        with patch("check_pdf.PAGE", html), patch.object(Path, "replace", fail_html):
                            with self.assertRaises(type(failure)):
                                save_pdf(page, candidate, page.download)
                        self.assertEqual(html.read_text(encoding="utf-8"), page.html)
                        self.assertEqual(page.download.read_bytes() if page.download.exists() else None, previous)
                        self.assertFalse(list(root.glob(".print-*.bak")))

    def test_failed_restore_leaves_a_recoverable_copy(self):
        page = Portfolio(PAGE.read_text(encoding="utf-8"))
        page.check()
        pdf = page.download.read_bytes()
        with TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            html = root / "index.html"
            html.write_text(page.html, encoding="utf-8")
            page.download = root / "download.pdf"
            page.download.write_bytes(b"previous")
            replace = Path.replace

            def fail_after_pdf(source, target):
                if target == html or source.suffix == ".bak":
                    raise PermissionError("locked")
                return replace(source, target)

            with TemporaryDirectory(dir=root) as stage:
                candidate = Path(stage) / "resume.pdf"
                candidate.write_bytes(pdf)
                with patch("check_pdf.PAGE", html), patch.object(Path, "replace", fail_after_pdf):
                    with self.assertRaisesRegex(OSError, "Previous PDF saved") as error:
                        save_pdf(page, candidate, page.download)
            backup, = root.glob(".print-*.bak")
            self.assertIn(str(backup), str(error.exception))
            self.assertEqual(backup.read_bytes(), b"previous")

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
