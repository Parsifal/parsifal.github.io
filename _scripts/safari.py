"""Check early and ongoing portrait animation in macOS Safari."""

from http.server import SimpleHTTPRequestHandler
from io import BytesIO
from pathlib import Path
from time import sleep

from PIL import Image, ImageChops
from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait

from check_layout import serve


# Record actual paints during the text reveal, even if WebDriver returns after it.
PROBE = """
(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    window.idleDraws = 0;
    window.addEventListener('error', e => {window.drawError = e.message + ' at ' + e.lineno;});
    const opening = new Set();
    window.openingFrames = 0;
    CanvasRenderingContext2D.prototype.drawImage = function(...args) {
        const result = draw.apply(this, args);
        if (this.canvas.isConnected && !this.canvas.hidden && document.querySelector("h1 .cipher")) {
            opening.add(document.timeline.currentTime);
            window.openingFrames = opening.size;
            if (opening.size === 2) CanvasRenderingContext2D.prototype.drawImage = function(...args) {
                ++window.idleDraws;
                return draw.apply(this, args);
            };
        }
        return result;
    };
})();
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
            data = PROBE + data
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(path))
        self.end_headers()
        self.wfile.write(data.encode())


def portrait(browser, name):
    # Compare what Safari actually presents, without calling canvas.getImageData().
    box = browser.execute_script("""
        const canvas = document.querySelector('.portrait canvas');
        const r = canvas.getBoundingClientRect();
        return [(r.x + .25*r.width)/innerWidth, (r.y + .25*r.height)/innerHeight,
                (r.x + .65*r.width)/innerWidth, (r.y + .65*r.height)/innerHeight];
    """)
    screen = Image.open(BytesIO(browser.get_screenshot_as_png())).convert("RGB")
    print(name, box, screen.size, screen.getextrema(), browser.execute_script("return [window.idleDraws, window.drawError, document.hidden, performance.now()]"))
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
        WebDriverWait(browser, 8).until(lambda d: d.execute_script("return document.documentElement.classList.contains('assembled')"))
        frames = browser.execute_script("return window.openingFrames")
        assert frames == 2, f"{visit}: only {frames} portrait frames during text reveal"
        browser.execute_script("""
            const layer = document.querySelector('.portrait canvas');
            const ctx = layer.getContext("2d");
            ctx.globalAlpha=1;
            ctx.fillStyle = "#ff0000";
            ctx.fillRect(0,0,120,120);
            for(let i=0;i<6;i++){
                const c = document.createElement("canvas");
                c.width = c.height = i<3?96:1152;
                c.style.cssText='position:fixed;bottom:0;left:'+(i*90)+'px;width:80px;height:80px;background:#888;z-index:9999;';
                document.body.append(c);
                const x = c.getContext("2d", [{},{willReadFrequently:true},{alpha:false}][i%3]);
                x.fillStyle="#00ff00";
                x.fillRect(0,0,c.width,c.height);
                x.drawImage(document.querySelector(".portrait img"),0,0,c.width,c.height);
                const temp=document.createElement('canvas');
                const t=temp.getContext('2d');
                t.fillStyle='blue';
                t.fillRect(0,0,300,150);
                x.drawImage(temp,0,0,c.width/2,c.height/2);
                try {x.getImageData(0,0,1,1);} catch(e){c.style.border="4px solid red"}
            }
        """)
        sleep(1)
        before = portrait(browser, visit+"-before")
        sleep(.6)
        diff = ImageChops.difference(before, portrait(browser, visit+"-after")).convert("L")
        print(diff.getextrema(), diff.getbbox())
        changed = sum(diff.histogram()[30:])
        assert changed > 50, f"{visit}: no visible idle motion ({changed} changed pixels)"
        print("Safari", visit, "PASS", frames, "opening frames,", changed, "changed pixels after reveal")
