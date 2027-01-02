"""Check early and ongoing portrait animation in macOS Safari."""

from http.server import SimpleHTTPRequestHandler
from io import BytesIO
from pathlib import Path
from time import sleep

from PIL import Image, ImageChops
from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait

from check_layout import serve


# Sample inside the page. A WebDriver round trip can outlast the whole reveal.
PROBE = Path(__file__).with_name("portrait_probe.js").read_text()


class MotionTest(SimpleHTTPRequestHandler):
    # SafariDriver has no motion preference override. On reduced-motion VMs only,
    # invert that single media feature in the local test response.
    reduced = False
    requests = []

    def end_headers(self):
        if "?v=" in self.path:
            self.send_header("Cache-Control", "public, max-age=3600")
            self.requests.append(self.path)
        super().end_headers()

    def do_GET(self):
        path = self.path.split("?")[0]
        if path not in ("/motion.js", "/screen.css"):
            return super().do_GET()
        data = Path(path[1:]).read_text()
        if self.reduced:
            if path == "/motion.js":
                data = data.replace("prefers-reduced-motion: reduce", "prefers-reduced-motion: no-preference")
            else:
                data = data.replace("prefers-reduced-motion: no-preference", "prefers-reduced-motion: reduce")
        if path == "/motion.js":
            data += "\n" + PROBE
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(path))
        self.end_headers()
        self.wfile.write(data.encode())


def portrait(browser, name):
    # Crop to the face so the blinking text cursor cannot influence the result.
    box = browser.execute_script("""
        const canvas = document.querySelector('.portrait canvas');
        const r = canvas.getBoundingClientRect();
        return [(r.x + .25*r.width)/innerWidth, (r.y + .25*r.height)/innerHeight,
                (r.x + .65*r.width)/innerWidth, (r.y + .65*r.height)/innerHeight];
    """)
    screen = Image.open(BytesIO(browser.get_screenshot_as_png())).convert("RGB")
    screen.save(name + ".png")
    region = screen.crop([round(f * n) for f, n in zip(box, screen.size * 2)])
    assert min(region.size) > 50, "Portrait missing"
    return region


def flight_visible(browser):
    # Safari may present the WebGL surface after the controls have painted.
    screen = Image.open(BytesIO(browser.get_screenshot_as_png())).convert("RGB")
    screen.save("warm-flight.png")
    w, h = screen.size
    gray = screen.convert("L")
    # The card underneath is light. Check all edges, then require bright particles
    # in the middle so a solid dark background cannot pass on its own.
    edges = [(0, 0, w, 3), (0, h - 3, w, h), (0, 0, 3, h), (w - 3, 0, w, h)]
    for box in edges:
        strip = gray.crop(box)
        if sum(strip.histogram()[:90]) < strip.width * strip.height * .8:
            return False
    center = gray.crop((w // 4, h // 4, w * 3 // 4, h * 3 // 4))
    return sum(center.histogram()[125:]) > 100


with webdriver.Safari() as browser, serve(".", MotionTest) as url:
    browser.get(url + "robots.txt")
    MotionTest.reduced = browser.execute_script("return matchMedia('(prefers-reduced-motion: reduce)').matches")
    print("Safari", browser.capabilities["browserVersion"], "runner reduced motion", MotionTest.reduced)
    for visit in ("cold", "warm"):
        MotionTest.requests.clear()
        browser.get(url)
        if visit == "warm":
            assert not MotionTest.requests, f"Versioned assets fetched again: {MotionTest.requests}"
        WebDriverWait(browser, 8).until(
            lambda d: d.execute_script("return document.documentElement.classList.contains('assembled')")
        )
        opening = browser.execute_script("return window.opening")
        frames = opening["frames"]
        sleep(1)
        before = portrait(browser, visit + "-before")
        sleep(0.6)
        diff = ImageChops.difference(before, portrait(browser, visit + "-after")).convert("L")
        # In the frozen portrait the faint background shifted luminance by at most 17.
        changed = sum(diff.histogram()[30:])
        assert opening["peak"] >= 100, f"{visit}: no opening wave ({opening})"
        assert len(frames) == 2, f"{visit}: portrait stayed still during the name reveal ({frames})"
        assert changed > 50, f"{visit}: no visible idle motion ({changed} changed pixels)"
        print("Safari", visit, "PASS", opening, changed, "changed pixels after reveal")
        if visit == "warm":
            probe = Path(__file__).with_name("flight_probe.js").read_text()
            browser.execute_script("""
                window.flightErrors = [];
                for (const level of ['error', 'warn']) {
                    const log = console[level];
                    console[level] = (...args) => {
                        window.flightErrors.push(args.map(e => String(e) + ' ' + (e?.stack || '')).join(' '));
                        log.apply(console, args);
                    };
                }
                window.addEventListener('error', e => window.flightErrors.push(e.message));
            """)
            browser.find_element("id", "enter").click()
            wait = WebDriverWait(browser, 30)
            try:
                wait.until(lambda d: d.execute_script(
                    "return +document.querySelector('#world').style.getPropertyValue('--hud') === 1"
                ))
            except Exception:
                browser.save_screenshot("warm-flight-error.png")
                print("Safari flight did not start", browser.execute_script(
                    "return [document.querySelector('#world').open,document.querySelector('#enter').innerText,flightErrors]"
                ))
                raise
            report = browser.execute_script(f"return ({probe})();")
            renderer = browser.execute_async_script("""
                const done = arguments[0];
                const gl = document.querySelector('#space').getContext('webgl2');
                if (!gl) return done(['Canvas 2D']);
                requestAnimationFrame(() => {
                    const rgba = new Uint8Array(4);
                    gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
                    done(['WebGL 2', gl.drawingBufferWidth, gl.drawingBufferHeight, gl.getError(), [...rgba]]);
                });
            """)
            print("Safari renderer", renderer, report)
            wait.until(flight_visible, "Flight did not paint edge to edge")
            assert report and all(report[k] for k in ("fits", "aspect", "controls")), report
            print("Safari flight PASS", report)
            browser.find_element("id", "leave").click()
            wait.until(lambda d: d.execute_script("return !document.querySelector('#world').open"))
        browser.get(url + "robots.txt")
