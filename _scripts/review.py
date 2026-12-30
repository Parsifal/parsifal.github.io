"""Playwright checks for first paint, continuous motion and the static business card."""

import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from check_layout import serve
from check_pdf import check_print_update


BOUNDS = """() => [...document.querySelectorAll('header, .download, .portrait img, h1, .role, .pitch, address')]
    .map(el => el.getBoundingClientRect().toJSON())"""


def check_first_paint(browser, url, size):
    """Check the first viewport while JS and fonts are in flight and after they arrive."""
    page = browser.new_page(viewport=size)
    pending = []
    page.route("**/*.js*", lambda route: pending.append(route))
    page.route("**/*.woff2*", lambda route: pending.append(route))
    page.goto(url, wait_until="commit")
    image = page.locator(".portrait img")
    expect(image).to_be_visible()
    image.evaluate("img => img.decode()")
    expect(image).to_have_css("opacity", "1")
    page.wait_for_timeout(400)
    assert any(".js" in route.request.url for route in pending)
    assert any(".woff2" in route.request.url for route in pending)
    before = page.evaluate(BOUNDS)
    page.evaluate("""() => {
        window.replayed = false;
        document.addEventListener('animationstart', e => {
            if (e.animationName === 'read') window.replayed = true;
        });
    }""")
    for route in pending:
        route.continue_()
    page.wait_for_load_state("load")
    page.evaluate("document.fonts.ready")
    if page.evaluate("performance.getEntriesByName('first-contentful-paint').length"):
        assert not page.evaluate("window.replayed") and not page.locator(".cipher").count(), "Late text scramble"
    assert page.evaluate(BOUNDS) == before, f"Late resources moved content at {size}"
    expect(image).to_have_css("opacity", "1")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()


def check_static(browser, url):
    for enabled in (False, True):
        page = browser.new_page(viewport=dict(width=844, height=390), java_script_enabled=enabled)
        if enabled:
            page.route("**/*.js*", lambda route: route.abort())
        page.goto(url)
        expect(page.locator(".motion")).to_be_hidden()
        expect(page.locator(".portrait img")).to_be_visible()
        expect(page.locator(".pitch")).to_be_visible()
        expect(page.locator(".email")).to_be_visible()
        expect(page.get_by_role("link", name="Download CV")).to_be_visible()
        page.close()

    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""
        CanvasRenderingContext2D.prototype.getImageData = () => {
            document.documentElement.dataset.blocked = 'true';
            throw new DOMException('Blocked', 'SecurityError');
        };
    """)
    page.goto(url)
    expect(page.locator("html")).to_have_attribute("data-blocked", "true")
    expect(page.locator(".portrait img")).to_have_css("opacity", "1")
    expect(page.locator(".portrait canvas")).to_be_hidden()
    assert not errors, errors
    page.close()


def check_motion(browser, url, size, args):
    mobile = size["width"] == 390
    page = browser.new_page(viewport=size, color_scheme="dark", has_touch=mobile)

    def capture(label):
        if args.output:
            page.screenshot(path=args.output / f"{label}-{size['width']}.png")

    if args.before and args.output:
        with serve(args.before) as previous:
            page.goto(previous)
            page.wait_for_timeout(1600)
            capture("before")

    requests, errors = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda req: requests.append(req.url) if ".webp" in req.url else None)
    page.add_init_script("""
        window.revealed = [];
        document.addEventListener("animationstart", e => {
            if (e.animationName === "read") revealed.push(e.target);
        });
        window.draws = 0;
        window.peak = 0;
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function(...args) {
            if (this.canvas.isConnected) {
                window.draws++;
                window.peak = Math.max(window.peak, this.globalAlpha);
            }
            return draw.apply(this, args);
        };
    """)
    page.goto(url)
    image = page.locator(".portrait img")
    layer = page.locator(".portrait canvas")
    button = page.locator(".motion")
    expect(image).to_have_css("opacity", "1")
    assert requests == [image.evaluate("img => img.currentSrc")] and "portrait-dark.webp" in requests[0], requests
    page.evaluate("document.fonts.ready")
    before = page.evaluate(BOUNDS)
    expect(layer).to_be_visible()
    assert layer.bounding_box() == image.bounding_box(), "Character grid is misaligned"
    capture("decoding")
    expect(page.locator(".cipher")).to_have_count(0)
    assert page.evaluate("""[...document.querySelectorAll('[data-type]')].every(el => revealed.includes(el))""")
    assert page.evaluate(BOUNDS) == before, "Text animation moved the card"
    expect(page.get_by_role("heading", name="Andrey Kuranov")).to_be_visible()
    capture("live")
    # A one-off entrance sweep must fail this check, even with the background still moving.
    page.wait_for_timeout(2400)
    draws = page.evaluate("window.draws")
    assert draws > 0
    page.wait_for_function("n => window.draws > n", arg=draws, timeout=1500)
    if mobile:
        image.tap()
        page.set_viewport_size(dict(width=844, height=390))
        assert layer.bounding_box() == image.bounding_box()
        page.set_viewport_size(size)
        button.tap()
    else:
        # Idle glyphs have a lower peak alpha than the interactive trail.
        assert page.evaluate("window.peak") < .95
        image.hover()
        page.wait_for_function("() => window.peak > .95", timeout=2000)
        capture("pointer")
        button.press("Space")

    expect(button).to_have_accessible_name("Resume animation")
    assert page.evaluate("getComputedStyle(document.querySelector('.field'), '::before').animationPlayState") == "paused"
    draws = page.evaluate("window.draws")
    page.wait_for_timeout(200)
    assert page.evaluate("window.draws") == draws, "Animation still drawing after pause"
    button.press("Enter")
    expect(button).to_have_accessible_name("Pause animation")
    page.wait_for_function("n => window.draws > n", arg=draws, timeout=1500)

    page.emulate_media(color_scheme="light")
    page.wait_for_function("""() => {
        const img = document.querySelector('.portrait img');
        return img.currentSrc.includes('portrait-light.webp') && img.complete && img.naturalWidth;
    }""")
    expect(layer).to_be_visible()
    expect(page.locator(".download")).to_have_css("background-color", "rgb(20, 19, 33)")
    capture("light")
    page.emulate_media(reduced_motion="reduce")
    expect(layer).to_be_hidden()
    expect(button).to_be_hidden()
    expect(image).to_have_css("opacity", "1")
    page.emulate_media(reduced_motion="no-preference")
    expect(layer).to_be_visible()
    assert page.evaluate("revealed.length === new Set(revealed).size"), "Text animation replayed"
    assert page.evaluate(BOUNDS) == before
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", choices=["chromium", "webkit", "firefox"], default="chromium")
    parser.add_argument("--before", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.before:
        check_print_update(args.before)
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw, serve(".") as url:
        engine = getattr(pw, args.engine)
        binary = os.getenv("CHROME") if engine.name == "chromium" else None
        browser = engine.launch(executable_path=binary or engine.executable_path)
        check_static(browser, url)
        for width, height in [(390, 844), (1440, 900)]:
            size = dict(width=width, height=height)
            check_first_paint(browser, url, size)
            check_motion(browser, url, size, args)
            print(args.engine, browser.version, width, "PASS", flush=True)
        browser.close()
