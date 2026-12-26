"""Exercise a return visit with the pre-redesign asset URLs in Chrome's cache."""

import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from tempfile import TemporaryDirectory
from threading import Thread

# The first visit primes the same origin with incompatible, long-lived assets.
# The next visit must still render the actual, unmodified HTML from the repo.
LEGACY = {
    "/assets/base.css": "body { --legacy: 1 }",
    "/index.css": "header { display: grid; min-height: 100vh }",
    "/cv/index.css": "header { display: grid; min-height: 100vh }",
    "/index.js": "document.body.dataset.legacy = 'yes'",
}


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


def main(chrome):
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, TemporaryDirectory() as profile:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            result = subprocess.run(
                [chrome, "--headless", "--disable-gpu", "--hide-scrollbars",
                 "--force-prefers-reduced-motion", f"--user-data-dir={profile}",
                 "--virtual-time-budget=10000", "--dump-dom",
                 f"http://127.0.0.1:{server.server_port}/_scripts/layout.html"],
                check=True, stdout=subprocess.PIPE, text=True, timeout=45,
            )
        finally:
            server.shutdown()
    if '<output>PASS</output>' not in result.stdout:
        raise SystemExit(result.stdout)
    print("Chrome passed the cached upgrade and responsive layout checks.")


if __name__ == "__main__":
    main(sys.argv[1])
