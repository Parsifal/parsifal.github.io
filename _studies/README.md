# Parsifal · portrait studies

This draft is for choosing the visual direction of the first screen and Skills. Leave it unmerged. The original home page, CV, tests, CI and profile repository are unchanged.

## Preview

Run `python3 -B _studies/serve.py` from the repository root with Python 3.10 or later. Open [Signal](http://127.0.0.1:8080/a) and [Meridian](http://127.0.0.1:8080/b) locally. The server binds to loopback and serves the current portfolio at the root. Both study routes derive the copy and links from the same index.html. The portrait is rendered from the existing avatar, and the mark comes from the existing SVG.

Compare the two at 1440 × 900 and 390 × 844. Switch themes, scroll to Skills and return. Try the mobile menu with Escape and switch reduced motion on during playback. The header links for Experience and Education continue to the published sections when JavaScript is enabled. Only the introduction and Skills are included in the prototype. Without JavaScript the source avatar and navigation remain visible.

## A · Signal

The name and contact lead on the left. A travelling wave, typography and points of light form the portrait on the right. Use Pause motion to stop the scene. On narrow screens the portrait moves above the text.

![Signal in dark and light, desktop and mobile](A.webp)

## B · Meridian

An ink portrait faces the name. The sun rises over a drawn horizon and settles after 1.88 seconds. Scroll shifts the layers slightly. The phone composition keeps the left alignment of the copy.

![Meridian in dark and light, desktop and mobile](B.webp)

## Review boundaries

The screenshots show the prototype routes. The existing CI preview continues to show the unchanged home page. The separately supplied videos sample browser frames at a fixed time step. They illustrate choreography, not device frame rate. The renderer, fallback and artwork generation still need production profiling and real-device testing after selection.

The local DM Sans and Fraunces files are Latin subsets licensed under the SIL Open Font License. License texts are in the fonts directory. JetBrains Mono uses the existing site asset and license.
