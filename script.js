// ===== Scroll-driven 3D gallery =====
// Five rooms on one long wall. Scrolling (or dragging, or the arrow keys) walks
// sideways from room to room. When a room's content can't fit the screen
// (short screens, zoom, landscape phones, large text), the page switches to a
// plain vertical layout ("flat" mode) so nothing is ever cut off.
const root = document.documentElement;
const gallery = document.getElementById("gallery");
const stage = document.getElementById("stage");
const world = document.getElementById("world");
const camera = document.getElementById("camera");
const main = document.querySelector("main");
const scenes = [...document.querySelectorAll(".scene")];
const N = scenes.length;
const hudName = document.getElementById("hudName");
const hudBar = document.getElementById("hudBar");
const hudHint = document.getElementById("hudHint");
const menuBtn = document.getElementById("menuBtn");
const menu = document.getElementById("menu");
const menuLinks = [...document.querySelectorAll(".menu-links a")];
const motionBtn = document.getElementById("motionBtn");

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const motionMQ = matchMedia("(prefers-reduced-motion: reduce)");
const shortMQ = matchMedia("(max-height: 560px)");
const motionOff = () => motionMQ.matches || root.classList.contains("no-motion");
const isFlat = () => root.classList.contains("flat");
const menuOpen = () => document.body.classList.contains("menu-open");

// ----- motion preference (pause button in the menu, remembered on this device) -----
try { if (localStorage.getItem("bm-motion") === "off") root.classList.add("no-motion"); } catch (e) {}
function syncMotionBtn() {
  const off = root.classList.contains("no-motion");
  motionBtn.setAttribute("aria-pressed", String(off));
  motionBtn.textContent = off ? "Play motion" : "Pause motion";
}
syncMotionBtn();
motionBtn.addEventListener("click", () => {
  root.classList.toggle("no-motion");
  try { localStorage.setItem("bm-motion", root.classList.contains("no-motion") ? "off" : "on"); } catch (e) {}
  syncMotionBtn();
  kick();
});
motionMQ.addEventListener("change", kick);

// ----- geometry -----
let vw = innerWidth;
let maxScroll = 1;
function measure() {
  vw = innerWidth;
  maxScroll = Math.max(1, gallery.offsetHeight - innerHeight);
}
const progress = () => clamp((scrollY - gallery.offsetTop) / maxScroll, 0, 1);
const ratio = () => maxScroll / ((N - 1) * vw); // page px per px of sideways walk

measure();
let current = progress() * (N - 1) * vw;
let active = -1;
let aim = null; // room a jump is heading to, so quick repeated arrow presses add up

// ----- which room is showing -----
function setActive(i) {
  if (i === active) return;
  active = i;
  scenes.forEach((s, k) => s.classList.toggle("is-active", k === i));
  menuLinks.forEach((a, k) => (k === i ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current")));
  menuLinks.forEach((a, k) => a.classList.toggle("current", k === i));
  hudName.textContent = scenes[i].dataset.name;
  // keep the address in step with the room, so reload/share opens the same room
  const hash = i === 0 ? "" : "#" + scenes[i].id;
  if (location.hash !== hash) history.replaceState(null, "", hash || location.pathname + location.search);
}

// ----- the walk: runs only while something is moving -----
let running = false;
function kick() {
  if (!running && !isFlat()) {
    running = true;
    requestAnimationFrame(frame);
  }
}
function frame(now) {
  if (isFlat()) { running = false; return; }
  const target = progress() * (N - 1) * vw;
  const diff = target - current;
  current = motionOff() ? target : current + diff * 0.08;
  if (Math.abs(target - current) < 0.1) current = target;

  // walking: step back from the wall, turn slightly and bob while moving
  const still = motionOff();
  const walk = clamp(Math.abs(diff) / (vw * 0.6), 0, 1);
  const bob = still ? 0 : Math.sin(now / 130) * 5 * walk;
  const turn = still ? 0 : clamp(diff / vw, -1, 1) * -6;
  const back = still ? 0 : walk * -180;
  world.style.transform = `translate3d(${-current}px, ${bob}px, 0)`;
  camera.style.transform = `translateZ(${back}px) rotateY(${turn}deg)`;

  const t = current / vw;
  setActive(clamp(Math.round(t), 0, N - 1));
  hudBar.style.width = `${(t / (N - 1)) * 100}%`;
  hudHint.classList.toggle("hidden", t > 0.15);

  if (current === target && !drag) { running = false; return; }
  requestAnimationFrame(frame);
}

// ----- flat mode: a plain vertical page whenever the gallery can't fit -----
function contentOverflows() {
  return scenes.some((s) => {
    const r = s.getBoundingClientRect();
    return [...s.querySelectorAll("h1, h2, p, a, dd, .plaque, .caption")].some((el) => {
      const b = el.getBoundingClientRect();
      return b.height > 0 && (b.bottom > r.bottom + 2 || b.top < r.top - 2 || b.right > r.right + 2);
    });
  });
}
let flatRaf = 0;
function updateFlat() {
  cancelAnimationFrame(flatRaf);
  flatRaf = requestAnimationFrame(() => {
    const room = active < 0 ? 0 : active;
    const wasFlat = isFlat();
    root.classList.remove("flat");
    measure();
    if (wasFlat) { world.style.transform = `translate3d(${-room * vw}px, 0, 0)`; camera.style.transform = ""; }
    const flat = shortMQ.matches || contentOverflows();
    root.classList.toggle("flat", flat);
    measure();
    if (flat !== wasFlat) {
      // keep the visitor in the same room across the switch
      if (flat) scenes[room].scrollIntoView();
      else window.scrollTo(0, gallery.offsetTop + (room / (N - 1)) * maxScroll);
    }
    current = progress() * (N - 1) * vw;
    kick();
  });
}

// ----- go to a room -----
function goTo(i, smooth = true) {
  i = clamp(i, 0, N - 1);
  if (isFlat()) {
    scenes[i].scrollIntoView({ behavior: smooth && !motionOff() ? "smooth" : "auto" });
    return;
  }
  aim = i;
  window.scrollTo({ top: gallery.offsetTop + (i / (N - 1)) * maxScroll, behavior: smooth && !motionOff() ? "smooth" : "auto" });
  kick();
}
const aimed = () => (aim ?? Math.round(progress() * (N - 1)));

// move keyboard/screen-reader focus to a room's heading after jumping there
function focusRoom(i) {
  const h = scenes[clamp(i, 0, N - 1)].querySelector("h1, h2");
  if (!h) return;
  h.tabIndex = -1;
  h.focus({ preventScroll: true });
}

// ----- open the room named in the address, e.g. /#projects -----
function openFromHash() {
  const i = scenes.findIndex((s) => s.id && "#" + s.id === location.hash);
  if (i < 0) return;
  if (isFlat()) { scenes[i].scrollIntoView(); return; }
  measure();
  stage.scrollLeft = 0;
  window.scrollTo(0, gallery.offsetTop + (i / (N - 1)) * maxScroll);
  current = progress() * (N - 1) * vw;
  kick();
}
if ("scrollRestoration" in history && location.hash) history.scrollRestoration = "manual";

// ----- settle on a room after any scroll (wheel, trackpad, swipe, keys) -----
let restRoom = Math.round(progress() * (N - 1));
let settleTimer;
function settle() {
  if (isFlat() || drag || menuOpen()) return;
  const p = progress() * (N - 1);
  const near = Math.round(p);
  if (Math.abs(p - near) < 0.01) { restRoom = near; aim = null; return; } // landed on a room
  const moved = p - restRoom;
  // lean in the direction of travel: a small scroll still moves one room
  const i = Math.abs(moved) > 0.08 && Math.abs(moved) < 1 ? restRoom + Math.sign(moved) : near;
  goTo(i);
}
const settleLater = () => { clearTimeout(settleTimer); settleTimer = setTimeout(settle, 180); };

// flat mode: track the room in view for the menu and the address
function flatActive() {
  const mid = innerHeight * 0.4;
  let i = 0;
  scenes.forEach((s, k) => { if (s.getBoundingClientRect().top <= mid) i = k; });
  setActive(i);
}

addEventListener("scroll", () => {
  if (isFlat()) { flatActive(); return; }
  kick();
  if (!("onscrollend" in window)) settleLater();
}, { passive: true });
if ("onscrollend" in window) addEventListener("scrollend", settleLater);

addEventListener("resize", () => {
  measure();
  current = progress() * (N - 1) * vw;
  updateFlat();
});

// ----- links that jump to a room (menu, brand, "Get in touch") -----
document.querySelectorAll("[data-scene]").forEach((el) =>
  el.addEventListener("click", (e) => {
    e.preventDefault();
    const i = Number(el.dataset.scene);
    setMenu(false, false);
    goTo(i);
    focusRoom(i);
  })
);

// ----- arrow keys walk between rooms -----
addEventListener("keydown", (e) => {
  if (menuOpen()) {
    if (e.key === "Escape") setMenu(false);
    return;
  }
  if (isFlat() || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  e.preventDefault();
  const i = clamp(aimed() + (e.key === "ArrowRight" ? 1 : -1), 0, N - 1);
  goTo(i);
  if (stage.contains(document.activeElement)) focusRoom(i);
});

// ----- keyboard focus: walk to the room that holds the focused link -----
// Without this, Tab makes the browser scroll the clipped stage sideways on its
// own, leaving the view stuck between rooms with the link half hidden.
function walkToFocus(el) {
  if (isFlat()) return;
  const scene = el && el.closest && el.closest(".scene");
  if (!scene) return;
  const i = scenes.indexOf(scene);
  if (i !== aimed()) goTo(i);
}
stage.addEventListener("scroll", () => {
  if (isFlat()) return;
  stage.scrollLeft = 0;
  stage.scrollTop = 0;
  walkToFocus(document.activeElement);
});
stage.addEventListener("focusin", (e) => {
  if (isFlat()) return;
  stage.scrollLeft = 0;
  walkToFocus(e.target);
});

// ----- hold and drag sideways -----
let drag = null;
let justDragged = false;

stage.addEventListener("pointerdown", (e) => {
  if (isFlat() || e.button !== 0 || e.target.closest("button, a:not(.project)")) return;
  aim = null;
  // the pointer is only captured once it really drags, so a plain click still reaches links
  drag = { x: e.clientX, y0: scrollY, id: e.pointerId, moved: false, samples: [{ x: e.clientX, t: performance.now() }] };
});

stage.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) > 6) {
    drag.moved = true;
    stage.classList.add("dragging");
    try { stage.setPointerCapture(drag.id); } catch (err) {}
  }
  if (!drag.moved) return;
  window.scrollTo(0, drag.y0 - dx * ratio()); // drag left to walk right, 1:1 with the wall
  const now = performance.now();
  drag.samples.push({ x: e.clientX, t: now });
  while (drag.samples.length > 2 && now - drag.samples[0].t > 100) drag.samples.shift();
  kick();
});

function endDrag(snap) {
  if (!drag) return;
  const { moved, samples } = drag;
  drag = null;
  stage.classList.remove("dragging");
  if (!moved) return;
  justDragged = true;
  setTimeout(() => (justDragged = false), 0);
  if (snap) {
    // settle on the nearest room, nudged by a quick flick (speed over the last ~100ms)
    const a = samples[0], b = samples[samples.length - 1];
    const v = (b.x - a.x) / Math.max(16, b.t - a.t);
    goTo(Math.round(progress() * (N - 1) + clamp(-v * 0.8, -0.45, 0.45)));
  }
}
stage.addEventListener("pointerup", () => endDrag(true));
stage.addEventListener("pointercancel", () => endDrag(false));
// a drag that started on a project frame must not open it
stage.addEventListener("click", (e) => { if (justDragged) { e.preventDefault(); e.stopPropagation(); } }, true);

// sideways trackpad / shift+wheel walks along the wall too
addEventListener("wheel", (e) => {
  if (isFlat() || menuOpen()) return;
  const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
  if (Math.abs(dx) > Math.abs(e.deltaY) || (e.shiftKey && dx)) {
    e.preventDefault();
    aim = null;
    window.scrollBy(0, dx * ratio());
  }
}, { passive: false });

// ----- About: light follows the cursor, frame tilts toward it -----
const about = document.getElementById("about");
const portrait = document.getElementById("portraitFrame");
if (matchMedia("(hover: hover)").matches) {
  stage.addEventListener("pointermove", (e) => {
    if (active !== 1 || drag || isFlat() || motionOff()) return;
    const x = e.clientX / innerWidth;
    const y = e.clientY / innerHeight;
    about.style.setProperty("--mx", `${x * 100}%`);
    about.style.setProperty("--my", `${y * 100}%`);
    portrait.style.transform = `rotateY(${(x - 0.5) * 10}deg) rotateX(${(0.5 - y) * 7}deg)`;
  });
  stage.addEventListener("pointerleave", () => (portrait.style.transform = ""));
}

// ----- menu: a modal overlay -----
function setMenu(open, returnFocus = true) {
  if (open === menuOpen()) return;
  document.body.classList.toggle("menu-open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.querySelector(".menu-word").textContent = open ? "Close" : "Menu";
  menu.setAttribute("aria-hidden", String(!open));
  main.inert = open; // the page behind can't be tabbed to or read while the menu is open
  document.body.style.overflow = open ? "hidden" : "";
  if (open) menuLinks[0].focus({ preventScroll: true });
  else if (returnFocus && (menu.contains(document.activeElement) || document.activeElement === document.body)) menuBtn.focus({ preventScroll: true });
}
menuBtn.addEventListener("click", () => setMenu(!menuOpen()));

// ----- start -----
document.getElementById("year").textContent = new Date().getFullYear();
updateFlat();
openFromHash();
addEventListener("load", () => { updateFlat(); openFromHash(); });
addEventListener("hashchange", openFromHash);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateFlat);
kick();
