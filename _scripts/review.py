"""Playwright checks for first paint, continuous motion and the static business card."""

import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from check_layout import serve
from check_pdf import check_print_update


BOUNDS = """() => [...document.querySelectorAll('header, .download, .portrait img, h1, .role, .pitch, address')]
    .map(el => el.getBoundingClientRect().toJSON())"""


def check_first_paint(browser, url, size, output):
    """Check the first viewport while JS and fonts are in flight and after they arrive."""
    page = browser.new_page(viewport=size)
    scripts, fonts = [], []
    page.route("**/*.js*", lambda route: scripts.append(route))
    page.route("**/*.woff2*", lambda route: fonts.append(route))
    page.goto(url, wait_until="commit")
    image = page.locator(".portrait img")
    expect(image).to_be_visible()
    image.evaluate("img => img.decode()")
    expect(image).to_have_css("opacity", "1")
    page.wait_for_timeout(400)
    assert scripts and fonts
    before = page.evaluate(BOUNDS)
    if size["width"] == 390:
        assert page.evaluate("""() => document.querySelector(".profiles").getBoundingClientRect().top <
            document.querySelector(".email").getBoundingClientRect().bottom"""), "Fallback fonts wrap contacts"
    # The very first screen must already show symbols before the deferred JS arrives.
    name = page.locator("h1 > span").first
    expect(name).to_have_css("color", "rgba(0, 0, 0, 0)")
    assert name.evaluate("el => getComputedStyle(el, '::before').content.includes(el.dataset.type)")
    expect(page.get_by_role("heading", name="Andrey Kuranov")).to_be_visible()
    # Playwright waits for fonts when taking a screenshot. Keep only JS in flight.
    for route in fonts:
        route.continue_()
    if output:
        page.screenshot(path=output / f"first-paint-{size['width']}.png")
    # Endpoints alone miss a line that jumps when only one label finishes.
    page.evaluate("""() => {
        const labels = [...document.querySelectorAll('[data-type], picture, address')];
        for (const word of document.querySelectorAll('[data-type]')) {
            for (let i = 0; i < word.textContent.length; i++) {
                const range = new Range();
                range.setStart(word.firstChild, i);
                range.setEnd(word.firstChild, i + 1);
                labels.push(range);
            }
        }
        const positions = () => labels.flatMap(el => {
            const r = el.getBoundingClientRect();
            return [r.left, r.top, r.right, r.bottom];
        });
        const start = positions();
        window.maxShift = 0;
        function sample() {
            positions().forEach((v, i) => maxShift = Math.max(maxShift, Math.abs(v - start[i])));
            if (!document.documentElement.classList.contains("assembled")) requestAnimationFrame(sample);
        }
        sample();
    }""")
    page.unroute("**/*.js*")  # Let any module dependencies load normally.
    for route in scripts:
        route.continue_()
    page.wait_for_load_state("load")
    page.evaluate("document.fonts.ready")
    expect(page.locator("h1 .cipher").first).to_be_attached()
    expect(page.locator(".assembled")).to_have_count(1)
    expect(page.locator(".cipher")).to_have_count(0)
    expect(name).to_have_css("color", "rgb(20, 19, 33)")
    shift = page.evaluate("window.maxShift")
    assert shift < 0.5, f"Transient shift of {shift}px at {size}"
    assert page.evaluate(BOUNDS) == before, f"Late resources moved content at {size}"
    expect(image).to_have_css("opacity", "1")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()


def check_cold_portrait(browser, url):
    """Hold one asset at a time while the rest of the page starts."""
    for theme, resource in [("light", "portrait-light.webp"), ("dark", "mono-screen.woff2"),
                            ("light", "portrait-grid.js")]:
        page = browser.new_page(color_scheme=theme)
        pending = []
        page.route(f"**/{resource}*", lambda route: pending.append(route))
        page.add_init_script(path=Path(__file__).with_name("portrait_probe.js"))
        page.add_init_script("""
            window.grids = 0;
            // Deliver the late load notification after the canvas has been sized.
            new MutationObserver(records => {
                for (const record of records) {
                    if (record.target.matches(".portrait canvas") && ++grids === 1)
                        document.querySelector(".portrait img").dispatchEvent(new Event("load"));
                }
            }).observe(document, {subtree: true, attributes: true, attributeFilter: ["width"]});
            let sheet;
            const draw = CanvasRenderingContext2D.prototype.drawImage;
            CanvasRenderingContext2D.prototype.drawImage = function(source, ...args) {
                if (this.canvas.isConnected && source !== sheet) {
                    sheet = source;
                    const font = sheet.getContext('2d').font;
                    this.canvas.dataset.font = font.includes('JetBrains') ? 'web' : 'system';
                }
                return draw.call(this, source, ...args);
            };
        """)
        page.goto(url, wait_until="domcontentloaded", timeout=5000)
        layer = page.locator(".portrait canvas")
        if resource != "mono-screen.woff2":
            # The name must actually decode before we release the missing asset.
            expect(page.locator("h1 .cipher").first).to_be_attached()
            expect(page.locator(".assembled")).to_have_count(1)
            expect(layer).to_be_hidden()
        else:
            expect(layer).to_have_attribute("data-pulse", "visible", timeout=2000)
            expect(layer).to_have_attribute("data-font", "system")
        assert pending
        for route in pending:
            route.continue_()
        page.wait_for_load_state("load")
        expect(layer).to_be_visible()
        expect(layer).to_have_attribute("data-pulse", "visible", timeout=2000)
        expect(layer).to_have_attribute("data-font", "web")
        assert page.evaluate("grids") == 1, "Late load restarted the portrait"
        if resource == "portrait-grid.js":
            expect(page.locator(".cipher")).to_have_count(0)
        page.close()


def check_late_script(browser, url):
    """Read the card before releasing the script. It must never go back to code."""
    page = browser.new_page(color_scheme="light")
    pending = []
    page.route("**/*.js*", lambda route: pending.append(route))
    page.goto(url, wait_until="commit")
    name = page.locator("h1 > span").first
    expect(name).to_have_css("color", "rgba(0, 0, 0, 0)")
    expect(name).to_have_css("color", "rgb(20, 19, 33)")
    page.locator(".download").focus()
    page.locator(".download").blur()
    assert name.evaluate("el => getComputedStyle(el).color") == "rgb(20, 19, 33)"
    page.evaluate("""document.addEventListener('animationstart', e => {
        if (e.animationName === 'wave') window.replayed = true;
    })""")
    assert pending
    for route in pending:
        route.continue_()
    expect(page.locator(".assembled")).to_have_count(1)
    assert not page.evaluate("window.replayed") and not page.locator(".cipher").count()
    page.close()


def check_static(browser, url):
    for enabled in (False, True):
        page = browser.new_page(viewport=dict(width=844, height=390), java_script_enabled=enabled, color_scheme="light")
        if enabled:
            page.route("**/*.js*", lambda route: route.abort())
        page.goto(url)
        expect(page.get_by_role("button")).to_have_count(0)
        expect(page.locator(".portrait img")).to_be_visible()
        expect(page.locator(".pitch")).to_be_visible()
        expect(page.locator(".email")).to_be_visible()
        expect(page.get_by_role("link", name="Download CV")).to_be_visible()
        expect(page.locator("h1 > span").first).to_have_css("color", "rgb(20, 19, 33)")
        expect(page.locator(".cipher")).to_have_count(0)
        page.close()

    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""
        CanvasRenderingContext2D.prototype.getImageData = () => {
            throw new DOMException('Pixel readback unavailable', 'InvalidStateError');
        };
    """)
    page.goto(url)
    expect(page.locator(".assembled")).to_have_count(1)
    expect(page.locator(".portrait img")).to_have_css("opacity", "1")
    expect(page.locator(".portrait canvas")).to_be_visible()
    assert not errors, errors
    page.close()


def check_flight(browser, url, size, args):
    """Exercise dynamic viewport changes, native fullscreen and the software path."""
    mobile = size["width"] == 390
    page = browser.new_page(viewport=size, is_mobile=mobile and args.engine != "firefox", has_touch=mobile)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    if mobile:
        page.add_init_script("""
            const context = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function(kind, ...rest) {
                return kind === 'webgl2' ? null : context.call(this, kind, ...rest);
            };
            Element.prototype.requestFullscreen = () => Promise.reject(new Error('Fullscreen blocked'));
        """)
    page.goto(url)
    probe = Path(__file__).with_name("flight_probe.js").read_text()

    def check_edges(label):
        page.wait_for_function(f"""() => {{
            const r = ({probe})();
            return r && r.fits && r.aspect && r.controls;
        }}""", timeout=15000)
        report = page.evaluate(probe)
        assert report and all(report[k] for k in ("fits", "aspect", "controls")), report
        print(label, report, flush=True)
        if args.output:
            page.screenshot(path=args.output / f"flight-{label}.png")

    if mobile:
        page.locator("#enter").tap()
    else:
        page.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
        page.mouse.wheel(0, 120)
    expect(page.locator("#world")).to_be_visible(timeout=20000)
    expect(page.locator(".portrait canvas")).to_be_hidden()
    page.wait_for_function("() => +document.querySelector('#world').style.getPropertyValue('--hud') === 1", timeout=30000)
    check_edges(str(size["width"]))
    page.locator("#pilot").click()
    expect(page.locator("#pilot")).to_have_attribute("aria-label", "Resume autopilot")
    if mobile:
        assert not page.evaluate("!!document.fullscreenElement")
        expect(page.locator("#stick")).to_be_visible()
        page.set_viewport_size(dict(width=844, height=390))
        check_edges("landscape")
        page.set_viewport_size(dict(width=390, height=735))
        check_edges("short")
        page.set_viewport_size(size)
    elif args.engine == "chromium" and page.evaluate("document.fullscreenEnabled"):
        page.locator("#expand").click()
        page.wait_for_function("() => document.fullscreenElement === document.documentElement")
        check_edges("fullscreen")
    page.locator("#help").click()
    expect(page.locator("#guide")).to_be_visible()
    page.locator("#dismiss").click()
    page.locator("#leave").click()
    expect(page.locator("#world")).to_be_hidden(timeout=15000)
    page.wait_for_function("() => !document.fullscreenElement")
    expect(page.locator(".portrait canvas")).to_be_visible()
    assert not errors, errors
    page.close()

    if mobile:
        # Also exercise the normal renderer with a high-density touch viewport.
        page = browser.new_page(viewport=size, device_scale_factor=3, has_touch=True, reduced_motion="reduce")
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        page.keyboard.press("PageDown")
        expect(page.locator("#world")).to_be_hidden()
        page.locator("#enter").tap()
        expect(page.locator("#world")).to_be_visible(timeout=20000)
        expect(page.locator("#pilot")).to_have_attribute("aria-label", "Resume autopilot")
        check_edges("retina")
        page.locator("#leave").tap()
        expect(page.locator("#world")).to_be_hidden()
        page.wait_for_function("() => !document.fullscreenElement")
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
    page.on("request", lambda req: requests.append(req.url))
    page.add_init_script("""
        window.revealed = new Set();
        window.duplicates = false;
        document.addEventListener("animationstart", e => {
            if (e.animationName !== "wave") return;
            if (revealed.has(e.target)) window.duplicates = true;
            revealed.add(e.target);
        });
        window.draws = 0;
        window.trail = [];
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function(...args) {
            if (this.canvas.isConnected) {
                window.draws++;
                if (this.globalAlpha > .95) window.trail.push(args[5] / this.canvas.width);
            }
            return draw.apply(this, args);
        };
    """)
    page.goto(url)
    image = page.locator(".portrait img")
    layer = page.locator(".portrait canvas")
    expect(page.locator("#enter")).to_be_visible()
    expect(page.locator("#world")).to_be_hidden()
    expect(image).to_have_css("opacity", "1")
    images = [src for src in requests if ".webp" in src]
    assert images == [image.evaluate("img => img.currentSrc")] and "portrait-dark.webp" in images[0], images
    fonts = [src for src in requests if ".woff2" in src]
    assert sorted(fonts) == sorted(page.locator('link[as="font"]').evaluate_all("links => links.map(el => el.href)"))
    assert not any("/mono.woff2" in src for src in fonts), "Print font loaded on screen"
    page.evaluate("document.fonts.ready")
    before = page.evaluate(BOUNDS)
    expect(layer).to_be_visible()
    assert layer.bounding_box() == image.bounding_box(), "Character grid is misaligned"
    expect(page.locator("h1 .cipher").first).to_be_attached()
    heading = page.get_by_role("heading", name="Andrey Kuranov")
    expect(heading).to_be_visible()
    initial = page.locator("h1 .cipher").count()
    assert initial == 13, "The name should start entirely in code"
    capture("symbols")
    page.wait_for_function("() => document.querySelectorAll('h1 .cipher').length < 13")
    assert page.locator(".cipher").count(), "All letters appeared together"
    capture("decoding")
    expect(page.locator(".assembled")).to_have_count(1)
    expect(page.locator(".cipher")).to_have_count(0)
    assert page.evaluate(r"""!CSS.highlights.has("pending") && revealed.size ===
        [...document.querySelectorAll("[data-type]")].reduce((n, el) => n + el.textContent.trim().split(/\s+/).join('').length, 0)""")
    assert page.evaluate("""getComputedStyle(document.querySelector("h1 > span:last-child"), "::after")
        .animationName.includes("blink")""")
    assert page.evaluate(BOUNDS) == before, "Text animation moved the card"
    expect(page.get_by_role("heading", name="Andrey Kuranov")).to_be_visible()
    capture("live")
    page.evaluate("window.trail.length = 0")
    # A one-off entrance sweep must fail this check, even with the background still moving.
    page.wait_for_timeout(2400)
    # Count display frames with canvas work, independent of how many cells light up.
    paints = page.evaluate("""() => new Promise(resolve => {
        let last = draws, paints = 0;
        requestAnimationFrame(function start(t0) {
            requestAnimationFrame(function sample(t) {
                if (draws !== last) paints++;
                last = draws;
                if (t - t0 < 1000) requestAnimationFrame(sample);
                else resolve(paints * 1000 / (t - t0));
            });
        });
    })""")
    assert 0 < paints <= 33, f"Idle portrait painted {paints:.1f} frames/s"
    if mobile:
        assert not page.evaluate("window.trail.length")
        image.tap()
        page.wait_for_function("() => trail.some(x => Math.abs(x - .5) > .075)", timeout=1500)
        capture("tap")
        assert page.evaluate("trail.every(x => Math.abs(x - .5) < .17)"), "Tap painted a stroke"
        page.set_viewport_size(dict(width=844, height=390))
        assert layer.bounding_box() == image.bounding_box()
        page.set_viewport_size(size)
    else:
        # Check both ends of a stroke and an immediate reversal across the face.
        assert not page.evaluate("window.trail.length"), "Idle motion too bright"
        # Background depth reacts even when the pointer is outside the portrait.
        page.mouse.move(24, 100)
        page.wait_for_function("() => document.querySelector('.field').style.translate !== ''")
        assert not page.evaluate("window.trail.length")
        box = image.bounding_box()
        for x in (.34, .54, .34):
            page.evaluate("window.trail.length = 0")
            page.mouse.move(box["x"] + x * box["width"], box["y"] + .32 * box["height"])
            page.wait_for_function("x => trail.some(col => Math.abs(col - x) < .025)", arg=x, timeout=1500)
        capture("pointer")
        page.mouse.move(0, 0)

    page.emulate_media(color_scheme="light")
    page.wait_for_function("""() => {
        const img = document.querySelector('.portrait img');
        return img.currentSrc.includes('portrait-light.webp') && img.complete && img.naturalWidth;
    }""")
    expect(layer).to_be_visible()
    expect(page.locator(".download")).to_have_css("background-color", "rgb(20, 19, 33)")
    capture("light")
    # Check the actual drawing coordinates against the decoded silhouette, including the lens.
    assert image.evaluate("""img => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        return portraitCells(0).every(({x, y}) => {
            for (let j = y; j < y + dy; j++)
                for (let i = x; i < x + dx; i++)
                    if (data[4 * (j * canvas.width + i) + 3] !== 255) return false;
            return true;
        });
    }"""), "Animated glyph overlaps a transparent edge"
    # A late start should not synchronize the rows.
    assert page.evaluate("""() => {
        const time = 3_600_000;
        const cells = portraitCells(time);
        return cells.length > 0 && cells.every(c => c.start <= time && time - c.start < c.period);
    }"""), "New portrait is out of phase"
    page.emulate_media(reduced_motion="reduce")
    expect(layer).to_be_hidden()
    expect(image).to_have_css("opacity", "1")
    assert page.evaluate("getComputedStyle(document.querySelector('.field'), '::before').animationName") == "none"
    assert page.evaluate("""getComputedStyle(document.querySelector("h1 > span:last-child"), "::after")
        .animationName === "none" && !document.querySelector(".field").style.translate""")
    draws = page.evaluate("window.draws")
    page.wait_for_timeout(160)
    assert page.evaluate("window.draws") == draws, "Still drawing under reduced motion"
    page.emulate_media(reduced_motion="no-preference")
    expect(layer).to_be_visible()
    page.wait_for_function("n => window.draws > n", arg=draws, timeout=1500)
    assert not page.evaluate("window.duplicates") and not page.locator(".cipher").count(), "Text replayed"
    assert page.evaluate(BOUNDS) == before
    page.locator(".skip").focus()
    expect(page.locator(".skip")).to_be_in_viewport()
    page.keyboard.press("Tab")
    expect(page.locator(".brand")).to_be_focused()
    page.keyboard.press("Tab")
    expect(page.locator(".download")).to_be_focused()
    with page.expect_download() as download:
        page.keyboard.press("Enter")
    assert download.value.path().read_bytes() == Path(download.value.suggested_filename).read_bytes()
    assert all(src.startswith(url) for src in requests), "Unexpected external request"
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", choices=["chromium", "webkit", "firefox"], default="chromium")
    parser.add_argument("--before", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw, serve(".") as url:
        engine = getattr(pw, args.engine)
        binary = os.getenv("CHROME") if engine.name == "chromium" else None
        if args.before:
            check_print_update(args.before, os.getenv("CHROME") or pw.chromium.executable_path)
        browser = engine.launch(executable_path=binary or engine.executable_path)
        check_static(browser, url)
        check_cold_portrait(browser, url)
        check_late_script(browser, url)
        for width, height in [(390, 844), (1440, 900)]:
            size = dict(width=width, height=height)
            check_first_paint(browser, url, size, args.output)
            check_motion(browser, url, size, args)
            check_flight(browser, url, size, args)
            print(args.engine, browser.version, width, "PASS", flush=True)
        browser.close()
