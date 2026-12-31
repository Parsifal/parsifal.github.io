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
PROBE = """
window.opening = [];
window.diag = {ticks: 0, visible: 0, text: 0, samples: 0};
window.addEventListener('error', e => {diag.error = e.message;});
requestAnimationFrame(function checkOpening() {
    const canvas = document.querySelector('.portrait canvas');
    diag.ticks++;
    if (canvas && !canvas.hidden) diag.visible++;
    if (document.querySelector('h1 .cipher')) diag.text++;
    if (canvas && !canvas.hidden && document.querySelector('h1 .cipher')) {
        diag.samples++;
        const pixels = canvas.getContext('2d').getImageData(320, 320, 240, 200).data;
        let alpha = 0;
        for (let i = 3; i < pixels.length; i += 4) alpha += pixels[i];
        if (alpha && alpha !== opening[0]) opening.push(alpha);
    }
    if (opening.length < 2 && !document.documentElement.classList.contains('assembled'))
        requestAnimationFrame(checkOpening);
});
"""


class MotionTest(SimpleHTTPRequestHandler):
    # SafariDriver has no motion preference override. On reduced-motion VMs only,
    # invert that single media feature in the local test response.
    reduced = False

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


with webdriver.Safari() as browser, serve(".", MotionTest) as url:
    browser.get(url + "robots.txt")
    MotionTest.reduced = browser.execute_script("return matchMedia('(prefers-reduced-motion: reduce)').matches")
    print("Safari", browser.capabilities["browserVersion"], "runner reduced motion", MotionTest.reduced)
    for visit in ("cold", "warm"):
        browser.get(url)
        WebDriverWait(browser, 8).until(
            lambda d: d.execute_script("return document.documentElement.classList.contains('assembled')")
        )
        frames = browser.execute_script("return window.opening")
        print(visit, frames, browser.execute_script("""
            const c = document.querySelector('canvas');
            return [window.diag, c.hidden, c.width, document.documentElement.className, performance.now()];
        """))
        sleep(1)
        before = portrait(browser, visit + "-before")
        sleep(0.6)
        diff = ImageChops.difference(before, portrait(browser, visit + "-after")).convert("L")
        # In the frozen portrait the faint background shifted luminance by at most 17.
        changed = sum(diff.histogram()[30:])
        print("changed",changed)
        assert len(frames) == 2, f"{visit}: portrait stayed still during the name reveal ({frames})"
        assert changed > 50, f"{visit}: no visible idle motion ({changed} changed pixels)"
        print("Safari", visit, "PASS", "opening alpha sums", frames, changed, "changed pixels after reveal")
