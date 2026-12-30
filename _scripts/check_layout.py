"""Check the site with stale CSS in Chrome's cache and optionally save previews."""

import os
import subprocess
import sys
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Empty, Queue
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic


@contextmanager
def serve(root, handler=SimpleHTTPRequestHandler):
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(handler, directory=str(root))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/"
        finally:
            server.shutdown()


class Handler(SimpleHTTPRequestHandler):
    results = Queue()

    def do_POST(self):
        if self.path != "/_scripts/layout-result":
            return self.send_error(404)
        result = self.rfile.read(int(self.headers["Content-Length"])).decode()
        self.send_response(204)
        self.end_headers()
        self.results.put(result)

    def do_GET(self):
        if self.path != "/screen.css":
            return super().do_GET()
        # Prime the unversioned URL with the incompatible stylesheet from a previous visit.
        data = b"body { --legacy: 1 } header { min-height: 100vh }"
        self.send_response(200)
        self.send_header("Content-Type", "text/css")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)


def wait_for_result(browser, label):
    deadline = monotonic() + 45
    while (remaining := deadline - monotonic()) > 0:
        try:
            return Handler.results.get(timeout=min(0.25, remaining))
        except Empty:
            status = browser.poll()
            if status is not None:
                raise SystemExit(f"Chrome exited with status {status} before reporting a result ({label}).") from None
    raise SystemExit(f"Chrome did not report a layout result ({label}).")


def check_browser(command, label):
    # Real rendering is required for IntersectionObserver and animation frames.
    with subprocess.Popen(command) as browser:
        try:
            result = wait_for_result(browser, label)
        finally:
            browser.terminate()
            try:
                browser.wait(timeout=5)
            except subprocess.TimeoutExpired:
                browser.kill()
    if result != "PASS":
        raise SystemExit(f"{label}: {result}")
    print(f"Chrome passed the cached upgrade and layout checks ({label}).")


def test_theme(chrome, origin, dark):
    with TemporaryDirectory() as profile:
        flags = [chrome, "--headless", "--disable-gpu", f"--user-data-dir={profile}"]
        if dark:
            # Headless Shell ignores --force-dark-mode unless Blink also gets the preference.
            flags.extend(["--force-dark-mode", "--blink-settings=preferredColorScheme=0"])
        theme = "dark" if dark else "light"
        url = origin + "_scripts/layout.html" + ("?dark" if dark else "")
        check_browser([*flags, url + "#motion"], f"{theme}, motion")
        flags.append("--force-prefers-reduced-motion")
        check_browser([*flags, url + "#reduced"], f"{theme}, reduced")

        if not (preview := os.getenv("PREVIEW_DIR")):
            return
        # Exercise classic scrollbars in the checks above. Hide them only for screenshots.
        flags.append("--hide-scrollbars")
        folder = Path(preview).resolve()
        folder.mkdir(parents=True, exist_ok=True)
        name = "dark" if dark else "home"
        sizes = ["390x844", "1440x900"]
        if not dark:
            sizes += ["320x640", "768x1024", "1024x768", "1280x720", "375x667", "844x390", "820x1180", "568x320"]
        for size in sizes:
            target = folder / f"{name}-{size}.png"
            window = "--window-size=" + size.replace("x", ",")
            command = [*flags, "--virtual-time-budget=2000", window, f"--screenshot={target}", origin]
            subprocess.run(command, check=True, timeout=30)
            if not target.is_file() or not target.stat().st_size:
                raise SystemExit(f"Missing screenshot: {target}")


if __name__ == "__main__":
    if len(sys.argv) < 2 or not sys.argv[1]:
        raise SystemExit("Set CHROME to a Chrome or Chromium executable.")
    with serve(".", Handler) as origin:
        for dark in (False, True):
            test_theme(sys.argv[1], origin, dark)
