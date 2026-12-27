"""Check the site with stale CSS in Chrome's cache and optionally save previews."""

import os
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Empty, Queue
from tempfile import TemporaryDirectory
from threading import Thread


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


def test_theme(chrome, origin, dark):
    with TemporaryDirectory() as profile:
        flags = [chrome, "--headless", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={profile}"]
        if dark:
            flags.append("--force-dark-mode")
        url = origin + "/_scripts/layout.html" + ("?dark" if dark else "")
        reduced = "--force-prefers-reduced-motion"
        for mode, extra in (("motion", []), ("reduced", [reduced])):
            label = f"{'dark' if dark else 'light'}, {mode}"
            # Real rendering is required for IntersectionObserver and animation frames.
            browser = subprocess.Popen([*flags, *extra, f"{url}#{mode}"])
            try:
                result = Handler.results.get(timeout=45)
            except Empty:
                raise SystemExit(f"Chrome did not report a layout result ({label}).") from None
            finally:
                browser.terminate()
                try:
                    browser.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    browser.kill()
                    browser.wait()
            if result != "PASS":
                raise SystemExit(f"{label}: {result}")
            print(f"Chrome passed the cached upgrade and layout checks ({label}).")

        if preview := os.getenv("PREVIEW_DIR"):
            folder = Path(preview).resolve()
            folder.mkdir(parents=True, exist_ok=True)
            name = "dark" if dark else "home"
            sizes = ["390x844", "1440x900"]
            if not dark:
                sizes += ["320x640", "768x1024", "1024x768", "1280x720", "390x3400", "1440x2200"]
            for size in sizes:
                target = folder / f"{name}-{size}.png"
                subprocess.run(
                    [
                        *flags,
                        reduced,
                        "--virtual-time-budget=2000",
                        f"--window-size={size.replace('x', ',')}",
                        f"--screenshot={target}",
                        origin + "/",
                    ],
                    check=True,
                    timeout=30,
                )
                if not target.is_file() or not target.stat().st_size:
                    raise SystemExit(f"Missing screenshot: {target}")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            for dark in (False, True):
                test_theme(sys.argv[1], f"http://127.0.0.1:{server.server_port}", dark)
        finally:
            server.shutdown()
