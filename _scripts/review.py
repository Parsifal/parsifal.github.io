"""Optional Playwright checks. Run from the repository root with an installed browser."""

import argparse
import os
from base64 import b64encode
from pathlib import Path
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from check_layout import serve
from check_pdf import check_print_update


def check_mobile_navigation(page, url, size):
    menu = page.locator(".menu summary")
    nav = page.locator("nav")
    menu.press("Enter")
    expect(nav).to_be_visible()
    page.keyboard.press("Tab")
    expect(nav.locator("a").first).to_be_focused()
    page.keyboard.press("Escape")
    expect(menu).to_be_focused()
    expect(nav).to_be_hidden()

    menu.tap()
    expect(nav).to_be_visible()
    page.locator(".location").tap()
    expect(nav).to_be_hidden()
    menu.tap()
    page.set_viewport_size(dict(width=1024, height=768))
    expect(menu).to_be_hidden()
    expect(page.locator(".menu")).to_have_js_property("open", False)
    page.set_viewport_size(size)
    expect(nav).to_be_hidden()
    menu.tap()
    nav.locator("a").first.tap()
    expect(page).to_have_url(url + "#skills")
    expect(nav.locator("a").first).to_have_attribute("aria-current", "location")
    expect(nav).to_be_hidden()
    expect(page.locator(".portrait")).not_to_be_in_viewport()
    page.set_viewport_size(dict(width=844, height=390))
    page.set_viewport_size(dict(width=390, height=760))
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")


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


def has_highlights(layer):
    return layer.evaluate("""canvas => canvas.getContext('2d')
        .getImageData(0, 0, canvas.width, canvas.height).data.some(value => value > 0)""")


def sample(browser, root, width, current):
    size = dict(width=width, height=844 if width == 390 else 900)
    page = browser.new_page(viewport=size, color_scheme="dark", has_touch=width == 390)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""
        window.accents = [];
        document.addEventListener("animationstart", e => accents.push(e.animationName));
    """)
    requests = []
    page.on("request", lambda req: requests.append(req.url) if ".webp" in req.url else None)
    frames = []
    with serve(root) as url:
        page.goto(url)
        page.evaluate("document.fonts.ready")
        start = monotonic()

        def capture():
            frames.append(b64encode(page.screenshot()).decode())

        image = page.locator(".portrait img")
        layer = page.locator(".portrait canvas")
        bounds = image.bounding_box()
        capture()
        if current:
            expect(image).to_have_css("opacity", "1")
            assert requests == [image.evaluate("img => img.currentSrc")], requests
            assert "portrait-dark.webp" in requests[0]
            expect(layer).to_be_visible()
            assert layer.bounding_box() == bounds, "Character grid is misaligned"

        page.wait_for_timeout(max(0, 1000 - 1000 * (monotonic() - start)))
        capture()
        if current:
            assert image.bounding_box() == bounds
            expect(image).to_have_css("opacity", "1")
            assert has_highlights(layer), "Missing character sweep"
            expect(layer).to_be_hidden()
        capture()
        if current:
            assert frames[1] != frames[2], "The sweep did not change any pixels"
            assert image.bounding_box() == bounds
            if width == 1440:
                image.hover()
                expect(layer).to_be_visible()
                page.wait_for_timeout(120)
                assert has_highlights(layer), "Mouse did not light the portrait"
                expect(layer).to_be_hidden()
                page.mouse.move(5, 5)
            else:
                image.tap()
                expect(layer).to_be_hidden()

        page.evaluate("document.querySelector('#experience').scrollIntoView({behavior:'instant'})")
        page.wait_for_timeout(300)
        capture()
        if current:
            assert {"grow", "settle"} <= set(page.evaluate("accents")), "Missing scroll accents"
        page.evaluate("scrollTo({top:0,behavior:'instant'})")
        page.wait_for_timeout(700)
        capture()
        if current:
            assert frames[2] == frames[-1], "Portrait replayed after scrolling back"
            page.emulate_media(color_scheme="light")
            page.wait_for_function("""() => {
                const img = document.querySelector('.portrait img');
                return img.currentSrc.includes('portrait-light.webp') && img.complete && img.naturalWidth;
            }""")
            expect(layer).to_be_hidden()
            page.emulate_media(reduced_motion="reduce")
            expect(page.locator("html")).to_have_css("scroll-behavior", "auto")
            image.hover()
            expect(layer).to_be_hidden()
            if width == 390:
                check_mobile_navigation(page, url, size)
            else:
                check_tall_navigation(page, url)
        assert not errors, errors
        page.close()
    return frames


def check_native_navigation(browser):
    """Keep links and the portrait usable with scripting disabled or a failed script request."""
    with serve(".") as url:
        for enabled in (False, True):
            page = browser.new_page(viewport=dict(width=844, height=390), java_script_enabled=enabled,
                                    reduced_motion="reduce")
            if enabled:
                page.route("**/*.js*", lambda route: route.abort())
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


def check_first_paint(browser, width):
    """Check the first viewport while JS and fonts are in flight and after they arrive."""
    size = dict(width=width, height=844 if width == 390 else 900)
    page = browser.new_page(viewport=size)
    pending = []
    page.route("**/*.js*", lambda route: pending.append(route))
    page.route("**/*.woff2*", lambda route: pending.append(route))
    boxes = """() => [...document.querySelectorAll('header, .portrait img, h1, .role, address, #skills')]
        .map(el => el.getBoundingClientRect().toJSON())"""
    with serve(".") as url:
        page.goto(url, wait_until="commit")
        image = page.locator(".portrait img")
        expect(image).to_be_visible()
        image.evaluate("img => img.decode()")
        expect(image).to_have_css("opacity", "1")
        # Let the browser paint the fallback fonts before completing the requests.
        page.wait_for_timeout(250)
        assert any(".js" in route.request.url for route in pending)
        assert any(".woff2" in route.request.url for route in pending)
        before = page.evaluate(boxes)
        for route in pending:
            route.continue_()
        page.wait_for_load_state("load")
        page.evaluate("document.fonts.ready")
        assert page.evaluate(boxes) == before, f"Late resources moved content at {width}px"
        expect(image).to_have_css("opacity", "1")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()


def check_motion_preferences(browser):
    page = browser.new_page(viewport=dict(width=390, height=844))
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    with serve(".") as url:
        page.goto(url)
        layer = page.locator(".portrait canvas")
        expect(layer).to_be_visible()
        page.emulate_media(reduced_motion="reduce")
        expect(layer).to_be_hidden()
        page.emulate_media(reduced_motion="no-preference")
        expect(layer).to_be_hidden()
        page.add_init_script("""
            CanvasRenderingContext2D.prototype.getImageData = () => {
                document.documentElement.dataset.blocked = 'true';
                throw new DOMException('Blocked', 'SecurityError');
            };
        """)
        page.reload()
        expect(page.locator("html")).to_have_attribute("data-blocked", "true")
        expect(page.locator(".portrait img")).to_have_css("opacity", "1")
        expect(layer).to_be_hidden()
        assert not errors, errors
    page.close()


def review(browser, args, width):
    check_first_paint(browser, width)
    rows = []
    if args.before:
        rows.append(("Before", sample(browser, args.before, width, False)))
    rows.append(("After", sample(browser, ".", width, True)))
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
        cell = 240 if width == 390 else 400
        labels = ["Loaded", "Sweep", "Settled", "Experience", "Return"]
        page = browser.new_page(viewport=dict(width=cell * len(labels) + 88, height=500))
        html = f"""<style>body {{background:#22232b;color:white;font:16px system-ui;}}
            section {{display:grid;grid-template-columns:72px repeat({len(labels)},{cell}px);align-items:center}}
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
        check_motion_preferences(browser)
        for width in (390, 1440):
            review(browser, args, width)
        browser.close()
