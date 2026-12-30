"""Optional Playwright checks. Run from the repository root with an installed browser."""

import argparse
import os
from base64 import b64encode
from pathlib import Path
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from check_layout import serve
from check_pdf import check_print_update

PROBE = """
window.draws = 0;
window.tiles = 0;
const draw = CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
    if (this.canvas.isConnected && source instanceof HTMLCanvasElement && args.length === 8) window.tiles++;
    return draw.call(this, source, ...args);
};
const clear = CanvasRenderingContext2D.prototype.clearRect;
CanvasRenderingContext2D.prototype.clearRect = function (...args) {
    if (this.canvas.isConnected) window.draws++;
    return clear.apply(this, args);
};
window.reading = () => [...document.querySelectorAll(
    "h1, .role, .download, nav a, address a, #experience h3"
)].map(el => [el.textContent, el.offsetWidth, el.offsetHeight, getComputedStyle(el).opacity]);
"""


def expect_redraw(page, previous):
    page.wait_for_function("before => window.draws > before", arg=previous, timeout=3000)


def stopped(page):
    page.wait_for_timeout(160)
    count = page.evaluate("draws")
    page.wait_for_timeout(220)
    assert count == page.evaluate("draws"), "Canvas is still painting"


def check_tall_navigation(page, url):
    def follow(name):
        page.get_by_role("link", name=name, exact=True).click()
        expect(page).to_have_url(url + "#" + name.lower())
        expect(page.locator('nav a[aria-current="location"]')).to_have_text(name)

    # Experience is already in the upper third when Skills reaches the header.
    page.set_viewport_size(dict(width=1440, height=1920))
    follow("Skills")
    assert page.evaluate("scrollY + innerHeight < document.documentElement.scrollHeight - 1")
    # Both links land at the bottom. Only the fragment changes on the second click.
    page.set_viewport_size(dict(width=1440, height=2200))
    follow("Education")
    bottom = page.evaluate("scrollY")
    follow("Experience")
    assert page.evaluate("scrollY") == bottom > 0, "Expected links to share a scroll position"


def sample(browser, root, width, current):
    size = dict(width=width, height=844 if width == 390 else 900)
    page = browser.new_page(viewport=size, color_scheme="dark", has_touch=width == 390)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(PROBE)
    frames = []
    with serve(root) as url:
        page.goto(url)
        page.evaluate("document.fonts.ready")
        start = monotonic()
        original = page.evaluate("reading()")

        def capture():
            if current:
                assert page.evaluate("reading()") == original, "Content or layout changed"
                assert not page.locator(".decode, [data-decode]").count()
            frames.append(b64encode(page.screenshot()).decode())

        for ms in (0, 300, 800, 1500, 3500):
            page.wait_for_timeout(max(0, ms - 1000 * (monotonic() - start)))
            capture()
        if current:
            assert page.evaluate("draws") > 1, "No entrance frames"
            stopped(page)
            assert page.evaluate("tiles") > 400, "No character tiles"
            expect(page.locator("picture img")).to_have_css("opacity", "0")
            if width == 1440:
                count = page.evaluate("draws")
                page.locator("picture").hover()
                expect_redraw(page, count)
                page.wait_for_timeout(650)
                stopped(page)
        page.evaluate("document.querySelector('#experience').scrollIntoView({behavior:'instant'})")
        page.wait_for_timeout(150)
        capture()
        page.evaluate("scrollTo({top:0,behavior:'instant'})")
        page.wait_for_timeout(150)
        capture()
        if current:
            stopped(page)
            if width == 390:
                menu = page.locator(".menu summary")
                menu.tap()
                expect(page.locator("nav")).to_be_visible()
                page.locator(".location").tap()
                expect(page.locator("nav")).to_be_hidden()
                menu.tap()
                page.set_viewport_size(dict(width=1024, height=768))
                expect(menu).to_be_hidden()
                expect(page.locator(".menu")).to_have_js_property("open", False)
                page.set_viewport_size(size)
                expect(page.locator("nav")).to_be_hidden()
                menu.tap()
                page.locator("nav a").first.tap()
                expect(page).to_have_url(url + "#skills")
                expect(page.locator("nav a").first).to_have_attribute("aria-current", "location")
                expect(page.locator("nav")).to_be_hidden()
                expect(page.locator(".portrait")).not_to_be_in_viewport()
                page.set_viewport_size(dict(width=844, height=390))
                page.set_viewport_size(dict(width=390, height=760))
                assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
            # Reload would restore the Skills fragment and leave the portrait offscreen.
            page.goto(url)
            expect(page).to_have_url(url)
            expect(page.locator(".portrait")).to_be_in_viewport()
            expect(page.locator("canvas")).to_be_visible()
            expect_redraw(page, page.evaluate("draws"))
            page.evaluate("scrollTo({top:document.body.scrollHeight,behavior:'instant'})")
            stopped(page)
            page.emulate_media(color_scheme="light", reduced_motion="reduce")
            page.evaluate("scrollTo({top:0,behavior:'instant'})")
            page.wait_for_timeout(250)
            assert page.evaluate("document.querySelector('picture img').currentSrc.includes('signal-light')")
            count = page.evaluate("draws")
            page.locator("picture").hover()
            stopped(page)
            assert count == page.evaluate("draws"), "Mouse triggered reduced motion"
            if width == 1440:
                check_tall_navigation(page, url)
        assert not errors, errors
        page.close()
    return frames


def check_native_navigation(browser):
    """Keep links and the poster usable with scripting disabled or a failed script request."""
    with serve(".") as url:
        for enabled in (False, True):
            page = browser.new_page(viewport=dict(width=844, height=390), java_script_enabled=enabled,
                                    reduced_motion="reduce")
            if enabled:
                page.route("**/portrait.js*", lambda route: route.abort())
            page.goto(url)
            menu = page.locator(".menu summary")
            expect(menu).to_be_visible()
            expect(page.locator("picture img")).to_be_visible()
            expect(page.locator("picture img")).to_have_css("opacity", "1")
            header = page.locator("header").bounding_box()
            status = page.locator(".status").bounding_box()
            assert header["y"] + header["height"] <= status["y"], "Navigation covers availability"
            menu.click()
            expect(page.locator("nav")).to_be_visible()
            page.get_by_role("link", name="Skills").click()
            expect(page).to_have_url(url + "#skills")
            page.close()


def check_slow_load(browser):
    """Delay the script and one unrelated font across the first paint."""
    page = browser.new_page(viewport=dict(width=390, height=844))
    scripts, italics = [], []
    page.route("**/portrait.js*", lambda route: scripts.append(route))
    page.route("**/mono-italic.woff2*", lambda route: italics.append(route))
    boxes = """() => [...document.querySelectorAll('header, .portrait, h1, address, #skills')]
        .map(el => el.getBoundingClientRect().toJSON())"""
    with serve(".") as url:
        page.goto(url, wait_until="commit")
        expect(page.locator(".menu summary")).to_be_visible()
        page.evaluate("""Promise.all([
          document.querySelector("picture img").decode(),
          document.fonts.load('800 16px "JetBrains Mono"'),
          document.fonts.load('700 16px "DM Sans"'),
          document.fonts.load('400 16px "DM Sans"')
        ])""")
        expect(page.locator("picture img")).to_have_css("opacity", "1")
        before = page.evaluate(boxes)
        scripts.pop().continue_()
        expect(page.locator("canvas")).to_be_visible()
        expect(page.locator("picture img")).to_have_css("opacity", "0")
        assert page.evaluate(boxes) == before, "Starting the renderer moved the page"
        italics.pop().continue_()
        page.evaluate("document.fonts.ready")
        assert page.evaluate(boxes) == before, "The italic font moved the page"
    page.close()


def check_fallback(browser):
    """Privacy settings can deny a read or return a transparent bitmap."""
    page = browser.new_page(viewport=dict(width=390, height=844), reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""
        CanvasRenderingContext2D.prototype.getImageData = function (x, y, w, h) {
            document.documentElement.dataset.sampled = "true";
            if (location.search === "?blocked") throw new DOMException("Blocked", "SecurityError");
            return this.createImageData(w, h);
        };
    """)
    with serve(".") as url:
        for mode in ("blocked", "empty"):
            page.goto(url + "?" + mode)
            expect(page.locator("html")).to_have_attribute("data-sampled", "true")
            expect(page.locator("canvas")).to_be_hidden()
            expect(page.locator("picture img")).to_have_css("opacity", "1")
            menu = page.locator(".menu summary")
            menu.press("Enter")
            expect(page.locator("nav")).to_be_visible()
            page.keyboard.press("Tab")
            expect(page.locator("nav a").first).to_be_focused()
            page.keyboard.press("Escape")
            expect(menu).to_be_focused()
            expect(page.locator("nav")).to_be_hidden()
    page.close()
    assert not errors, errors


def review(browser, args, width):
    rows = []
    if args.before:
        rows.append(("Before", sample(browser, args.before, width, False)))
    rows.append(("After", sample(browser, ".", width, True)))
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
        cell = 240 if width == 390 else 400
        page = browser.new_page(viewport=dict(width=cell * 7 + 88, height=500))
        labels = ["Loaded", "300 ms", "800 ms", "1500 ms", "Settled", "Experience", "Return"]
        html = f"""<style>body {{background:#22232b;color:white;font:16px system-ui;}}
            section {{display:grid;grid-template-columns:72px repeat(7,{cell}px);align-items:center}}
            img {{width:calc(100% - 4px);padding:2px}}</style><section><b>{width}px</b>"""
        html += "".join(f"<span>{label}</span>" for label in labels)
        for label, frames in rows:
            html += f"<span>{label}</span>"
            html += "".join(f'<img src="data:image/png;base64,{data}">' for data in frames)
        page.set_content(html + "</section>")
        page.screenshot(path=args.output / f"motion-{args.engine}-{width}.png", full_page=True)
        page.close()
    print(args.engine, browser.version, width, "PASS", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", choices=["chromium", "webkit", "firefox"], default="chromium")
    parser.add_argument("--before", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.before:
        check_print_update(args.before)
    with sync_playwright() as pw:
        engine = getattr(pw, args.engine)
        binary = os.getenv("CHROME") if engine.name == "chromium" else None
        browser = engine.launch(executable_path=binary or engine.executable_path)
        check_native_navigation(browser)
        check_slow_load(browser)
        check_fallback(browser)
        for width in (390, 1440):
            review(browser, args, width)
        browser.close()
