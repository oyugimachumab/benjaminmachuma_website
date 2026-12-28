// ===== The 5 courses =====
// The course is 800 x 800. The hedge border takes up the edges, so the
// playable grass is roughly x: 75 → 729 and y: 75 → 715.
//
// What you can put in a level:
//   tee      where the ball starts            { x, y }
//   hole     the cup                          { x, y }
//   hedges   LOW square hedges (stump tiles)  { x, y, w, h }      → chip over them!
//   bushes   TALL round bushes                { x, y, r }         → always bounce
//   movers   bushes that slide back and forth { x, y, r, dx, dy, speed, phase }
//   water    ponds (+1 stroke, back you go)   { x, y, rx, ry }
//   sand     sand traps (slow the ball)       { x, y, rx, ry }
//   jumps    jump pads (launch into the air)  { x, y }
//   boosts   speed arrows                     { x, y, angle }  (angle in degrees, 0 = right, 90 = down)
//   coins    collect them all for a star      { x, y }

const LEVELS = [
  {
    name: "First Swing",
    par: 3,
    tip: "Drag back anywhere and let go to shoot. Pull farther for more power!",
    tee: { x: 650, y: 640 },
    hole: { x: 175, y: 170 },
    hedges: [],
    bushes: [
      { x: 410, y: 400, r: 30 },
      { x: 300, y: 260, r: 26 },
      { x: 540, y: 520, r: 26 }
    ],
    movers: [],
    water: [],
    sand: [],
    jumps: [],
    boosts: [],
    coins: [{ x: 160, y: 620 }, { x: 640, y: 170 }]
  },

  {
    name: "Hedge Hop",
    par: 3,
    tip: "Pull into the ORANGE zone to chip the ball over low square hedges!",
    tee: { x: 150, y: 630 },
    hole: { x: 650, y: 165 },
    hedges: [
      { x: 75, y: 460, w: 490, h: 49 },
      { x: 240, y: 272, w: 489, h: 49 }
    ],
    bushes: [
      { x: 420, y: 390, r: 28 },
      { x: 440, y: 165, r: 30 },
      { x: 560, y: 620, r: 24 }
    ],
    movers: [],
    water: [],
    sand: [],
    jumps: [],
    boosts: [],
    coins: [{ x: 690, y: 680 }, { x: 115, y: 395 }, { x: 115, y: 115 }]
  },

  {
    name: "Splash Zone",
    par: 3,
    tip: "Ponds cost you a stroke. Sand slows you right down. Chip over the water!",
    tee: { x: 130, y: 650 },
    hole: { x: 655, y: 150 },
    hedges: [],
    bushes: [
      { x: 200, y: 320, r: 28 },
      { x: 610, y: 590, r: 28 },
      { x: 330, y: 650, r: 22 }
    ],
    movers: [],
    water: [{ x: 400, y: 410, rx: 165, ry: 115 }],
    sand: [
      { x: 545, y: 150, rx: 40, ry: 60 },
      { x: 660, y: 265, rx: 62, ry: 34 }
    ],
    jumps: [],
    boosts: [],
    coins: [{ x: 400, y: 255 }, { x: 400, y: 565 }, { x: 120, y: 120 }]
  },

  {
    name: "Moving Garden",
    par: 3,
    tip: "Time your shot between the moving bushes. Roll over a jump pad to fly over anything!",
    tee: { x: 400, y: 665 },
    hole: { x: 400, y: 140 },
    hedges: [
      { x: 75, y: 395, w: 270, h: 46 },
      { x: 459, y: 395, w: 270, h: 46 }
    ],
    bushes: [
      { x: 250, y: 150, r: 26 },
      { x: 550, y: 150, r: 26 },
      { x: 400, y: 345, r: 26 }
    ],
    movers: [
      { x: 400, y: 545, r: 28, dx: 240, dy: 0, speed: 1.3, phase: 0 },
      { x: 400, y: 280, r: 28, dx: 240, dy: 0, speed: 1.8, phase: 1.6 }
    ],
    water: [],
    sand: [],
    jumps: [{ x: 160, y: 520 }, { x: 640, y: 520 }],
    boosts: [],
    coins: [{ x: 115, y: 240 }, { x: 690, y: 240 }, { x: 402, y: 418 }]
  },

  {
    name: "The Gauntlet",
    par: 4,
    tip: "Everything at once! Arrow pads speed you up, and jump pads fly over tall bushes.",
    tee: { x: 660, y: 660 },
    hole: { x: 150, y: 150 },
    hedges: [
      { x: 75, y: 300, w: 230, h: 46 }
    ],
    bushes: [
      // a wall of tall bushes down the middle
      { x: 420, y: 105, r: 29 },
      { x: 420, y: 165, r: 29 },
      { x: 420, y: 225, r: 29 },
      { x: 420, y: 285, r: 29 },
      { x: 420, y: 345, r: 29 },
      { x: 420, y: 405, r: 29 },
      { x: 600, y: 420, r: 26 },
      { x: 520, y: 640, r: 22 }
    ],
    movers: [
      { x: 250, y: 487, r: 24, dx: 120, dy: 0, speed: 1.6, phase: 0 }
    ],
    water: [{ x: 235, y: 618, rx: 135, ry: 72 }],
    sand: [
      { x: 255, y: 140, rx: 45, ry: 62 },
      { x: 160, y: 240, rx: 60, ry: 30 }
    ],
    jumps: [{ x: 570, y: 190 }],
    boosts: [{ x: 545, y: 505, angle: 180 }],
    coins: [{ x: 690, y: 115 }, { x: 110, y: 685 }, { x: 350, y: 120 }]
  }
];
