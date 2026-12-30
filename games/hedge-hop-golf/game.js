// ================================================================
//  HEDGE HOP GOLF
//  Intro page → Menu page (pick a level) → Level page (play!)
// ================================================================

// ===== Game settings (try changing these!) =====
const PHYS = {
  friction: 0.958,      // how fast the ball slows on grass (closer to 1 = rolls longer)
  sandFriction: 0.86,   // sand slows it way down
  airFriction: 0.985,   // the ball barely slows in the air
  bounciness: 0.75,     // how much speed is kept after hitting a wall or bush
  maxPull: 140,         // the furthest you can pull back
  power: 0.115,         // how hard the ball is hit
  chipPoint: 0.75,      // pull past 75% power to chip the ball into the air
  chipHeight: 6,        // how high a chip jumps
  jumpPadHeight: 7.5,   // how high a jump pad throws you
  boostSpeed: 14,       // speed after rolling over an arrow pad
  gravity: 0.35,        // how fast it falls back down
  maxHoleSpeed: 5.5,    // faster than this and the ball skips over the hole
  ballRadius: 7,
  holeRadius: 11
};

// Border hedges around every course (they are part of the background image)
const BORDER = [
  { x: 0, y: 0, w: 800, h: 75 },
  { x: 0, y: 715, w: 800, h: 85 },
  { x: 0, y: 0, w: 75, h: 800 },
  { x: 729, y: 0, w: 71, h: 800 }
];

// Where each tile sits inside the sprite sheets: [x, y, width, height]
const STUMP_TILES = [[28, 14, 660, 691], [748, 13, 659, 692], [1467, 14, 660, 691]];
const BUSH_TILES = [[12, 17, 692, 693], [733, 17, 692, 693], [1453, 17, 692, 693]];
STUMP_TILES.sheetWidth = 2159; // width of the original sheets those numbers were measured on
BUSH_TILES.sheetWidth = 2161;

const SAVE_KEY = "hedgeHopGolf.v1";
const $ = (id) => document.getElementById(id);

// ================================================================
//  Images
// ================================================================
const images = {};
function loadImage(name, file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { images[name] = img; resolve(); };
    img.onerror = () => reject(new Error("Could not load " + file));
    img.src = encodeURI(file);
  });
}

// The background has a flag and a tee baked into it. Each level puts its
// own hole and tee somewhere else, so paint plain grass over the old ones.
let cleanBg = null;
function makeCleanBackground() {
  const bg = images.bg;
  const s = 800 / bg.width; // image → course scale
  const c = document.createElement("canvas");
  c.width = c.height = 800;
  const g = c.getContext("2d");
  g.drawImage(bg, 0, 0, 800, 800);

  // Soft round grass patch
  function softPatch(srcX, srcY, dstX, dstY, radius) {
    const size = radius * 2;
    const p = document.createElement("canvas");
    p.width = p.height = size;
    const pg = p.getContext("2d");
    pg.drawImage(bg, srcX - radius, srcY - radius, size, size, 0, 0, size, size);
    pg.globalCompositeOperation = "destination-in";
    const grad = pg.createRadialGradient(radius, radius, radius * 0.7, radius, radius, radius);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    pg.fillStyle = grad;
    pg.fillRect(0, 0, size, size);
    g.drawImage(p, (dstX - radius) * s, (dstY - radius) * s, size * s, size * s);
  }
  // Cover the old putting green + flag (image pixels)
  softPatch(700, 560, 275, 238, 175);
  softPatch(560, 760, 250, 230, 120);
  // Cover the old stone tee (bottom-right): copy the grass just above it
  g.save();
  g.beginPath();
  g.rect(118 * s, 118 * s, (1146 - 118) * s, (1121 - 118) * s); // only inside the border
  g.clip();
  g.drawImage(bg, 985, 810, 170, 160, 985 * s, 965 * s, 170 * s, 160 * s);
  softPatch(900, 700, 1010, 975, 80);
  g.restore();
  cleanBg = c;
}

function drawTile(ctx, sheet, tiles, index, x, y, w, h) {
  const t = tiles[index % tiles.length];
  const k = sheet.width / tiles.sheetWidth; // the sheet may be saved smaller than the original
  ctx.drawImage(sheet, t[0] * k, t[1] * k, t[2] * k, t[3] * k, x, y, w, h);
}

// ================================================================
//  Sound effects (made with code, no files needed)
// ================================================================
const Sound = {
  ctx: null,
  on: localStorage.getItem(SAVE_KEY + ".sound") !== "off",
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  },
  tone(freq, dur, type = "sine", vol = 0.2, slideTo = null, delay = 0) {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(gain).connect(this.ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  },
  noise(dur, vol = 0.2, freq = 1000, delay = 0) {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t);
  },
  hit(p)    { this.tone(220 + p * 300, 0.08, "triangle", 0.35, 90); this.noise(0.05, 0.25, 3000); },
  bounce(v) { this.tone(140, 0.08, "sine", Math.min(0.3, 0.05 + v * 0.03), 70); this.noise(0.06, Math.min(0.25, v * 0.03), 1200); },
  land()    { this.noise(0.08, 0.15, 600); },
  coin()    { this.tone(988, 0.08, "square", 0.12); this.tone(1319, 0.25, "square", 0.12, null, 0.08); },
  splash()  { this.noise(0.5, 0.4, 900); this.tone(400, 0.3, "sine", 0.15, 120); },
  sand()    { this.noise(0.15, 0.12, 400); },
  jump()    { this.tone(300, 0.3, "square", 0.12, 900); },
  boost()   { this.tone(200, 0.35, "sawtooth", 0.1, 1200); },
  cup()     { this.noise(0.05, 0.3, 2000); this.noise(0.05, 0.25, 2000, 0.07); this.tone(880, 0.2, "triangle", 0.2, null, 0.12); },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, "triangle", 0.2, null, 0.15 + i * 0.12));
  },
  click() { this.tone(660, 0.05, "square", 0.08); }
};

function refreshSoundButtons() {
  document.querySelectorAll(".sound-toggle").forEach((b) => {
    b.textContent = Sound.on ? "🔊" : "🔇";
    b.setAttribute("aria-pressed", Sound.on ? "true" : "false");
  });
}
document.querySelectorAll(".sound-toggle").forEach((b) =>
  b.addEventListener("click", () => {
    Sound.on = !Sound.on;
    localStorage.setItem(SAVE_KEY + ".sound", Sound.on ? "on" : "off");
    Sound.init();
    Sound.click();
    refreshSoundButtons();
  })
);
refreshSoundButtons();

// ================================================================
//  Saved progress
// ================================================================
let progress = loadProgress();
function loadProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (p && p.best) return p;
  } catch (e) {}
  return { best: {} };
}
function saveProgress() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(progress)); } catch (e) {}
}
function isUnlocked(i) {
  return i === 0 || !!progress.best[i - 1];
}
function totalStars() {
  return Object.values(progress.best).reduce((sum, b) => sum + b.stars, 0);
}

// ================================================================
//  Screens
// ================================================================
let currentScreen = "intro";
function showScreen(id) {
  const from = currentScreen;
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  currentScreen = id;
  if (id === "menu") buildMenu();
  // Put keyboard focus somewhere useful on the new screen
  const cards = [...document.querySelectorAll(".level-card")];
  let target = null;
  if (id === "intro") target = $("playBtn");
  else if (id === "level") target = $("game");
  else if (id === "menu") {
    const next = cards.findIndex((c, i) => isUnlocked(i) && !progress.best[i]);
    target = from === "level" ? cards[game.index] : cards[next >= 0 ? next : 0];
  }
  if (target) target.focus({ preventScroll: true });
}

// --- Intro page ---
// When the game lives on the website (under /games/), show a link back to it
if (location.pathname.startsWith("/games/")) $("siteLink").hidden = false;
// Make each letter of the title wobble on its own
(function splitTitle() {
  const title = $("introTitle");
  const lines = title.innerHTML.split("<br>");
  title.innerHTML = lines
    .map((line) =>
      [...line].map((ch, i) => (ch === " " ? " " : `<span style="animation-delay:${i * 0.12}s">${ch}</span>`)).join("")
    )
    .join("<br>");
})();

$("playBtn").addEventListener("click", () => {
  Sound.init();
  Sound.click();
  showScreen("menu");
});

// Draw sprite tiles into the decorative divs on the intro
function paintDecorations() {
  document.querySelectorAll("[data-sprite]").forEach((el) => {
    const [kind, idx] = el.dataset.sprite.split(":");
    const c = document.createElement("canvas");
    c.width = c.height = 200;
    c.style.width = c.style.height = "100%";
    const g = c.getContext("2d");
    if (kind === "bush") drawTile(g, images.bushes, BUSH_TILES, +idx, 0, 0, 200, 200);
    else drawTile(g, images.stumps, STUMP_TILES, +idx, 0, 0, 200, 200);
    el.appendChild(c);
  });
}

// --- Menu page ---
function buildMenu() {
  const grid = $("levelGrid");
  grid.innerHTML = "";
  LEVELS.forEach((L, i) => {
    const unlocked = isUnlocked(i);
    const best = progress.best[i];
    const card = document.createElement("button");
    card.className = "level-card" + (unlocked ? "" : " locked");
    const stars = best ? best.stars : 0;
    card.setAttribute("aria-label", unlocked
      ? `Course ${i + 1}: ${L.name}. Par ${L.par}. ${best ? `Best ${best.strokes}, ${stars} of 3 stars` : "Not played"}`
      : `Course ${i + 1}: ${L.name}. Locked`);
    if (!unlocked) card.setAttribute("aria-disabled", "true");
    card.innerHTML = `
      <canvas width="400" height="400" aria-hidden="true"></canvas>
      <div class="num">${i + 1}</div>
      ${unlocked ? "" : '<div class="lock">🔒</div>'}
      <div class="name">${L.name}</div>
      <div class="meta"><span>Par ${L.par}</span><span>${best ? "Best: " + best.strokes : unlocked ? "Not played" : "Locked"}</span></div>
      <div class="stars">${[0, 1, 2].map((k) => `<span class="${k < stars ? "star-on" : "star-off"}">★</span>`).join("")}</div>`;
    const g = card.querySelector("canvas").getContext("2d");
    g.scale(0.5, 0.5);
    drawCourse(g, L, 0, null);
    drawBallAt(g, L.tee.x, L.tee.y, 0, 1);
    card.addEventListener("click", () => {
      Sound.init();
      if (!unlocked) {
        Sound.tone(150, 0.15, "square", 0.1);
        card.animate([{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 200, iterations: 2 });
        return;
      }
      Sound.click();
      startLevel(i);
    });
    grid.appendChild(card);
  });
  const total = totalStars();
  $("starTotal").textContent = `★ ${total}/${LEVELS.length * 3}`;
  $("champion").hidden = Object.keys(progress.best).length < LEVELS.length;
}

$("menuBack").addEventListener("click", () => { Sound.click(); showScreen("intro"); });
$("resetBtn").addEventListener("click", () => {
  if (!confirm("Reset all stars and locked levels?")) return;
  progress = { best: {} };
  saveProgress();
  buildMenu();
});

// ================================================================
//  The level page: game state
// ================================================================
let canvas = $("game");

// The lighting renderer (fx.js) needs WebGL2. If it's missing, the game
// falls back to drawing the plain 2D course straight onto the canvas.
// (add ?flat to the address to see the game without lighting)
const lit = !/[?&]flat\b/.test(location.search) && typeof FX !== "undefined" && FX.init(canvas);
if (!lit && canvas.getContext("2d") === null) {
  const fresh = canvas.cloneNode();
  canvas.replaceWith(fresh);
  canvas = fresh;
}
function makeLayer() {
  const c = document.createElement("canvas");
  c.width = c.height = 800;
  return c;
}
// scene = the colours; matA / matB = height, roughness and other material maps; over = UI on top
const layers = lit ? { scene: makeLayer(), matA: makeLayer(), matB: makeLayer(), over: makeLayer() } : { scene: canvas };
const ctx = layers.scene.getContext("2d");
const actx = lit ? layers.matA.getContext("2d") : null;
const bctx = lit ? layers.matB.getContext("2d") : null;
const octx = lit ? layers.over.getContext("2d") : ctx;

// Render sharper on big or high-density screens; drop the resolution if the computer struggles
let renderScale = 1;
let quality = 1;
function updateRenderScale() {
  const w = canvas.getBoundingClientRect().width;
  if (!w) return;
  const maxScale = matchMedia("(pointer: coarse)").matches ? 1.5 : 2;
  let s = Math.min(maxScale, (w * (window.devicePixelRatio || 1)) / 800) * quality;
  s = Math.max(0.75, Math.round(s * 4) / 4);
  if (s === renderScale && layers.scene.width === Math.round(800 * s)) return;
  renderScale = s;
  for (const c of Object.values(layers)) c.width = c.height = Math.round(800 * s);
}

const ball = { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, scale: 1 };
const game = {
  index: 0,
  level: null,
  strokes: 0,
  state: "idle",        // "play" | "sinking" | "won"
  time: 0,              // seconds since the level started
  coins: [],            // { x, y, taken, pop }
  lastRest: { x: 0, y: 0 },
  aiming: false,
  aimStart: null,
  aimNow: null,
  keyAim: null,         // { angle, pull } for aiming with the arrow keys
  particles: [],
  texts: [],
  shake: 0,
  sinkTimer: 0,
  padCooldown: 0,
  trail: []
};

function startLevel(i) {
  game.index = i;
  game.level = LEVELS[i];
  showScreen("level");
  resetLevel();
  const L = game.level;
  $("hudName").textContent = `${i + 1}. ${L.name}`;
  $("hudPar").textContent = L.par;
  showToast(`Level ${i + 1}: ${L.name}`, `Par ${L.par} · ${L.tip}`, 4200);
}

function resetLevel() {
  const L = game.level;
  Object.assign(ball, { x: L.tee.x, y: L.tee.y, vx: 0, vy: 0, z: 0, vz: 0, scale: 1 });
  game.lastRest = { x: L.tee.x, y: L.tee.y };
  game.strokes = 0;
  game.time = 0;
  game.state = "play";
  game.coins = L.coins.map((c) => ({ x: c.x, y: c.y, taken: false, pop: 0 }));
  game.particles = [];
  game.texts = [];
  game.trail = [];
  game.aiming = false;
  game.keyAim = null;
  game.padCooldown = 0;
  if ($("winModal").classList.contains("show")) {
    $("winModal").classList.remove("show");
    if (currentScreen === "level") $("game").focus({ preventScroll: true });
  }
  updateHud();
}

function updateHud() {
  $("hudStrokes").textContent = game.strokes;
  const got = game.coins.filter((c) => c.taken).length;
  $("hudCoins").textContent = `${got}/${game.coins.length}`;
}

let toastTimer = null;
function showToast(title, text, ms = 2500) {
  $("toastTitle").textContent = title;
  $("toastText").textContent = text;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), ms);
}

// ================================================================
//  Helpers
// ================================================================
const speedOf = () => Math.hypot(ball.vx, ball.vy);
const inAir = () => ball.z > 0 || ball.vz > 0;
const isResting = () => speedOf() === 0 && !inAir();
const inEllipse = (px, py, e) => ((px - e.x) / e.rx) ** 2 + ((py - e.y) / e.ry) ** 2 < 1;

function moverPos(m, t) {
  const s = Math.sin(t * m.speed + m.phase);
  return { x: m.x + m.dx * s, y: m.y + m.dy * s };
}
function moverVel(m, t) {
  // how far it moves in one 1/60s step
  const c = Math.cos(t * m.speed + m.phase) * m.speed / 60;
  return { x: m.dx * c, y: m.dy * c };
}

function getPointerPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (800 / rect.width),
    y: (event.clientY - rect.top) * (800 / rect.height)
  };
}

// Little random number generator so sand speckles look the same every frame
function seeded(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

// ================================================================
//  Aiming and shooting: drag back like a slingshot
// ================================================================
canvas.addEventListener("pointerdown", (e) => {
  Sound.init();
  if (game.state !== "play" || !isResting()) return;
  canvas.setPointerCapture(e.pointerId);
  game.keyAiming = false;
  game.aiming = true;
  game.aimStart = getPointerPos(e);
  game.aimNow = game.aimStart;
});
canvas.addEventListener("pointermove", (e) => {
  if (game.aiming) game.aimNow = getPointerPos(e);
});
canvas.addEventListener("pointerup", () => {
  if (!game.aiming || game.keyAiming) return;
  shoot();
});
canvas.addEventListener("pointercancel", () => { if (!game.keyAiming) game.aiming = false; });

function shoot() {
  game.aiming = false;
  game.keyAiming = false;
  const shot = getShot();
  if (!shot || shot.pull < 8) return; // tiny drag = cancel

  ball.vx = shot.dx * shot.pull * PHYS.power;
  ball.vy = shot.dy * shot.pull * PHYS.power;
  if (shot.chip) ball.vz = PHYS.chipHeight;
  game.lastRest = { x: ball.x, y: ball.y };
  game.strokes++;
  updateHud();
  Sound.hit(shot.pull / PHYS.maxPull);
  burst(ball.x, ball.y, 8, ["#ffffff", "#d8ffb0"], 2.5);
  game.wasMoving = true;
}

// --- Aiming with the keyboard ---
// Left/Right turn the aim, Up/Down change the power, Shift for small steps, Space shoots.
const heldKeys = new Set();
const AIM_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
let announceTimer = null;
function announce(text) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => ($("announce").textContent = text), 350);
}
function holeAngle() {
  return Math.atan2(game.level.hole.y - ball.y, game.level.hole.x - ball.x);
}
function startKeyAim() {
  if (!game.keyAim) game.keyAim = { angle: holeAngle(), pull: PHYS.maxPull * 0.4 };
  game.aiming = true;
  game.keyAiming = true;
  syncKeyAim();
}
function syncKeyAim() {
  // the drag code works from a start and end point, so make one up from the angle and power
  const k = game.keyAim;
  game.aimStart = { x: ball.x, y: ball.y };
  game.aimNow = { x: ball.x - Math.cos(k.angle) * k.pull, y: ball.y - Math.sin(k.angle) * k.pull };
}
function describeAim() {
  const k = game.keyAim;
  let off = ((k.angle - holeAngle()) * 180) / Math.PI;
  off = Math.round(((off + 540) % 360) - 180);
  const dir = off === 0 ? "straight at the hole" : `${Math.abs(off)} degrees ${off > 0 ? "right" : "left"} of the hole`;
  const power = Math.round((k.pull / PHYS.maxPull) * 100);
  return `Power ${power} percent${k.pull >= PHYS.maxPull * PHYS.chipPoint ? ", chip shot" : ""}, aiming ${dir}`;
}
function keyAimStep() {
  if (game.state !== "play" || !isResting() || !AIM_KEYS.some((k) => heldKeys.has(k))) return;
  if (!game.keyAiming) startKeyAim();
  const fine = heldKeys.has("Shift");
  const k = game.keyAim;
  const turn = fine ? 0.006 : 0.035;
  const push = fine ? 0.4 : 2;
  if (heldKeys.has("ArrowLeft")) k.angle -= turn;
  if (heldKeys.has("ArrowRight")) k.angle += turn;
  if (heldKeys.has("ArrowUp")) k.pull = Math.min(PHYS.maxPull, k.pull + push);
  if (heldKeys.has("ArrowDown")) k.pull = Math.max(10, k.pull - push);
  syncKeyAim();
  announce(describeAim());
}

function getShot() {
  if (!game.aimStart || !game.aimNow) return null;
  let px = game.aimStart.x - game.aimNow.x;
  let py = game.aimStart.y - game.aimNow.y;
  let pull = Math.hypot(px, py);
  if (pull === 0) return null;
  const dx = px / pull;
  const dy = py / pull;
  pull = Math.min(pull, PHYS.maxPull);
  return { dx, dy, pull, ratio: pull / PHYS.maxPull, chip: pull >= PHYS.maxPull * PHYS.chipPoint };
}

// ================================================================
//  Physics
// ================================================================
function update() {
  game.time += 1 / 60;
  if (game.shake > 0) game.shake *= 0.85;
  if (game.padCooldown > 0) game.padCooldown--;
  updateParticles();

  if (game.state === "sinking") {
    ball.scale *= 0.85;
    ball.x += (game.level.hole.x - ball.x) * 0.3;
    ball.y += (game.level.hole.y - ball.y) * 0.3;
    if (--game.sinkTimer <= 0) finishLevel();
    return;
  }
  if (game.state !== "play") return;
  keyAimStep();
  if (game.wasMoving && isResting()) {
    game.wasMoving = false;
    if (game.keyAiming) syncKeyAim();
    announce(`Ball stopped. ${game.strokes} stroke${game.strokes === 1 ? "" : "s"}, par ${game.level.par}.`);
  }

  const L = game.level;

  // Moving bushes can push a resting ball
  if (isResting()) {
    collideBushes(L);
    if (speedOf() === 0) return;
  }

  // Move in small steps so fast shots can't pass through things
  const steps = Math.max(1, Math.ceil(speedOf() / 3));
  for (let i = 0; i < steps; i++) {
    ball.x += ball.vx / steps;
    ball.y += ball.vy / steps;
    collideWalls(L);
    collideBushes(L);
  }

  // Trail
  game.trail.push({ x: ball.x, y: ball.y - ball.z });
  if (game.trail.length > 14) game.trail.shift();

  // Height: rise and fall
  if (inAir()) {
    ball.z += ball.vz;
    ball.vz -= PHYS.gravity;
    if (ball.z <= 0) {
      ball.z = 0;
      if (ball.vz < -2) {
        ball.vz = -ball.vz * 0.35; // small hop when landing hard
        Sound.land();
        burst(ball.x, ball.y, 5, ["#7fc94a", "#5aa834"], 1.5);
      } else {
        ball.vz = 0;
      }
    }
  }

  const onGround = !inAir();

  // Water: +1 stroke and back to where you hit from
  if (onGround && L.water.some((w) => inEllipse(ball.x, ball.y, w))) {
    splash();
    return;
  }

  // Slow down: sand > grass > air
  const inSand = onGround && L.sand.some((s) => inEllipse(ball.x, ball.y, s));
  const f = !onGround ? PHYS.airFriction : inSand ? PHYS.sandFriction : PHYS.friction;
  ball.vx *= f;
  ball.vy *= f;
  if (inSand && speedOf() > 1.5 && Math.random() < 0.4) {
    burst(ball.x, ball.y, 2, ["#e8cf8a", "#c9a95a"], 1.2);
  }

  // Jump pads and speed arrows
  if (onGround && game.padCooldown === 0) {
    for (const j of L.jumps) {
      if (Math.hypot(ball.x - j.x, ball.y - j.y) < 24 && speedOf() > 0.3) {
        ball.vz = PHYS.jumpPadHeight;
        const s = Math.max(speedOf(), 7);
        const n = speedOf() || 1;
        ball.vx = (ball.vx / n) * s;
        ball.vy = (ball.vy / n) * s;
        game.padCooldown = 20;
        Sound.jump();
        burst(j.x, j.y, 14, ["#ffd84a", "#ff8a3d", "#fff"], 3);
        floatText(j.x, j.y - 20, "BOING!", "#ffd84a");
      }
    }
    for (const b of L.boosts) {
      if (Math.abs(ball.x - b.x) < 30 && Math.abs(ball.y - b.y) < 30) {
        const a = (b.angle * Math.PI) / 180;
        ball.vx = Math.cos(a) * PHYS.boostSpeed;
        ball.vy = Math.sin(a) * PHYS.boostSpeed;
        game.padCooldown = 15;
        Sound.boost();
        burst(b.x, b.y, 12, ["#5ee7ff", "#ffffff"], 3);
        floatText(b.x, b.y - 24, "ZOOM!", "#5ee7ff");
      }
    }
  }

  // Coins
  for (const c of game.coins) {
    if (!c.taken && Math.hypot(ball.x - c.x, ball.y - c.y) < PHYS.ballRadius + 14 && ball.z < 30) {
      c.taken = true;
      Sound.coin();
      burst(c.x, c.y, 16, ["#ffd84a", "#fff3a6", "#ffb300"], 3);
      floatText(c.x, c.y - 18, "+1 🪙", "#ffd84a");
      updateHud();
      if (game.coins.every((k) => k.taken)) floatText(c.x, c.y - 44, "All coins!", "#fff");
    }
  }

  // Stop completely when very slow
  if (onGround && speedOf() < 0.06) {
    ball.vx = 0;
    ball.vy = 0;
  }

  // The hole
  const hx = L.hole.x - ball.x;
  const hy = L.hole.y - ball.y;
  const hd = Math.hypot(hx, hy);
  if (onGround) {
    if (hd < PHYS.holeRadius && speedOf() < PHYS.maxHoleSpeed) {
      sinkBall();
    } else if (hd < PHYS.holeRadius + 10 && speedOf() < 3) {
      // a gentle pull at the edge of the cup
      ball.vx += (hx / hd) * 0.12;
      ball.vy += (hy / hd) * 0.12;
    }
  }
}

function collideWalls(L) {
  const r = PHYS.ballRadius;
  const walls = BORDER.map((w) => ({ ...w, tall: true })).concat(L.hedges.map((h) => ({ ...h, tall: false })));
  for (const wall of walls) {
    if (!wall.tall && ball.z > 6) continue; // flying over a low hedge
    const cx = Math.max(wall.x, Math.min(ball.x, wall.x + wall.w));
    const cy = Math.max(wall.y, Math.min(ball.y, wall.y + wall.h));
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    if (dx * dx + dy * dy >= r * r) continue;

    const oL = ball.x + r - wall.x;
    const oR = wall.x + wall.w - (ball.x - r);
    const oT = ball.y + r - wall.y;
    const oB = wall.y + wall.h - (ball.y - r);
    const impact = speedOf();
    if (Math.min(oL, oR) < Math.min(oT, oB)) {
      ball.x += oL < oR ? -oL : oR;
      ball.vx = -ball.vx * PHYS.bounciness;
    } else {
      ball.y += oT < oB ? -oT : oB;
      ball.vy = -ball.vy * PHYS.bounciness;
    }
    hitEffect(impact, ball.x, ball.y);
  }
}

function collideBushes(L) {
  const all = L.bushes.map((b) => ({ x: b.x, y: b.y, r: b.r, v: { x: 0, y: 0 } }))
    .concat(L.movers.map((m) => ({ ...moverPos(m, game.time), r: m.r, v: moverVel(m, game.time) })));
  if (ball.z > 60) return; // only a jump pad throws the ball high enough to clear bushes
  for (const b of all) {
    const dx = ball.x - b.x;
    const dy = ball.y - b.y;
    const d = Math.hypot(dx, dy) || 0.001;
    const minD = b.r + PHYS.ballRadius;
    if (d >= minD) continue;
    const nx = dx / d;
    const ny = dy / d;
    ball.x = b.x + nx * minD;
    ball.y = b.y + ny * minD;
    // bounce relative to the bush (moving bushes give the ball a shove)
    const rvx = ball.vx - b.v.x;
    const rvy = ball.vy - b.v.y;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      ball.vx -= (1 + PHYS.bounciness) * vn * nx;
      ball.vy -= (1 + PHYS.bounciness) * vn * ny;
      hitEffect(-vn, ball.x - nx * PHYS.ballRadius, ball.y - ny * PHYS.ballRadius, true);
    }
    if (speedOf() === 0) {
      ball.vx = b.v.x * 1.5 + nx * 0.5;
      ball.vy = b.v.y * 1.5 + ny * 0.5;
    }
  }
}

let lastBounceSound = 0;
function hitEffect(impact, x, y, leafy) {
  if (impact < 1) return;
  if (game.time - lastBounceSound > 0.05) {
    Sound.bounce(impact);
    lastBounceSound = game.time;
  }
  if (impact > 4) game.shake = Math.min(8, impact * 0.6);
  burst(x, y, Math.min(12, Math.floor(impact)), leafy ? ["#4fbf2a", "#8de05a", "#2c8a18"] : ["#3f9e22", "#9be06a"], 2.5, leafy);
}

function splash() {
  Sound.splash();
  burst(ball.x, ball.y, 26, ["#7fd3ff", "#d8f4ff", "#3aa0e0"], 4);
  floatText(ball.x, ball.y - 20, "SPLASH! +1", "#bfeaff");
  game.strokes++;
  updateHud();
  game.shake = 6;
  Object.assign(ball, { x: game.lastRest.x, y: game.lastRest.y, vx: 0, vy: 0, z: 0, vz: 0 });
  game.trail = [];
}

function sinkBall() {
  game.state = "sinking";
  game.sinkTimer = 28;
  ball.vx = ball.vy = 0;
  Sound.cup();
  const L = game.level;
  burst(L.hole.x, L.hole.y, 40, ["#ff4d4d", "#ffd84a", "#5ee7ff", "#7ee04f", "#ff8ad8", "#ffffff"], 6, false, true);
}

// ================================================================
//  Winning
// ================================================================
function scoreName(strokes, par) {
  if (strokes === 1) return "HOLE IN ONE!";
  const diff = strokes - par;
  return { "-3": "Albatross!", "-2": "Eagle!", "-1": "Birdie!", 0: "Par!", 1: "Bogey", 2: "Double Bogey" }[diff] || "In the hole!";
}

function finishLevel() {
  game.state = "won";
  const L = game.level;
  const gotAllCoins = game.coins.every((c) => c.taken);
  const earned = [true, game.strokes <= L.par, gotAllCoins];
  const stars = earned.filter(Boolean).length;

  const prev = progress.best[game.index];
  progress.best[game.index] = {
    strokes: prev ? Math.min(prev.strokes, game.strokes) : game.strokes,
    stars: prev ? Math.max(prev.stars, stars) : stars
  };
  saveProgress();

  $("winTitle").textContent = scoreName(game.strokes, L.par);
  const isBest = !prev || game.strokes < prev.strokes;
  $("winSub").textContent = `${game.strokes} stroke${game.strokes === 1 ? "" : "s"} · Par ${L.par}${isBest ? " · New best!" : ""}`;
  earned.forEach((got, k) => {
    const el = $("ws" + k);
    el.className = "win-star " + (got ? "got" : "miss");
    el.querySelector(".s").style.animationDelay = 0.25 + k * 0.3 + "s";
    if (got) setTimeout(() => Sound.tone(700 + k * 200, 0.15, "triangle", 0.15), 250 + k * 300);
  });
  const last = game.index === LEVELS.length - 1;
  $("winNext").textContent = last ? "🏆 Finish" : "Next ⟶";
  $("toast").classList.remove("show");
  $("winModal").classList.add("show");
  $("winNext").focus({ preventScroll: true });
  Sound.win();
}

$("winRetry").addEventListener("click", () => { Sound.click(); resetLevel(); });
$("winMenu").addEventListener("click", () => { Sound.click(); showScreen("menu"); });
$("winNext").addEventListener("click", () => {
  Sound.click();
  if (game.index < LEVELS.length - 1) startLevel(game.index + 1);
  else showScreen("menu");
});
$("hudMenu").addEventListener("click", () => { Sound.click(); game.state = "idle"; showScreen("menu"); });
$("hudRestart").addEventListener("click", () => { Sound.click(); resetLevel(); });

window.addEventListener("keydown", (e) => {
  // a focused button already handles Enter and Space itself
  const onButton = document.activeElement && document.activeElement.tagName === "BUTTON";
  if (e.key === "Shift") heldKeys.add("Shift");
  if (currentScreen === "intro" && !onButton && (e.key === "Enter" || e.key === " ") && !$("playBtn").disabled) $("playBtn").click();
  if (currentScreen !== "level") return;
  const won = $("winModal").classList.contains("show");

  if (won && e.key === "Tab") {
    // keep Tab inside the win box while it's open
    const btns = [$("winRetry"), $("winMenu"), $("winNext")];
    const i = btns.indexOf(document.activeElement);
    e.preventDefault();
    btns[(i + (e.shiftKey ? btns.length - 1 : 1)) % btns.length].focus();
    return;
  }
  if (e.key === "Escape") { e.preventDefault(); $("hudMenu").click(); return; }
  if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey) { resetLevel(); return; }
  if (won) {
    if (e.key === "Enter" && !onButton) $("winNext").click();
    return;
  }
  if (onButton) return; // let Tab users reach the HUD buttons without aiming
  if (AIM_KEYS.includes(e.key)) {
    e.preventDefault();
    Sound.init();
    heldKeys.add(e.key);
  }
  if ((e.key === " " || e.key === "Enter") && !e.repeat) {
    e.preventDefault();
    if (game.state === "play" && isResting()) {
      if (game.keyAiming) shoot();
      else { startKeyAim(); announce(describeAim() + ". Press Space again to shoot."); }
    }
  }
});
window.addEventListener("keyup", (e) => heldKeys.delete(e.key));
window.addEventListener("blur", () => heldKeys.clear());

// ================================================================
//  Particles and floating text
// ================================================================
function burst(x, y, n, colors, speed, leafy = false, confetti = false) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = (0.4 + Math.random()) * speed;
    game.particles.push({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - (confetti ? 3 : 0),
      life: confetti ? 90 + Math.random() * 40 : 25 + Math.random() * 20,
      max: 0,
      color: colors[Math.floor(Math.random() * colors.length)],
      size: confetti ? 4 + Math.random() * 4 : leafy ? 3 + Math.random() * 3 : 2 + Math.random() * 2.5,
      rot: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.4,
      shape: confetti ? "rect" : leafy ? "leaf" : "dot",
      gravity: confetti ? 0.12 : 0.03
    });
    game.particles[game.particles.length - 1].max = game.particles[game.particles.length - 1].life;
  }
}
function floatText(x, y, text, color) {
  game.texts.push({ x, y, text, color, life: 60 });
}
function updateParticles() {
  for (const p of game.particles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.96;
    p.vy = p.vy * 0.96 + p.gravity;
    p.rot += p.spin;
    p.life--;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  for (const t of game.texts) { t.y -= 0.8; t.life--; }
  game.texts = game.texts.filter((t) => t.life > 0);
}

// ================================================================
//  Drawing
// ================================================================
// Draws the whole course (no ball). Also used for the menu previews.
// lit = true when the lighting renderer adds real shadows (so skip the painted ones)
function drawCourse(g, L, t, coins, lit = false) {
  g.drawImage(cleanBg, 0, 0, 800, 800);

  // Sand traps
  for (const s of L.sand) {
    g.save();
    g.beginPath();
    g.ellipse(s.x, s.y, s.rx + 4, s.ry + 4, 0, 0, Math.PI * 2);
    g.fillStyle = "rgba(90, 120, 30, 0.45)";
    g.fill();
    g.beginPath();
    g.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2);
    const sg = g.createRadialGradient(s.x - s.rx * 0.3, s.y - s.ry * 0.3, 2, s.x, s.y, Math.max(s.rx, s.ry));
    sg.addColorStop(0, "#fbe7a8");
    sg.addColorStop(1, "#d9b765");
    g.fillStyle = sg;
    g.fill();
    g.clip();
    const rnd = seeded(Math.floor(s.x * 7 + s.y * 13));
    g.fillStyle = "rgba(150, 110, 40, 0.35)";
    for (let i = 0; i < 60; i++) {
      g.fillRect(s.x - s.rx + rnd() * s.rx * 2, s.y - s.ry + rnd() * s.ry * 2, 2, 2);
    }
    g.restore();
  }

  // Ponds
  for (const w of L.water) {
    g.save();
    g.beginPath();
    g.ellipse(w.x, w.y, w.rx + 7, w.ry + 7, 0, 0, Math.PI * 2);
    g.fillStyle = "#c9b27a";
    g.fill();
    g.beginPath();
    g.ellipse(w.x, w.y, w.rx, w.ry, 0, 0, Math.PI * 2);
    const wg = g.createRadialGradient(w.x, w.y - w.ry * 0.3, 5, w.x, w.y, Math.max(w.rx, w.ry));
    wg.addColorStop(0, "#5fc8f5");
    wg.addColorStop(1, "#1f7fc4");
    g.fillStyle = wg;
    g.fill();
    g.clip();
    // ripples
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const rx = w.x + Math.sin(i * 2.1) * w.rx * 0.55;
      const ry = w.y + Math.cos(i * 1.7) * w.ry * 0.5;
      const k = (t * 0.5 + i / 6) % 1;
      g.globalAlpha = 1 - k;
      g.beginPath();
      g.ellipse(rx, ry, 6 + k * 24, 3 + k * 10, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    // lily pad
    g.fillStyle = "#3e9e3a";
    g.beginPath();
    g.arc(w.x + w.rx * 0.45, w.y + w.ry * 0.2, 12, 0.4, Math.PI * 2 - 0.1);
    g.lineTo(w.x + w.rx * 0.45, w.y + w.ry * 0.2);
    g.fill();
    g.restore();
  }

  // Putting green around the hole
  const H = L.hole;
  const gg = g.createRadialGradient(H.x, H.y, 10, H.x, H.y, 72);
  gg.addColorStop(0, "rgba(205, 240, 110, 0.75)");
  gg.addColorStop(0.8, "rgba(185, 230, 90, 0.6)");
  gg.addColorStop(1, "rgba(185, 230, 90, 0)");
  g.fillStyle = gg;
  g.beginPath();
  g.arc(H.x, H.y, 72, 0, Math.PI * 2);
  g.fill();
  g.setLineDash([4, 5]);
  g.strokeStyle = "rgba(60, 140, 30, 0.45)";
  g.lineWidth = 2;
  g.beginPath();
  g.arc(H.x, H.y, 64, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);

  // Tee: checkered stone pad
  const T = L.tee;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      g.fillStyle = (r + c) % 2 ? "#8f8f8f" : "#b3b3b3";
      g.fillRect(T.x - 28 + c * 14, T.y - 28 + r * 14, 14, 14);
    }
  }
  g.strokeStyle = "rgba(0,0,0,0.25)";
  g.lineWidth = 2;
  g.strokeRect(T.x - 28, T.y - 28, 56, 56);

  // Jump pads
  for (const j of L.jumps) {
    const pulse = 1 + Math.sin(t * 6) * 0.06;
    g.beginPath();
    g.arc(j.x, j.y, 24 * pulse, 0, Math.PI * 2);
    g.fillStyle = "#ff8a3d";
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = "#ffd84a";
    g.stroke();
    g.beginPath();
    g.arc(j.x, j.y, 13 * pulse, 0, Math.PI * 2);
    g.fillStyle = "#ffd84a";
    g.fill();
    g.fillStyle = "#7a3300";
    g.font = "bold 16px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("▲", j.x, j.y + 1);
  }

  // Speed arrows
  for (const b of L.boosts) {
    g.save();
    g.translate(b.x, b.y);
    g.rotate((b.angle * Math.PI) / 180);
    g.fillStyle = "rgba(20, 60, 90, 0.75)";
    g.beginPath();
    g.roundRect(-32, -24, 64, 48, 10);
    g.fill();
    for (let i = 0; i < 3; i++) {
      const k = (t * 2 + i / 3) % 1;
      g.globalAlpha = 0.35 + 0.65 * Math.sin(k * Math.PI);
      g.fillStyle = "#5ee7ff";
      const ax = -22 + i * 16;
      g.beginPath();
      g.moveTo(ax, -14);
      g.lineTo(ax + 12, 0);
      g.lineTo(ax, 14);
      g.lineTo(ax + 5, 0);
      g.fill();
    }
    g.globalAlpha = 1;
    g.restore();
  }

  // Hole (cup)
  g.beginPath();
  g.ellipse(H.x, H.y, PHYS.holeRadius + 2, PHYS.holeRadius, 0, 0, Math.PI * 2);
  g.fillStyle = "#e9f7c9";
  g.fill();
  g.beginPath();
  g.ellipse(H.x, H.y + 1, PHYS.holeRadius, PHYS.holeRadius - 2, 0, 0, Math.PI * 2);
  g.fillStyle = "#111";
  g.fill();

  // Coins
  const coinList = coins || L.coins.map((c) => ({ ...c, taken: false }));
  for (const c of coinList) {
    if (c.taken) continue;
    const bob = Math.sin(t * 3 + c.x) * 3;
    const spin = Math.abs(Math.cos(t * 2.5 + c.y));
    g.beginPath();
    g.ellipse(c.x, c.y + 10, 9, 4, 0, 0, Math.PI * 2);
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fill();
    g.beginPath();
    g.ellipse(c.x, c.y + bob - 4, 11 * Math.max(spin, 0.15), 11, 0, 0, Math.PI * 2);
    g.fillStyle = "#ffcf2e";
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = "#b37400";
    g.stroke();
    if (spin > 0.4) {
      g.fillStyle = "#fff3a6";
      g.font = "bold 12px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("★", c.x, c.y + bob - 4);
    }
  }

  // Low hedges (stump tiles)
  for (const [n, h] of L.hedges.entries()) {
    if (!lit) {
      g.fillStyle = "rgba(0,0,0,0.25)";
      g.fillRect(h.x + 5, h.y + 7, h.w, h.h);
    }
    const across = h.w >= h.h;
    const count = Math.max(1, Math.round(across ? h.w / h.h : h.h / h.w));
    const tw = across ? h.w / count : h.w;
    const th = across ? h.h : h.h / count;
    for (let i = 0; i < count; i++) {
      const x = across ? h.x + i * tw : h.x;
      const y = across ? h.y : h.y + i * th;
      drawTile(g, images.stumps, STUMP_TILES, i + n, x - 2, y - 2, tw + 4, th + 4);
    }
  }

  // Tall bushes
  const drawBush = (x, y, r, i, sway) => {
    if (!lit) {
      g.beginPath();
      g.ellipse(x + 6, y + 9, r * 1.1, r * 0.95, 0, 0, Math.PI * 2);
      g.fillStyle = "rgba(0,0,0,0.3)";
      g.fill();
    }
    g.save();
    g.translate(x, y);
    g.rotate(sway);
    const size = r * 2.35;
    drawTile(g, images.bushes, BUSH_TILES, i, -size / 2, -size / 2, size, size);
    g.restore();
  };
  L.bushes.forEach((b, i) => drawBush(b.x, b.y, b.r, i, Math.sin(t * 1.5 + i) * 0.04));
  L.movers.forEach((m, i) => {
    const p = moverPos(m, t);
    // dotted track so you can see where it goes
    g.setLineDash([3, 9]);
    g.strokeStyle = "rgba(255,255,255,0.3)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(m.x - m.dx, m.y - m.dy);
    g.lineTo(m.x + m.dx, m.y + m.dy);
    g.stroke();
    g.setLineDash([]);
    drawBush(p.x, p.y, m.r, i + 1, Math.sin(t * 4 + i) * 0.12);
  });

  // Flag shadow on the grass (the sun is up and to the left)
  g.strokeStyle = "rgba(0, 30, 0, 0.22)";
  g.lineWidth = 3;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(H.x, H.y);
  g.lineTo(H.x + 30, H.y + 34);
  g.stroke();
  g.fillStyle = "rgba(0, 30, 0, 0.16)";
  g.beginPath();
  g.moveTo(H.x + 30, H.y + 34);
  g.lineTo(H.x + 46, H.y + 40);
  g.lineTo(H.x + 23, H.y + 26);
  g.fill();
  g.lineCap = "butt";

  // Flag (drawn on top so it pokes out)
  g.strokeStyle = "#f4f4f4";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(H.x, H.y);
  g.lineTo(H.x, H.y - 58);
  g.stroke();
  g.fillStyle = "#ff3b3b";
  g.beginPath();
  g.moveTo(H.x + 1, H.y - 58);
  for (let k = 0; k <= 8; k++) {
    const fx = H.x + 1 + k * 4;
    g.lineTo(fx, H.y - 58 + (k / 8) * 9 + Math.sin(t * 6 - k * 0.7) * 2.5 * (k / 8));
  }
  for (let k = 8; k >= 0; k--) {
    const fx = H.x + 1 + k * 4;
    g.lineTo(fx, H.y - 40 - (k / 8) * 9 + Math.sin(t * 6 - k * 0.7) * 2.5 * (k / 8));
  }
  g.closePath();
  g.fill();
}

function drawBallAt(g, x, y, z, scale) {
  const r = PHYS.ballRadius * scale;
  g.beginPath();
  g.ellipse(x + z * 0.3, y + 2, r * (1 - Math.min(z, 60) / 150), r * 0.6, 0, 0, Math.PI * 2);
  g.fillStyle = `rgba(0, 0, 0, ${0.35 - Math.min(z, 60) / 300})`;
  g.fill();
  const size = r * (1 + z / 80);
  const by = y - z;
  const bg = g.createRadialGradient(x - size * 0.35, by - size * 0.35, size * 0.1, x, by, size);
  bg.addColorStop(0, "#ffffff");
  bg.addColorStop(0.7, "#ececec");
  bg.addColorStop(1, "#b9b9b9");
  g.beginPath();
  g.arc(x, by, size, 0, Math.PI * 2);
  g.fillStyle = bg;
  g.fill();
  g.strokeStyle = "rgba(0,0,0,0.5)";
  g.lineWidth = 1;
  g.stroke();
}

// ================================================================
//  Material maps for the lighting renderer (see fx.js)
//  matA: R = height that casts shadows, G = roughness, B = leafiness (light glows through)
//  matB: R = glow, G = metal, B = height that doesn't cast shadows (ball, coins)
//  Height 1.0 = 60 course pixels.
// ================================================================
const matA = (h, rough, leaf) => `rgb(${(h * 255) | 0},${(rough * 255) | 0},${(leaf * 255) | 0})`;
const matB = (glow, metal, h) => `rgb(${(glow * 255) | 0},${(metal * 255) | 0},${(h * 255) | 0})`;

// A rounded hump: f goes 1 in the middle → 0 at the edge, shaped like a half sphere
const DOME = [[0, 1], [0.4, 0.93], [0.6, 0.8], [0.75, 0.66], [0.88, 0.47], [0.96, 0.28], [1, 0]];
function dome(g, x, y, r, color) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [stop, f] of DOME) grad.addColorStop(stop, color(f));
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

// Height versions of the bush and hedge tiles, cut to the same leafy outline
let heightTiles = null;
function makeHeightTiles() {
  const make = (sheet, tiles, i, paint) => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    paint(g);
    g.globalCompositeOperation = "destination-in";
    drawTile(g, sheet, tiles, i, 0, 0, 256, 256);
    return c;
  };
  heightTiles = {
    bush: BUSH_TILES.map((_, i) =>
      make(images.bushes, BUSH_TILES, i, (g) => {
        // rounded like a real bush: high in the middle, easing down to the ground at the edge
        g.fillStyle = matA(0, 0.75, 0.9);
        g.fillRect(0, 0, 256, 256);
        const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
        [[0, 1], [0.45, 0.82], [0.7, 0.5], [0.86, 0.2], [1, 0]].forEach(([stop, f]) => grad.addColorStop(stop, matA(0.7 * f, 0.75, 0.9)));
        g.fillStyle = grad;
        g.fillRect(0, 0, 256, 256);
      })
    ),
    stump: STUMP_TILES.map((_, i) =>
      make(images.stumps, STUMP_TILES, i, (g) => {
        // a flat-topped hedge with a dip in the middle where the stump is
        const grad = g.createRadialGradient(128, 128, 0, 128, 128, 181);
        [[0, 0.26], [0.3, 0.3], [0.5, 0.46], [0.75, 0.45], [1, 0.3]].forEach(([stop, h]) => grad.addColorStop(stop, matA(h, 0.8, 0.75)));
        g.fillStyle = grad;
        g.fillRect(0, 0, 256, 256);
      })
    )
  };
}

// Height map of the hedge border in the background picture: a row of soft
// leafy humps that fades into the grass (made once, it never changes)
let borderHeight = null;
function makeBorderHeight() {
  const c = document.createElement("canvas");
  c.width = c.height = 800;
  const g = c.getContext("2d");
  g.fillStyle = matA(0.35, 0.75, 0.8);
  for (const w of BORDER) g.fillRect(w.x, w.y, w.w, w.h);
  g.globalCompositeOperation = "lighten"; // where bumps overlap, keep the taller one
  const bump = (x, y) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, 58);
    [[0, 1], [0.3, 0.86], [0.6, 0.45], [0.85, 0.1], [1, 0]].forEach(([stop, f]) => grad.addColorStop(stop, matA(0.35 + 0.25 * f, 0.75, 0.8)));
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, 58, 0, Math.PI * 2);
    g.fill();
  };
  for (let i = 0; i < 10; i++) {
    bump(40 + 80 * i, 38);
    bump(40 + 80 * i, 762);
    bump(38, 40 + 80 * i);
    bump(762, 40 + 80 * i);
  }
  // Cut out the playing area with a soft 16px edge
  g.globalCompositeOperation = "destination-out";
  const F = 8, x0 = 75, x1 = 729, y0 = 75, y1 = 715;
  g.fillStyle = "#000";
  g.fillRect(x0 + F, y0 + F, x1 - x0 - 2 * F, y1 - y0 - 2 * F);
  const strip = (gx0, gy0, gx1, gy1, rx, ry, rw, rh) => {
    const grad = g.createLinearGradient(gx0, gy0, gx1, gy1);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,1)");
    g.fillStyle = grad;
    g.fillRect(rx, ry, rw, rh);
  };
  strip(0, y0 - F, 0, y0 + F, x0 + F, y0 - F, x1 - x0 - 2 * F, 2 * F);   // top
  strip(0, y1 + F, 0, y1 - F, x0 + F, y1 - F, x1 - x0 - 2 * F, 2 * F);   // bottom
  strip(x0 - F, 0, x0 + F, 0, x0 - F, y0 + F, 2 * F, y1 - y0 - 2 * F);   // left
  strip(x1 + F, 0, x1 - F, 0, x1 - F, y0 + F, 2 * F, y1 - y0 - 2 * F);   // right
  // rounded corners
  for (const [cx, cy] of [[x0 + F, y0 + F], [x1 - F, y0 + F], [x0 + F, y1 - F], [x1 - F, y1 - F]]) {
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, 2 * F);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(cx - 2 * F, cy - 2 * F, 4 * F, 4 * F);
  }
  borderHeight = c;
}

function drawMaterials(a, b, L, t) {
  // Grass everywhere to start
  a.fillStyle = matA(0, 0.8, 0);
  a.fillRect(-20, -20, 840, 840);
  b.fillStyle = matB(0, 0, 0);
  b.fillRect(-20, -20, 840, 840);

  // The hedge border painted in the background picture
  a.drawImage(borderHeight, 0, 0, 800, 800);

  const ellipse = (g, e, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(e.x, e.y, e.rx, e.ry, 0, 0, Math.PI * 2);
    g.fill();
  };
  for (const sd of L.sand) ellipse(a, sd, matA(0, 0.97, 0));   // dull and grainy
  for (const w of L.water) ellipse(a, w, matA(0, 0.05, 0));    // glassy

  const H = L.hole;
  a.fillStyle = matA(0, 0.62, 0);                              // putting green is smoother
  a.beginPath();
  a.arc(H.x, H.y, 64, 0, Math.PI * 2);
  a.fill();
  a.fillStyle = matA(0, 1, 0);
  a.beginPath();
  a.arc(H.x, H.y, PHYS.holeRadius + 1, 0, Math.PI * 2);
  a.fill();

  a.fillStyle = matA(0.02, 0.55, 0);                           // stone tee
  a.fillRect(L.tee.x - 28, L.tee.y - 28, 56, 56);

  // Jump pads and speed arrows glow
  for (const j of L.jumps) {
    const pulse = 1 + Math.sin(t * 6) * 0.06;
    a.fillStyle = matA(0.03, 0.45, 0);
    a.beginPath();
    a.arc(j.x, j.y, 24 * pulse, 0, Math.PI * 2);
    a.fill();
    b.fillStyle = matB(0.28 + 0.12 * Math.sin(t * 6), 0, 0);
    b.beginPath();
    b.arc(j.x, j.y, 24 * pulse, 0, Math.PI * 2);
    b.fill();
  }
  for (const bo of L.boosts) {
    for (const [g, color] of [[a, matA(0.02, 0.4, 0)], [b, matB(0.55, 0, 0)]]) {
      g.save();
      g.translate(bo.x, bo.y);
      g.rotate((bo.angle * Math.PI) / 180);
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(-32, -24, 64, 48, 10);
      g.fill();
      g.restore();
    }
  }

  // Coins: shiny gold with a little glint
  for (const c of game.coins) {
    if (c.taken) continue;
    const bob = Math.sin(t * 3 + c.x) * 3;
    const spin = Math.max(Math.abs(Math.cos(t * 2.5 + c.y)), 0.15);
    for (const [g, color] of [[a, () => matA(0, 0.3, 0)], [b, (f) => matB(0.22, 1, (2 + 4 * f) / 60)]]) {
      g.save();
      g.translate(c.x, c.y + bob - 4);
      g.scale(spin, 1);
      dome(g, 0, 0, 11, color);
      g.restore();
    }
  }

  // Low hedges
  for (const [n, h] of L.hedges.entries()) {
    const across = h.w >= h.h;
    const count = Math.max(1, Math.round(across ? h.w / h.h : h.h / h.w));
    const tw = across ? h.w / count : h.w;
    const th = across ? h.h : h.h / count;
    for (let i = 0; i < count; i++) {
      const x = across ? h.x + i * tw : h.x;
      const y = across ? h.y : h.y + i * th;
      a.drawImage(heightTiles.stump[(i + n) % 3], x - 2, y - 2, tw + 4, th + 4);
    }
  }

  // Tall bushes (same sway as the colour picture)
  const bush = (x, y, r, i, sway) => {
    a.save();
    a.translate(x, y);
    a.rotate(sway);
    const size = r * 2.35;
    a.drawImage(heightTiles.bush[i % 3], -size / 2, -size / 2, size, size);
    a.restore();
  };
  L.bushes.forEach((bu, i) => bush(bu.x, bu.y, bu.r, i, Math.sin(t * 1.5 + i) * 0.04));
  L.movers.forEach((m, i) => {
    const p = moverPos(m, t);
    bush(p.x, p.y, m.r, i + 1, Math.sin(t * 4 + i) * 0.12);
  });

  // The ball: glossy, round, and it never shadows itself out
  if (game.state !== "won") {
    const r = PHYS.ballRadius * ball.scale;
    const size = r * (1 + ball.z / 80);
    a.fillStyle = matA(0, 0.32, 0);
    a.beginPath();
    a.arc(ball.x, ball.y - ball.z, size, 0, Math.PI * 2);
    a.fill();
    dome(b, ball.x, ball.y - ball.z, size, (f) => matB(0, 0, Math.min(1, (ball.z + f * size) / 60)));
  }
}

function draw() {
  const L = game.level;
  updateRenderScale();
  const R = renderScale;
  let sx = 0, sy = 0;
  if (game.shake > 0.3) {
    sx = (Math.random() - 0.5) * game.shake;
    sy = (Math.random() - 0.5) * game.shake;
  }
  const place = (g) => g.setTransform(R, 0, 0, R, sx * R, sy * R);

  // 1. the colours
  place(ctx);
  drawCourse(ctx, L, game.time, game.coins, lit);
  if (game.state !== "won") drawBallAt(ctx, ball.x, ball.y, ball.z, ball.scale);

  // 2. the material maps the lighting reads
  if (lit) {
    place(actx);
    place(bctx);
    drawMaterials(actx, bctx, L, game.time);
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, layers.over.width, layers.over.height);
    place(octx);
  }

  // 3. UI and effects on top (not lit)
  drawOverlay(octx);

  if (lit) FX.render(layers, game.time);
}

function drawOverlay(g) {
  // Trail behind a fast ball
  if (game.trail.length > 1 && speedOf() > 2) {
    for (let i = 1; i < game.trail.length; i++) {
      const a = i / game.trail.length;
      g.strokeStyle = `rgba(255,255,255,${a * 0.35})`;
      g.lineWidth = PHYS.ballRadius * 1.4 * a;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(game.trail[i - 1].x, game.trail[i - 1].y);
      g.lineTo(game.trail[i].x, game.trail[i].y);
      g.stroke();
    }
    g.lineCap = "butt";
  }

  // "Your turn" ring when the ball is ready
  if (game.state === "play" && isResting() && !game.aiming) {
    const k = (game.time * 1.2) % 1;
    g.beginPath();
    g.arc(ball.x, ball.y, PHYS.ballRadius + 4 + k * 16, 0, Math.PI * 2);
    g.strokeStyle = `rgba(255,255,255,${0.7 * (1 - k)})`;
    g.lineWidth = 2;
    g.stroke();
  }

  if (game.aiming) drawAim(g);

  // Particles
  for (const p of game.particles) {
    g.globalAlpha = Math.min(1, p.life / (p.max * 0.5));
    g.fillStyle = p.color;
    if (p.shape === "rect") {
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      g.restore();
    } else if (p.shape === "leaf") {
      g.beginPath();
      g.ellipse(p.x, p.y, p.size, p.size * 0.5, p.rot, 0, Math.PI * 2);
      g.fill();
    } else {
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;

  // Floating text
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "900 24px 'Arial Rounded MT Bold', 'Trebuchet MS', sans-serif";
  for (const t of game.texts) {
    g.globalAlpha = Math.min(1, t.life / 20);
    g.lineWidth = 5;
    g.strokeStyle = "rgba(0,0,0,0.6)";
    g.strokeText(t.text, t.x, t.y);
    g.fillStyle = t.color;
    g.fillText(t.text, t.x, t.y);
  }
  g.globalAlpha = 1;
}

function drawAim(ctx) {
  const shot = getShot();
  if (!shot || shot.pull < 8) return;
  const { dx, dy, pull, ratio, chip } = shot;
  const color = chip ? "#ff8a3d" : ratio > 0.45 ? "#ffd84a" : "#9bff6a";

  // Rubber band back toward your finger
  ctx.setLineDash([2, 6]);
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ball.x, ball.y);
  ctx.lineTo(ball.x - dx * pull * 0.6, ball.y - dy * pull * 0.6);
  ctx.stroke();

  // Dotted shot line + arrow
  const len = 30 + pull * 1.5;
  ctx.setLineDash([]);
  for (let d = 16; d < len; d += 14) {
    const a = 1 - d / len;
    ctx.beginPath();
    ctx.arc(ball.x + dx * d, ball.y + dy * d, 3.5 * (0.5 + a * 0.5), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.4 + a * 0.6;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const ex = ball.x + dx * len;
  const ey = ball.y + dy * len;
  ctx.beginPath();
  ctx.moveTo(ex + dx * 12, ey + dy * 12);
  ctx.lineTo(ex - dy * 8, ey + dx * 8);
  ctx.lineTo(ex + dy * 8, ey - dx * 8);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  // Power ring around the ball
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 22, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
  ctx.stroke();
  // chip marker
  const cm = -Math.PI / 2 + PHYS.chipPoint * Math.PI * 2;
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ball.x + Math.cos(cm) * 18, ball.y + Math.sin(cm) * 18);
  ctx.lineTo(ball.x + Math.cos(cm) * 27, ball.y + Math.sin(cm) * 27);
  ctx.stroke();

  ctx.font = "900 18px 'Arial Rounded MT Bold', 'Trebuchet MS', sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  const label = chip ? "CHIP! ⤴" : Math.round(ratio * 100) + "%";
  ctx.strokeText(label, ball.x, ball.y - 36);
  ctx.fillStyle = color;
  ctx.fillText(label, ball.x, ball.y - 36);
}

// ================================================================
//  Game loop: physics runs at a steady 60 steps per second
// ================================================================
let lastTime = performance.now();
let acc = 0;

// If frames get slow (below ~48 per second), render the lighting at a lower resolution
let slowFrames = 0, countedFrames = 0, prevFrame = 0;
function watchSpeed(now) {
  if (!lit || !prevFrame) { prevFrame = now; return; }
  const ms = now - prevFrame;
  prevFrame = now;
  if (ms > 250) return; // tab was hidden
  countedFrames++;
  if (ms > 21) slowFrames++;
  if (countedFrames >= 120) {
    if (slowFrames > 60 && quality > 0.5) quality -= 0.25;
    slowFrames = countedFrames = 0;
  }
}
function loop(now) {
  acc += Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (currentScreen === "level" && game.level) {
    watchSpeed(now);
    while (acc >= 1 / 60) {
      update();
      acc -= 1 / 60;
    }
    draw();
  } else {
    acc = 0;
  }
  requestAnimationFrame(loop);
}

// ================================================================
//  Start up
// ================================================================
Promise.all([
  loadImage("bg", "golf-background.webp"),
  loadImage("stumps", "stump-tiles.webp"),
  loadImage("bushes", "bush-tiles.webp")
])
  .then(() => {
    makeCleanBackground();
    if (lit) {
      makeHeightTiles();
      makeBorderHeight();
    }
    paintDecorations();
    const btn = $("playBtn");
    btn.disabled = false;
    btn.textContent = "▶ PLAY";
    requestAnimationFrame(loop);
  })
  .catch((err) => {
    $("playBtn").textContent = "Couldn't load images";
    console.error(err);
  });
