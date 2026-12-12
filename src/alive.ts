/**
 * Alive: small reactions to hover, press and results, wired once for the whole
 * page by event delegation, so the components stay as they are. The look lives
 * in alive.css; this only adds what CSS can't do alone.
 */

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Plays a one-off animation class again, even if it is already on. */
function replay(el: Element, cls: string) {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
}

/** The menu's pill slides to the current page instead of jumping. */
function navPill() {
  let shown = false;
  const place = () => {
    const nav = document.querySelector<HTMLElement>(".bar nav");
    const pill = nav?.querySelector<HTMLElement>(".nav-pill");
    if (!nav || !pill) { shown = false; return; }
    const cur = nav.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!cur) { pill.style.opacity = "0"; return; }
    // The first placement doesn't slide in from nowhere.
    pill.style.transition = shown && pill.style.opacity !== "0" ? "" : "none";
    pill.style.inlineSize = `${cur.offsetWidth}px`;
    pill.style.blockSize = `${cur.offsetHeight}px`;
    pill.style.translate = `${cur.offsetLeft}px ${cur.offsetTop}px`;
    pill.style.opacity = "1";
    void pill.offsetWidth;
    pill.style.transition = "";
    shown = true;
  };
  new MutationObserver(place).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current"] });
  addEventListener("resize", place);
  document.fonts?.ready.then(place);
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

export function installAlive() {
  navPill();
  logo();
  if (calm()) return;
}
