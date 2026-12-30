"""Check actual portrait pixels on a cold and warm visit in macOS Safari."""

from http.server import SimpleHTTPRequestHandler
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait

from check_layout import serve


def snapshot(driver):
    return driver.execute_script("""
        const canvas = document.querySelector('.portrait canvas');
        if (!canvas || canvas.hidden || !canvas.offsetWidth) return null;
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let sum = 0;
        for (let i = 3; i < pixels.length; i += 4) sum += pixels[i];
        return sum;
    """)


class Diagnostics(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/motion.js"):
            data = ("""
            window.eventsLog = [];
            window.onerror = (m, s, l) => eventsLog.push([m,l]);
            window.onunhandledrejection = e => eventsLog.push(String(e.reason));
            """ + Path("motion.js").read_text()
                .replace("function sync() {", "function sync() { eventsLog.push(['sync',visible,document.hidden,reduced.matches,decodedSource,image.currentSrc]);")
                .replace("cells = portraitCells(time);","cells = portraitCells(time); eventsLog.push(['cells',cells.length]);")
                .replace("function tick(now) {","function tick(now) { if (!time) eventsLog.push(['tick',now]);")
                .replace("decoding = null;", "eventsLog.push(['decode',image.complete,image.naturalWidth,image.currentSrc]); decoding = null;")
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.end_headers()
            self.wfile.write(data)
        else:
            super().do_GET()


with serve(".", Diagnostics) as url, webdriver.Safari() as browser:
    print("Safari", browser.capabilities["browserVersion"])
    wait = WebDriverWait(browser, 8, poll_frequency=.1)
    for visit in ("cold", "warm"):
        browser.get(url)
        try:
            initial = wait.until(snapshot)
            wait.until(lambda driver: snapshot(driver) not in (None, 0, initial))
        finally:
            print(browser.execute_script("""
                const img = document.querySelector(".portrait img"), c = document.querySelector("canvas");
                return [window.eventsLog, document.documentElement.className, document.hidden, img.currentSrc,
                  img.getBoundingClientRect().toJSON(), c?.hidden, c?.width, c?.offsetWidth, performance.now()];
            """))
        wait.until(lambda driver: driver.execute_script("return document.documentElement.classList.contains('assembled')"))
        after = wait.until(snapshot)
        wait.until(lambda driver: snapshot(driver) not in (None, 0, after))
        print("Safari", visit, "PASS", initial, after)
