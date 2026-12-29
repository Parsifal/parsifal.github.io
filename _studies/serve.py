"""Run from the repository root. The two review pages exist only in memory."""

import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
THEME = """<button class="theme" aria-label="Switch theme" hidden>
  <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
    <g class="day"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g>
    <path class="night" d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/>
  </svg></button>"""
MENU = """<button hidden class="menu" aria-controls="sections" aria-expanded="false" aria-label="Menu">
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 8h18M3 16h18"/></svg></button>"""
PLAYBACK = """<button class="motion" hidden aria-label="Pause motion" aria-pressed="false">
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path class="pause" d="M5 3v10m6-10v10"/><path class="play" d="M4 2l9 6-9 6z"/>
  </svg><span>Pause motion</span></button>"""
ICONS = [
    '<path d="m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16"/>',
    '<path d="M12 2 3.5 5.5v6c0 5 4 8 8.5 10.5 4.5-2.5 8.5-5.5 8.5-10.5v-6zM9 12l2 2 4-4"/>',
    '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/>',
    '<path d="m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
    '<path d="M1 12h5l3-8 5 16 3-8h6"/>',
]


def render(variant):
    source = (ROOT / "index.html").read_text(encoding="utf-8")
    mark = re.search(r"<path .+?/>", (ROOT / "assets/mark.svg").read_text())[0]
    html = source.split('        <div class="portrait"')[0]
    html = re.sub(r'    <link rel="stylesheet".*?/>\s*<link rel="stylesheet".*?/>',
                  '    <link rel="stylesheet" href="_studies/studies.css" />', html)
    html = html.replace('lang="en"', f'lang="en" class="{variant}"')
    html = html.replace('    <meta name="referrer"', '    <meta name="robots" content="noindex" />\n    <meta name="referrer"')
    html = re.sub(r'<script defer .*?</script>', '<script defer src="_studies/scene.js"></script>', html)
    html = re.sub(r'<img src="assets/mark.svg[^>]*>',
                  f'<svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true">{mark}</svg>', html)
    html = html.replace('<header>', '<header><div class="bar">').replace('<nav ', '<nav id="sections" ')
    html = html.replace('<a class="download"', THEME + '\n      <a class="download"')
    html = html.replace('</header>', MENU + '</div></header>')
    html = html.replace('<div class="hero">', '''<div class="hero"><div class="spread">
        <div class="art" aria-hidden="true">
          <img src="assets/avatar.webp" width="1000" height="1000" alt=""/>
          <canvas hidden></canvas>
        </div>''')
    html = re.sub(r'(<h1[^>]*>)(\S+) (\S+)(</h1>)', r'\1\2 <span>\3</span>\4', html)
    html += PLAYBACK + '\n      </div></div>\n'
    skills = source[source.index('      <section id="skills">'):source.index('      <section id="experience">')]
    skills = skills.replace('<h2>', '<h2><span aria-hidden="true" class="number">01</span>')
    icons = iter(ICONS)
    def decorate(match):
        return ('<div class="group"><dt><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">' +
                next(icons) + '</svg>' + match[1] + '</dt>' + match[2] + '</div>')
    skills = re.sub(r'<dt>(.*?)</dt>(\s*<dd>.*?</dd>)', decorate, skills, flags=re.S)
    return html + skills + '    </main>\n  </body>\n</html>\n'


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path not in ('/a', '/b'):
            return super().do_GET()
        data = render(path[-1]).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    os.chdir(ROOT)
    port = int(os.getenv("PORT", "8080"))
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        print(f"Review A and B at http://127.0.0.1:{port}/a and /b")
        server.serve_forever()
