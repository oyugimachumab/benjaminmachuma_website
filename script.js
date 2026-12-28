// ===== Scroll-driven 3D gallery =====
const gallery = document.getElementById("gallery");
const stage = document.getElementById("stage");
const world = document.getElementById("world");
const camera = document.getElementById("camera");
const scenes = [...document.querySelectorAll(".scene")];
const N = scenes.length;
const hudName = document.getElementById("hudName");
const hudBar = document.getElementById("hudBar");
const hudHint = document.getElementById("hudHint");
const menuLinks = [...document.querySelectorAll(".menu-links a")];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.documentElement;

document.getElementById("year").textContent = new Date().getFullYear();

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let vw = innerWidth;
let maxScroll = 1;

function measure() {
  vw = innerWidth;
  maxScroll = Math.max(1, gallery.offsetHeight - innerHeight);
}
const progress = () => clamp((scrollY - gallery.offsetTop) / maxScroll, 0, 1);
// page pixels scrolled per pixel the world moves sideways
const ratio = () => maxScroll / ((N - 1) * vw);

measure();
let current = progress() * (N - 1) * vw;
let active = -1;

// ===== Open the room named in the address, e.g. /#projects =====
// (used by "Back to projects" in the games). Jumps straight there, no walk.
function openFromHash() {
  const i = scenes.findIndex((s) => s.id && "#" + s.id === location.hash);
  if (i < 0) return;
  measure();
  stage.scrollLeft = 0;
  window.scrollTo(0, gallery.offsetTop + (i / (N - 1)) * maxScroll);
  current = progress() * (N - 1) * vw;
}
if ("scrollRestoration" in history && location.hash) history.scrollRestoration = "manual";
openFromHash();
addEventListener("load", openFromHash);
addEventListener("hashchange", openFromHash);

function setActive(i) {
  if (i === active) return;
  active = i;
  scenes.forEach((s, k) => s.classList.toggle("is-active", k === i));
  menuLinks.forEach((a, k) => a.classList.toggle("current", k === i));
  hudName.textContent = scenes[i].dataset.name;
}

function frame(now) {
  const target = progress() * (N - 1) * vw;
  const diff = target - current;
  current = reduceMotion ? target : current + diff * 0.08;
  if (Math.abs(target - current) < 0.1) current = target;

  // walking: step back from the wall, turn slightly and bob while moving
  const walk = clamp(Math.abs(diff) / (vw * 0.6), 0, 1);
  const bob = reduceMotion ? 0 : Math.sin(now / 130) * 5 * walk;
  const turn = reduceMotion ? 0 : clamp(diff / vw, -1, 1) * -6;
  const back = reduceMotion ? 0 : walk * -180;

  world.style.transform = `translate3d(${-current}px, ${bob}px, 0)`;
  camera.style.transform = `translateZ(${back}px) rotateY(${turn}deg)`;

  const t = current / vw;
  setActive(clamp(Math.round(t), 0, N - 1));
  hudBar.style.width = `${(t / (N - 1)) * 100}%`;
  hudHint.classList.toggle("hidden", t > 0.15);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

addEventListener("resize", () => {
  measure();
  current = progress() * (N - 1) * vw;
});

// ===== Go to a room (menu, logo, keys) =====
function goTo(i, smooth = true) {
  const top = gallery.offsetTop + (clamp(i, 0, N - 1) / (N - 1)) * maxScroll;
  window.scrollTo({ top, behavior: smooth && !reduceMotion ? "smooth" : "auto" });
}
const aimed = () => Math.round(progress() * (N - 1));

document.querySelectorAll("[data-scene]").forEach((el) =>
  el.addEventListener("click", (e) => {
    e.preventDefault();
    setMenu(false);
    goTo(Number(el.dataset.scene));
  })
);

addEventListener("keydown", (e) => {
  if (document.body.classList.contains("menu-open")) {
    if (e.key === "Escape") setMenu(false);
    return;
  }
  if (e.key === "ArrowRight") { e.preventDefault(); goTo(aimed() + 1); }
  if (e.key === "ArrowLeft") { e.preventDefault(); goTo(aimed() - 1); }
});

// ===== Keyboard focus: walk to the room that holds the focused link =====
// Without this, Tab makes the browser scroll the clipped stage sideways on its
// own, leaving the view stuck between rooms with the link half hidden.
function walkToFocus(el) {
  const scene = el && el.closest && el.closest(".scene");
  if (!scene) return;
  const i = scenes.indexOf(scene);
  if (i !== aimed()) goTo(i);
}
stage.addEventListener("scroll", () => {
  stage.scrollLeft = 0;
  stage.scrollTop = 0;
  walkToFocus(document.activeElement);
});
stage.addEventListener("focusin", (e) => {
  stage.scrollLeft = 0;
  walkToFocus(e.target);
});

// ===== Hold and drag sideways =====
let drag = null;

stage.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest("a, button")) return;
  drag = { x: e.clientX, y0: scrollY, lastX: e.clientX, t: performance.now(), v: 0, moved: false };
  stage.setPointerCapture(e.pointerId);
  root.style.scrollSnapType = "none"; // snapping fights the drag
});

stage.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (Math.abs(dx) > 4) { drag.moved = true; stage.classList.add("dragging"); }
  // drag left to walk right, 1:1 with the wall
  window.scrollTo(0, drag.y0 - dx * ratio());
  const now = performance.now();
  drag.v = (e.clientX - drag.lastX) / Math.max(1, now - drag.t);
  drag.lastX = e.clientX;
  drag.t = now;
});

function endDrag(snap) {
  if (!drag) return;
  const { moved, v } = drag;
  drag = null;
  stage.classList.remove("dragging");
  if (snap && moved) {
    // settle on the nearest room, nudged by a quick flick
    const p = progress() * (N - 1);
    goTo(Math.round(p + clamp(-v * 0.8, -0.45, 0.45)));
  }
  setTimeout(() => (root.style.scrollSnapType = ""), 900);
}
stage.addEventListener("pointerup", () => endDrag(true));
stage.addEventListener("pointercancel", () => endDrag(false));

// sideways trackpad / shift+wheel moves along the wall too
addEventListener(
  "wheel",
  (e) => {
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (Math.abs(dx) > Math.abs(e.deltaY) || (e.shiftKey && dx)) {
      e.preventDefault();
      window.scrollBy(0, dx * ratio());
    }
  },
  { passive: false }
);

// ===== About: light follows the cursor, frame tilts toward it =====
const about = document.getElementById("about");
const portrait = document.getElementById("portraitFrame");
if (!reduceMotion && matchMedia("(hover: hover)").matches) {
  stage.addEventListener("pointermove", (e) => {
    if (active !== 1 || drag) return;
    const x = e.clientX / innerWidth;
    const y = e.clientY / innerHeight;
    about.style.setProperty("--mx", `${x * 100}%`);
    about.style.setProperty("--my", `${y * 100}%`);
    portrait.style.transform = `rotateY(${(x - 0.5) * 10}deg) rotateX(${(0.5 - y) * 7}deg)`;
  });
  stage.addEventListener("pointerleave", () => (portrait.style.transform = ""));
}

// ===== Menu =====
const menuBtn = document.getElementById("menuBtn");
const menu = document.getElementById("menu");

function setMenu(open) {
  document.body.classList.toggle("menu-open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  menuBtn.querySelector(".menu-word").textContent = open ? "Close" : "Menu";
  menu.setAttribute("aria-hidden", String(!open));
  document.body.style.overflow = open ? "hidden" : "";
}
menuBtn.addEventListener("click", () => setMenu(!document.body.classList.contains("menu-open")));
