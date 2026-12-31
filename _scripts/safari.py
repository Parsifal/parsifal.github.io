"""Measure both the opening and continuing portrait animation in macOS Safari."""

from http.server import SimpleHTTPRequestHandler
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait

from check_layout import serve


# Sample the glasses inside the page so a slow WebDriver round trip can't miss the opening.
PROBE = """
window.framesSeen = {opening: [], idle: [], count: 0};
const probeStart = performance.now();
requestAnimationFrame(function probe(now) {
    const canvas = document.querySelector('.portrait canvas');
    framesSeen.count++;
    const done = document.documentElement.classList.contains('assembled');
    const samples = done ? framesSeen.idle : framesSeen.opening;
    if (samples.length < 2 && canvas && !canvas.hidden && canvas.offsetWidth) {
        const pixels = canvas.getContext('2d').getImageData(320, 320, 240, 200).data;
        let sum = 0;
        for (let i = 3; i < pixels.length; i += 4) sum += pixels[i];
        if (sum && sum !== samples[0]) samples.push(sum);
    }
    if (framesSeen.idle.length < 2 && now - probeStart < 6000) requestAnimationFrame(probe);
});
"""


class MotionTest(SimpleHTTPRequestHandler):
    # SafariDriver lacks a motion preference override. On reduced-motion VMs only,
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
            data = """window.eventsSeen = [];
            window.addEventListener("error", e => eventsSeen.push([e.message,e.lineno]));
            window.addEventListener("unhandledrejection", e => eventsSeen.push(String(e.reason)));
            """ + data + "\n" + PROBE
            data = data.replace("cells = portraitCells(time);", "cells = portraitCells(time); eventsSeen.push(['grid',cells.length]);")
            data = data.replace("decoding = null;", "eventsSeen.push(['decode',image.complete,image.naturalWidth,image.currentSrc]); decoding = null;")
            data = data.replace("const running = visible", "eventsSeen.push(['sync',visible,reduced.matches,document.hidden,decodedSource]); const running = visible")
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(path))
        self.end_headers()
        self.wfile.write(data.encode())


with webdriver.Safari() as browser, serve(".", MotionTest) as url:
    browser.get(url + "robots.txt")
    MotionTest.reduced = browser.execute_script("return matchMedia('(prefers-reduced-motion: reduce)').matches")
    print("Safari", browser.capabilities["browserVersion"], "runner reduced motion", MotionTest.reduced)
    for visit in ("cold", "warm"):
        browser.get(url)
        try:
            WebDriverWait(browser, 8).until(lambda d: d.execute_script("return window.framesSeen?.idle.length === 2"))
        finally:
            print(browser.execute_script("""
                const c = document.querySelector('.portrait canvas');
                return [window.framesSeen, window.eventsSeen, document.documentElement.className,
                    c?.hidden, c?.width, c?.offsetWidth, matchMedia('print').matches,
                    matchMedia('(forced-colors: active)').matches, matchMedia('(prefers-reduced-motion: reduce)').matches];
            """))
        frames = browser.execute_script("return window.framesSeen")
        assert len(frames["opening"]) == 2, frames
        print("Safari", visit, "PASS", frames)
