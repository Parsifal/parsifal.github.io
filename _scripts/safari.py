"""Check actual portrait pixels on a cold and warm visit in macOS Safari."""

from http.server import SimpleHTTPRequestHandler
from pathlib import Path

import sys

from check_layout import serve


def snapshot(driver):
    return driver.execute_script("""
        const canvas = document.querySelector('.portrait canvas');
        if (!canvas || canvas.hidden || !canvas.offsetWidth) return null;
        const pixels = canvas.getContext('2d').getImageData(320, 320, 300, 240).data;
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
                .replace("function sync() {", "function sync() { eventsLog.push(['sync',document.hidden,reduced.matches,decodedSource,image.currentSrc]);")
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


if "--webkit" in sys.argv:
    from playwright.sync_api import sync_playwright

    with serve(".", Diagnostics) as url, sync_playwright() as pw:
        browser = pw.webkit.launch()
        page = browser.new_page()
        page.on("pageerror", lambda e: print("Page error:", e))
        page.goto(url)
        page.wait_for_timeout(1800)
        print(page.evaluate("[window.eventsLog, document.documentElement.className]"))
        page.wait_for_function("""() => {
            const c = document.querySelector('canvas');
            if (!c || c.hidden) return false;
            const ctx = c.getContext("2d");
            const data = ctx.getImageData(350, 340, 200, 200).data;
            const sum = data.reduce((total, value) => total + value, 0);
            if (!window.first) window.first = sum;
            return sum && sum !== window.first;
        }""", timeout=5000)
        browser.close()
    sys.exit(0)

from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait

options = webdriver.SafariOptions()
options.page_load_strategy = "eager"
with serve(".", Diagnostics) as url, webdriver.Safari(options=options) as browser:
    print("Safari", browser.capabilities["browserVersion"])
    wait = WebDriverWait(browser, 8, poll_frequency=.1)
    for visit in ("cold", "warm"):
        browser.get(url)
        print(browser.execute_script("""
            return ['(prefers-reduced-motion: reduce)', '(forced-colors: active)', 'print',
                '(prefers-reduced-motion: no-preference)', '(prefers-reduced-motion: reduce), (forced-colors: active), print']
                .map(q => [q, matchMedia(q).matches]);
        """))
        try:
            opening = WebDriverWait(browser, 2, poll_frequency=.05)
            initial = opening.until(snapshot)
            opening.until(lambda driver: snapshot(driver) not in (None, 0, initial))
            assert not browser.execute_script("return document.documentElement.classList.contains('assembled')")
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
