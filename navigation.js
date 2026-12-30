"use strict";

function setupNavigation() {
  const header = document.querySelector("header");
  const menu = header.querySelector(".menu");
  const close = () => { menu.open = false; };

  document.addEventListener("click", (event) => {
    if (menu.open && !menu.contains(event.target)) close();
  });
  // Mobile WebKit may skip click on plain text outside the menu.
  function closeOutside(event) {
    if (menu.open && !header.contains(event.target)) close();
  }
  document.addEventListener("pointerup", closeOutside);
  document.addEventListener("focusin", closeOutside);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      close();
      menu.querySelector("summary").focus();
    }
  });

  const sections = Array.from(header.querySelectorAll("nav a"), (link) => ({
    link, section: document.querySelector(link.hash),
  })).reverse();
  let current;
  function markSection() {
    const root = document.documentElement;
    const atEnd = scrollY + innerHeight >= root.scrollHeight - 1;
    const inset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    // Prefer a link at its native scroll stop. On tall screens several stops
    // can coincide at the bottom, or the next section can already be in view.
    const target = sections.find(({ link, section }) => {
      if (link.hash !== location.hash) return false;
      const offset = section.getBoundingClientRect().top - inset;
      return Math.abs(offset) <= 1 || (atEnd && offset > 0);
    });
    const threshold = Math.max(110, inset + 1, innerHeight / 3);
    const active = target || sections.find(({ section }) =>
      scrollY > 0 && (atEnd || section.getBoundingClientRect().top <= threshold)
    );
    if (active === current) return;
    current?.link.removeAttribute("aria-current");
    active?.link.setAttribute("aria-current", "location");
    current = active;
  }
  document.addEventListener("scroll", markSection, { passive: true });
  window.addEventListener("hashchange", markSection);
  window.addEventListener("resize", () => {
    if (menu.open && !menu.getClientRects().length) close();
    markSection();
  });
  window.addEventListener("pageshow", markSection);
}

setupNavigation();

// Fade the previous section under the fixed header once the introduction scrolls past.
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    document.body.classList.toggle("reading", entry.boundingClientRect.bottom <= 0);
  }).observe(document.querySelector(".status"));
}
