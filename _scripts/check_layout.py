"""Exercise a return visit with stale styles in Chrome's cache."""

import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from tempfile import TemporaryDirectory
from threading import Thread

# The first visit primes the same origin with incompatible, long-lived assets.
# The next visit must still render the actual, unmodified HTML from the repo.
LEGACY = {"/screen.css": "body { --legacy: 1 } header { min-height: 100vh }"}


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path not in LEGACY:
            return super().do_GET()
        data = LEGACY[self.path].encode()
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(self.path))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)


def test_theme(chrome, dark):
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, TemporaryDirectory() as profile:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            flags = ["--force-dark-mode"] if dark else []
            suffix = "?dark" if dark else ""
            result = subprocess.run(
                [chrome, *flags, "--headless", "--disable-gpu", "--hide-scrollbars",
                 "--force-prefers-reduced-motion", f"--user-data-dir={profile}",
                 "--virtual-time-budget=10000", "--dump-dom",
                 f"http://127.0.0.1:{server.server_port}/_scripts/layout.html{suffix}"],
                check=True, stdout=subprocess.PIPE, text=True, timeout=45,
            )
        finally:
            server.shutdown()
    if '<output>PASS</output>' not in result.stdout:
        raise SystemExit(result.stdout)
    print("Chrome passed the cached upgrade and responsive layout checks.")


if __name__ == "__main__":
    test_theme(sys.argv[1], dark=False)
    test_theme(sys.argv[1], dark=True)
