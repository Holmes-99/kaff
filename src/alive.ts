/**
 * Alive: small reactions to hover, press and results, wired once for the whole
 * page by event delegation and one observer, so the components stay as they
 * are. The look lives in alive.css; this only adds what CSS can't do alone.
 */

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

/** Plays a one-off animation class again, even if it is already on. */
function replay(el: Element, cls: string) {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
}

/** A short buzz on phones that can. Kept for real wins so it stays special. */
const buzz = (pattern: number | number[]) => { if (!calm()) navigator.vibrate?.(pattern); };

/** Little threads fly out of an element, in the site's colours. */
function burst(from: Element, count = 14, reach = 70) {
  if (calm()) return;
  const r = from.getBoundingClientRect();
  const box = document.createElement("span");
  box.className = "burst";
  box.setAttribute("aria-hidden", "true");
  box.style.left = `${r.left + r.width / 2}px`;
  box.style.top = `${r.top + r.height / 2}px`;
  const colours = ["var(--turquoise)", "var(--fuchsia-light)", "var(--cotton)"];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const d = reach * (0.6 + Math.random() * 0.6);
    const t = document.createElement("i");
    t.style.setProperty("--dx", `${Math.cos(a) * d}px`);
    t.style.setProperty("--dy", `${Math.sin(a) * d}px`);
    t.style.setProperty("--rot", `${(a * 180) / Math.PI + 90}deg`);
    t.style.background = colours[i % colours.length];
    box.append(t);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 900);
}

/** The menu's pill slides to the current page instead of jumping. */
let shownPill = false;
function placePill() {
  const nav = document.querySelector<HTMLElement>(".bar nav");
  const pill = nav?.querySelector<HTMLElement>(".nav-pill");
  if (!nav || !pill) { shownPill = false; return; }
  const cur = nav.querySelector<HTMLElement>('a[aria-current="page"]');
  if (!cur) { pill.style.opacity = "0"; return; }
  // The first placement doesn't slide in from nowhere.
  pill.style.transition = shownPill && pill.style.opacity !== "0" ? "" : "none";
  pill.style.inlineSize = `${cur.offsetWidth}px`;
  pill.style.blockSize = `${cur.offsetHeight}px`;
  pill.style.translate = `${cur.offsetLeft}px ${cur.offsetTop}px`;
  pill.style.opacity = "1";
  void pill.offsetWidth;
  pill.style.transition = "";
  shownPill = true;
}

/** Reacts to what the app changes: the current page, a result, a button coming alive. */
function watch() {
  new MutationObserver((changes) => {
    let pill = false;
    for (const c of changes) {
      const el = c.target as HTMLElement;
      if (c.type === "childList") {
        pill = true;
        for (const n of c.addedNodes) {
          if (!(n instanceof HTMLElement)) continue;
          const done = n.matches(".lesson-done") ? n : n.querySelector(".lesson-done");
          if (done) {
            buzz([30, 60, 40]);
            const h = done.querySelector("h1");
            if (h) setTimeout(() => burst(h, 28, 160), 150);
          }
        }
      } else if (c.attributeName === "aria-current") {
        pill = true;
      } else if (c.attributeName === "data-state" && el.matches(".answer") && el.dataset.state === "right") {
        buzz(25);
        const right = document.querySelector(".choices button[data-state='right'], .tile[data-state='right']");
        if (right) burst(right);
      } else if (c.attributeName === "disabled" && el.matches("button.primary") && c.oldValue !== null && !el.hasAttribute("disabled")) {
        replay(el, "pulse");
      }
    }
    if (pill) placePill();
  }).observe(document.body, {
    subtree: true, childList: true, attributes: true, attributeOldValue: true,
    attributeFilter: ["aria-current", "data-state", "disabled"],
  });
  addEventListener("resize", placePill);
  document.fonts?.ready.then(placePill);
}

/** The logo waves when pressed (hover waves it in CSS), and going home wipes out from it. */
function logo() {
  document.addEventListener("click", (e) => {
    const brand = (e.target as Element).closest<HTMLElement>(".brand");
    if (!brand) return;
    replay(brand, "waving");
    const r = brand.getBoundingClientRect();
    const root = document.documentElement;
    root.style.setProperty("--wipe-x", `${r.left + r.width / 2}px`);
    root.style.setProperty("--wipe-y", `${r.top + r.height / 2}px`);
    root.classList.add("vt-wipe");
    setTimeout(() => root.classList.remove("vt-wipe"), 900);
  });
}

/** The main button leans a little toward the cursor. */
function magnetic() {
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || calm()) return;
    const el = (e.target as Element).closest<HTMLElement>(".primary:not(:disabled)");
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pull = (v: number, size: number) => Math.max(-8, Math.min(8, (v / size) * 16));
    el.style.setProperty("--mag-x", `${pull(e.clientX - (r.left + r.width / 2), r.width)}px`);
    el.style.setProperty("--mag-y", `${pull(e.clientY - (r.top + r.height / 2), r.height)}px`);
  });
  document.addEventListener("pointerout", (e) => {
    const el = (e.target as Element).closest<HTMLElement>(".primary");
    if (el && !el.contains(e.relatedTarget as Node)) {
      el.style.removeProperty("--mag-x");
      el.style.removeProperty("--mag-y");
    }
  });
}

export function installAlive() {
  watch();
  logo();
  if (finePointer()) magnetic();
}
