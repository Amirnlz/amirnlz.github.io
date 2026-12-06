/**
 * Pixel construction site. Sky follows the visitor's local clock.
 *
 * Performance model: everything that changes slowly is drawn into an offscreen
 * layer and rebuilt at most once per minute (sky, sun, moon, hills, ground,
 * static props, night lighting). Finished wall rows live in their own layer.
 * People are pre-rendered sprites. A frame is a few dozen draw calls.
 *
 * Preview a time of day with ?hour=21.5
 */
(() => {
  "use strict";

  const W = 320;
  const H = 180;
  const GROUND = 156;
  const canvas = document.getElementById("scene");
  if (!canvas) return;
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.imageSmoothingEnabled = false;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- helpers ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mixRGB = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
  const css = (c) => "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
  const R = Math.round;

  function layer(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    return { c, g };
  }
  const box = (g, x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(R(x), R(y), w, h);
  };
  function disc(g, cx, cy, r, color) {
    g.fillStyle = color;
    cx = R(cx);
    cy = R(cy);
    for (let dy = -r; dy < r; dy++) {
      const hw = R(Math.sqrt(r * r - (dy + 0.5) * (dy + 0.5)));
      g.fillRect(cx - hw, cy + dy, hw * 2, 1);
    }
  }

  /* ---------- time of day ---------- */
  const SKY = {
    night: ["#0f0b24", "#161033", "#1f1745", "#2a2058", "#352a6b", "#443580"],
    dawn: ["#3b3a7a", "#5b4b9a", "#8a5fa0", "#c9709a", "#f09a7a", "#ffc27a"],
    day: ["#2f7fd1", "#4a97e0", "#6aaee9", "#8cc4f0", "#b4dbf5", "#d8ecf7"],
    dusk: ["#2a2058", "#4a2f7a", "#8a3f86", "#c8506e", "#f07a4f", "#ffb25a"],
  };
  Object.keys(SKY).forEach((k) => {
    SKY[k] = SKY[k].map(hex);
  });
  const KEYS = [
    [0, "night"],
    [5, "night"],
    [6.5, "dawn"],
    [8, "day"],
    [17, "day"],
    [18.5, "dusk"],
    [20, "night"],
    [24, "night"],
  ];
  function skyAt(h) {
    for (let i = 0; i < KEYS.length - 1; i++) {
      const [h0, k0] = KEYS[i];
      const [h1, k1] = KEYS[i + 1];
      if (h >= h0 && h <= h1) {
        const f = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
        return SKY[k0].map((c, j) => mixRGB(c, SKY[k1][j], f));
      }
    }
    return SKY.night;
  }
  function nightAt(h) {
    if (h < 5 || h >= 20.5) return 1;
    if (h < 7) return (7 - h) / 2;
    if (h < 18.5) return 0;
    return (h - 18.5) / 2;
  }
  const COL = {
    hillFar: [hex("#5b9a8f"), hex("#2a2058")],
    hillNear: [hex("#3f7d5a"), hex("#1a1438")],
    grassTop: [hex("#8be28f"), hex("#3f8a5a")],
    grass: [hex("#5fb36a"), hex("#2f6a4a")],
    dirt: [hex("#7a4b2a"), hex("#3d2616")],
    speckD: [hex("#5a371e"), hex("#2a1a0f")],
    speckL: [hex("#9a6a40"), hex("#4d3220")],
  };
  const col = (k, n) => css(mixRGB(COL[k][0], COL[k][1], n));

  const forcedParam = parseFloat(new URLSearchParams(location.search).get("hour"));
  const forced = isFinite(forcedParam) && forcedParam >= 0 && forcedParam < 24 ? forcedParam : null;
  function hourNow() {
    if (forced !== null) return forced;
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  }
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return "";
    }
  })();
  const clockEl = document.getElementById("clock");
  function setCaption(h) {
    if (!clockEl) return;
    const hh = Math.floor(h);
    const mm = Math.floor((h % 1) * 60);
    let phase = "Night shift";
    if (h >= 5 && h < 7.5) phase = "Sunrise";
    else if (h >= 7.5 && h < 17.5) phase = "Day shift";
    else if (h >= 17.5 && h < 20) phase = "Sunset";
    const pad = (v) => String(v).padStart(2, "0");
    const where = forced !== null ? " (preview)" : tz ? " in " + tz : "";
    clockEl.textContent = "Local time " + pad(hh) + ":" + pad(mm) + where + ". " + phase + ".";
  }

  /* ---------- static scenery data ---------- */
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const STARS = Array.from({ length: 30 }, () => ({
    x: Math.floor(rnd() * W),
    y: Math.floor(rnd() * 80),
  }));
  const SPECK = Array.from({ length: 60 }, () => ({
    x: Math.floor(rnd() * W),
    y: GROUND + 5 + Math.floor(rnd() * (H - GROUND - 6)),
    light: rnd() > 0.5,
  }));
  const CLOUDS = [
    { x: 30, y: 18, v: 3 },
    { x: 170, y: 40, v: 2 },
    { x: 260, y: 12, v: 4 },
  ];
  const HILL_FAR = [];
  const HILL_NEAR = [];
  for (let x = 0; x < W; x++) {
    HILL_FAR.push(R(38 + 8 * Math.sin(x / 41) + 4 * Math.sin(x / 15)));
    HILL_NEAR.push(R(20 + 6 * Math.sin(x / 29) + 3 * Math.sin(x / 11)));
  }

  /* ---------- site layout ---------- */
  const WX = 150; // wall left edge
  const WW = 48; // wall width
  const ROW_H = 6;
  const ROWS = 9;
  const RT = 4.8; // seconds per row
  const BUILD = ROWS * RT;
  const HOLD = 4;
  const DESC = 3;
  const FADE = 1.2;
  const CYC = BUILD + HOLD + DESC + FADE;
  const HY = GROUND - 34; // hammer platform height
  const LAMP_X = 124;
  const LAMP_Y = GROUND - 46;
  const LIFT_X = 200;
  const WALL_TOP = GROUND - ROWS * ROW_H;

  /* ---------- sprites ---------- */
  const BRICK = layer(9, 5);
  box(BRICK.g, 0, 0, 9, 5, "#e4572e");
  box(BRICK.g, 0, 0, 9, 1, "#ff8c61");
  box(BRICK.g, 0, 4, 9, 1, "#a63a1c");
  box(BRICK.g, 4, 1, 1, 3, "#a63a1c");
  const brick = (x, y) => ctx.drawImage(BRICK.c, R(x), R(y));

  const HEAD = [
    "...YYYYY...",
    "..YYYYYYY..",
    ".YYYYYYYYY.",
    ".OOOOOOOOO.",
    "..SSSSSSS..",
    "..SKSSSKS..",
    "..SSSSSSS..",
  ];
  const TORSO = ["...BBBBB...", "..BBBBBBB..", "..BBBBBBB..", "..BBBBBBB.."];
  const LEGS = {
    stand: ["..PPP.PPP..", "..PPP.PPP..", "..KKK.KKK.."],
    w1: ["..PPP.PPP..", "...PP.PPP..", "...KK.KKK.."],
    w2: ["..PPP.PPP..", "..PPP..PP..", "..KKK..KK.."],
  };
  const CLIP = [[10, 9, "S"]];
  for (let dy = 6; dy <= 11; dy++) {
    for (let dx = 11; dx <= 14; dx++) CLIP.push([dx, dy, dy === 7 || dy === 9 ? "L" : "C"]);
  }
  const POSES = {
    down: [
      [9, 8, "B"],
      [9, 9, "B"],
      [9, 10, "B"],
      [9, 11, "S"],
    ],
    carry: [
      [9, 8, "B"],
      [10, 9, "B"],
      [11, 9, "S"],
    ],
    fwd: [
      [9, 8, "B"],
      [10, 9, "B"],
      [11, 9, "S"],
      [12, 9, "M"],
      [13, 9, "M"],
      [14, 9, "M"],
    ],
    fwdlow: [
      [9, 8, "B"],
      [10, 10, "B"],
      [11, 11, "S"],
      [12, 11, "M"],
      [13, 11, "M"],
      [14, 11, "M"],
    ],
    up: [
      [9, 8, "B"],
      [10, 7, "B"],
      [10, 6, "B"],
      [10, 5, "S"],
    ],
    hup: [
      [9, 8, "B"],
      [10, 7, "B"],
      [10, 6, "B"],
      [10, 5, "S"],
      [10, 4, "W"],
      [10, 3, "W"],
      [9, 2, "M"],
      [10, 2, "M"],
      [11, 2, "M"],
    ],
    hdown: [
      [9, 8, "B"],
      [10, 9, "B"],
      [11, 9, "S"],
      [12, 9, "W"],
      [13, 9, "W"],
      [14, 8, "M"],
      [14, 9, "M"],
      [14, 10, "M"],
    ],
    clip: [[9, 8, "B"]].concat(CLIP),
  };
  const EXTRA = { M: "#cfd8e3", W: "#8a5a34", C: "#fff1d0", L: "#8d82b8", K: "#1d1b2f" };
  const mk = (Y, O, B, P, S) => Object.assign({ Y, O, B, P, S }, EXTRA);
  const CREW = {
    carrier: mk("#ffb703", "#c98400", "#3a86ff", "#5c4d7d", "#f4b183"),
    layer: mk("#ff7b00", "#b85400", "#2ec4b6", "#3d405b", "#8d5524"),
    hammerer: mk("#e8e8e8", "#a7a7a7", "#9b5de5", "#2b2d42", "#ffdbac"),
    foreman: mk("#ffffff", "#b5b5b5", "#ff9f1c", "#3d405b", "#c68642"),
  };
  const SPRITE_PAD = 5; // room for mirrored arms and tools
  const sprites = new Map();
  function sprite(who, flip, pose, legs) {
    const key = who + (flip ? "<" : ">") + pose + legs;
    let s = sprites.get(key);
    if (!s) {
      s = layer(24, 14);
      const pal = CREW[who];
      const put = (dx, dy, k) => {
        s.g.fillStyle = pal[k];
        s.g.fillRect(SPRITE_PAD + (flip ? 10 - dx : dx), dy, 1, 1);
      };
      HEAD.concat(TORSO, LEGS[legs]).forEach((row, r) => {
        for (let c = 0; c < row.length; c++) if (row[c] !== ".") put(c, r, row[c]);
      });
      POSES[pose].forEach(([dx, dy, k]) => put(dx, dy, k));
      sprites.set(key, s);
    }
    return s.c;
  }
  const person = (x, y, who, flip, pose, legs) =>
    ctx.drawImage(sprite(who, flip, pose, legs || "stand"), R(x) - SPRITE_PAD, R(y));

  /* ---------- cached layers ---------- */
  const sky = layer(W, H);
  const light = layer(W, H);
  const wall = layer(WW, ROWS * ROW_H);
  let skyKey = -1;
  let wallRows = -1;
  let cloudColor = "#fff";
  let cloudAlpha = 1;

  function piece(g, x, y, w, k) {
    box(g, x, y, w, ROW_H, k % 2 ? "#d94f28" : "#e4572e");
    box(g, x, y, w, 1, "#ff8c61");
    box(g, x, y + ROW_H - 1, w, 1, "#a63a1c");
    box(g, x + w - 1, y, 1, ROW_H, "#a63a1c");
  }
  function rowPieces(g, ox, oy, r, count) {
    const odd = r % 2;
    const xs = odd ? [0, 6, 18, 30, 42] : [0, 12, 24, 36];
    const ws = odd ? [6, 12, 12, 12, 6] : [12, 12, 12, 12];
    for (let k = 0; k < Math.min(count, xs.length); k++) piece(g, ox + xs[k], oy, ws[k], k);
  }
  function buildWall(rows) {
    wall.g.clearRect(0, 0, WW, ROWS * ROW_H);
    for (let r = 0; r < rows; r++) rowPieces(wall.g, 0, (ROWS - 1 - r) * ROW_H, r, 9);
  }

  function buildSky(h, n) {
    const g = sky.g;
    const bands = skyAt(h);
    const bh = Math.ceil(GROUND / 6);
    bands.forEach((c, i) => box(g, 0, i * bh, W, bh, css(c)));

    if (n > 0) {
      g.fillStyle = "#fff1d0";
      g.globalAlpha = n * 0.85;
      STARS.forEach((s) => g.fillRect(s.x, s.y, 1, 1));
      g.globalAlpha = 1;
    }
    const p = (h - 6) / 13; // sun: 06:00 to 19:00
    if (p >= 0 && p <= 1) {
      const e = Math.sin(Math.PI * p);
      const x = 24 + p * 272;
      const y = GROUND + 8 - e * (GROUND - 32);
      g.globalAlpha = 0.18;
      disc(g, x, y, 12, "#ffe27a");
      g.globalAlpha = 1;
      disc(g, x, y, 8, css(mixRGB(hex("#ff8c42"), hex("#ffe27a"), clamp(e * 2.2, 0, 1))));
    }
    const q = ((h - 18 + 24) % 24) / 13; // moon: 18:00 to 07:00
    if (q <= 1) {
      const e = Math.sin(Math.PI * q);
      const x = 24 + q * 272;
      const y = GROUND + 8 - e * (GROUND - 32);
      disc(g, x, y, 7, "#fff1d0");
      box(g, x - 3, y - 3, 2, 2, "#e6d3a8");
      box(g, x + 2, y + 1, 3, 2, "#e6d3a8");
      box(g, x - 4, y + 3, 2, 1, "#e6d3a8");
    }
    cloudColor = css(mixRGB([255, 255, 255], bands[4], clamp(n * 0.8, 0, 1)));
    cloudAlpha = lerp(0.95, 0.22, n);

    g.fillStyle = col("hillFar", n);
    for (let x = 0; x < W; x++) g.fillRect(x, GROUND - HILL_FAR[x], 1, HILL_FAR[x]);
    g.fillStyle = col("hillNear", n);
    for (let x = 0; x < W; x++) g.fillRect(x, GROUND - HILL_NEAR[x], 1, HILL_NEAR[x]);
    box(g, 0, GROUND, W, 1, col("grassTop", n));
    box(g, 0, GROUND + 1, W, 3, col("grass", n));
    box(g, 0, GROUND + 4, W, H - GROUND - 4, col("dirt", n));
    SPECK.forEach((s) => box(g, s.x, s.y, 2, 1, col(s.light ? "speckL" : "speckD", n)));

    // brick pile and cone
    [
      [14, 0],
      [24, 0],
      [34, 0],
      [19, 1],
      [29, 1],
      [24, 2],
    ].forEach(([x, r]) => g.drawImage(BRICK.c, x, GROUND - 5 * (r + 1)));
    [
      [3, 2],
      [2, 4],
      [1, 6],
      [0, 8],
    ].forEach(([o, w], i) =>
      box(g, 6 + o, GROUND - 9 + i * 2, w, 2, i === 1 ? "#fff1d0" : "#ff7b00"),
    );
    box(g, 5, GROUND - 1, 10, 1, "#ff7b00");

    // hammer platform and plank
    box(g, 56, HY, 2, GROUND - HY, "#8a5a34");
    box(g, 104, HY, 2, GROUND - HY, "#8a5a34");
    box(g, 54, HY, 54, 2, "#a9743f");
    box(g, 54, HY + 2, 54, 1, "#6b4226");
    box(g, 88, HY - 28, 4, 28, "#8a5a34");
    box(g, 78, 116, 24, 3, "#b07a45");
    box(g, 79, 117, 1, 1, "#6b7280");
    box(g, 100, 117, 1, 1, "#6b7280");

    // crane: tower, jib, cab, counterweight
    const TX = 288;
    for (let y = 58; y < GROUND; y += 4) {
      box(g, TX, y, 4, 4, "#ffb703");
      box(g, TX, y, 4, 1, "#b57f00");
      box(g, TX + ((y / 4) % 2 ? 0 : 3), y, 1, 4, "#b57f00");
    }
    box(g, 112, 54, 194, 3, "#ffb703");
    for (let x = 114; x < 304; x += 6) box(g, x, 56, 2, 1, "#b57f00");
    box(g, 282, 59, 12, 9, "#cfd8e3");
    box(g, 284, 61, 5, 4, "#7fc8ff");
    box(g, 285, 62, 2, 2, "#f4b183");
    box(g, 296, 57, 10, 7, "#6b7280");

    // floodlight pole
    box(g, LAMP_X, LAMP_Y + 3, 2, 43, "#6b7280");
    box(g, LAMP_X - 2, LAMP_Y, 7, 3, "#cfd8e3");
  }

  function buildLight(n) {
    const g = light.g;
    g.clearRect(0, 0, W, H);
    if (n <= 0.02) return;
    g.fillStyle = "rgba(12,8,36," + (0.3 * n).toFixed(3) + ")";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#ffd98a";
    g.globalAlpha = 0.13 * n;
    for (let y = LAMP_Y + 3; y < GROUND; y++) {
      const f = (y - LAMP_Y) / (GROUND - LAMP_Y);
      g.fillRect(R(LAMP_X + 3 + f * 12), y, R(f * 96), 1);
    }
    g.globalAlpha = 1;
    box(g, LAMP_X + 1, LAMP_Y + 3, 3, 1, "#fff3b0");
  }

  function refreshTime(h) {
    const key = Math.floor(h * 60);
    if (key === skyKey) return;
    skyKey = key;
    const n = nightAt(h);
    buildSky(h, n);
    buildLight(n);
    setCaption(h);
  }

  /* ---------- crane (moving parts) ---------- */
  function palletLoad(tx, hy) {
    box(ctx, tx - 10, hy + 9, 20, 2, "#8a5a34");
    brick(R(tx) - 9, R(hy) + 4);
    brick(R(tx), R(hy) + 4);
  }
  function drawCrane(T, topY) {
    const p = T % 16;
    const high = 76;
    const lowP = GROUND - 11;
    const lowW = topY - 11;
    let tx = 262;
    let hy;
    if (p < 1.5) hy = lowP;
    else if (p < 3.5) hy = lerp(lowP, high, ease((p - 1.5) / 2));
    else if (p < 7) {
      tx = lerp(262, 174, ease((p - 3.5) / 3.5));
      hy = high;
    } else if (p < 9) {
      tx = 174;
      hy = lerp(high, lowW, ease((p - 7) / 2));
    } else if (p < 10.5) {
      tx = 174;
      hy = lowW;
    } else if (p < 12) {
      tx = 174;
      hy = lerp(lowW, high, ease((p - 10.5) / 1.5));
    } else if (p < 15) {
      tx = lerp(174, 262, ease((p - 12) / 3));
      hy = high;
    } else hy = lerp(high, lowP, ease(p - 15));
    if (p >= 3.5) palletLoad(262, lowP); // next pallet waits on the ground
    box(ctx, tx - 3, 57, 6, 3, "#6b7280");
    box(ctx, tx, 60, 1, hy - 60, "#cfd8e3");
    box(ctx, tx - 1, hy, 3, 2, "#cfd8e3");
    if (p < 9.6) palletLoad(tx, hy);
  }

  /* ---------- one frame ---------- */
  let smoothTop = GROUND;
  function render(T, dt) {
    refreshTime(hourNow());
    ctx.drawImage(sky.c, 0, 0);

    ctx.globalAlpha = cloudAlpha;
    CLOUDS.forEach((c) => {
      const x = ((c.x + (reduceMotion ? 0 : T * c.v)) % (W + 40)) - 20;
      box(ctx, x + 6, c.y, 16, 2, cloudColor);
      box(ctx, x, c.y + 2, 28, 2, cloudColor);
      box(ctx, x + 2, c.y + 4, 24, 2, cloudColor);
    });
    ctx.globalAlpha = 1;

    // build cycle
    const t = T % CYC;
    let rowsDone;
    let fracT;
    let smoothF;
    let fade = 1;
    if (t < BUILD) {
      rowsDone = Math.floor(t / RT);
      fracT = t - rowsDone * RT;
      smoothF = rowsDone + (fracT > 4 ? ease((fracT - 4) / 0.8) : 0);
    } else {
      rowsDone = ROWS;
      fracT = 0;
      smoothF = ROWS;
    }
    let ypl = Math.min(GROUND, GROUND - (smoothF + 1) * ROW_H + 5);
    if (t >= BUILD + HOLD && t < BUILD + HOLD + DESC) {
      ypl = lerp(GROUND - (ROWS + 1) * ROW_H + 5, GROUND, ease((t - BUILD - HOLD) / DESC));
    } else if (t >= BUILD + HOLD + DESC) {
      ypl = GROUND;
      fade = 1 - (t - BUILD - HOLD - DESC) / FADE;
    }
    smoothTop += (GROUND - smoothF * ROW_H - smoothTop) * Math.min(1, dt * 4);

    drawCrane(T, smoothTop);

    // wall
    if (rowsDone !== wallRows) {
      wallRows = rowsDone;
      buildWall(rowsDone);
    }
    ctx.globalAlpha = clamp(fade, 0, 1);
    ctx.drawImage(wall.c, WX, WALL_TOP);
    if (rowsDone < ROWS) {
      const per = rowsDone % 2 ? 5 : 4;
      const count = clamp(Math.floor((fracT - 0.3) / (3.5 / per)) + 1, 0, per);
      rowPieces(ctx, WX, GROUND - (rowsDone + 1) * ROW_H, rowsDone, count);
    } else {
      box(ctx, WX + 44, WALL_TOP - 14, 1, 14, "#fff1d0");
      box(ctx, WX + 45, WALL_TOP - 14, 8, 5, "#ffb703");
    }
    ctx.globalAlpha = 1;

    // bricklayer's lift
    if (ypl < GROUND - 3) {
      box(ctx, LIFT_X + 1, ypl, 2, GROUND - ypl, "#9aa3b5");
      box(ctx, LIFT_X + 16, ypl, 2, GROUND - ypl, "#9aa3b5");
      for (let y = R(ypl) + 6; y < GROUND; y += 8) box(ctx, LIFT_X + 3, y, 13, 1, "#6b7280");
      box(ctx, LIFT_X + 17, ypl - 8, 1, 8, "#ffb703");
      box(ctx, LIFT_X + 6, ypl - 8, 12, 1, "#ffb703");
    }
    box(ctx, LIFT_X, ypl, 19, 2, "#a9743f");

    // carrier: pile to wall and back
    const q = T % 4.8;
    const X0 = 46;
    const X1 = WX - 18;
    const step = Math.floor(T / 0.18) % 2 ? "w1" : "w2";
    let cx;
    let flip;
    let pose = "down";
    let legs = "stand";
    let held = false;
    if (q < 0.7) {
      cx = X0;
      flip = true;
      held = q > 0.4;
      pose = held ? "carry" : "down";
    } else if (q < 2.4) {
      cx = lerp(X0, X1, (q - 0.7) / 1.7);
      flip = false;
      held = true;
      pose = "carry";
      legs = step;
    } else if (q < 3.1) {
      cx = X1;
      flip = false;
      held = q < 2.8;
      pose = held ? "carry" : "down";
    } else {
      cx = lerp(X1, X0, (q - 3.1) / 1.7);
      flip = true;
      legs = step;
    }
    person(cx, GROUND - 14, "carrier", flip, pose, legs);
    if (held) brick(flip ? cx - 7 : cx + 9, GROUND - 7);

    // foreman
    const bob = Math.floor(T / 0.8) % 4 === 0 ? 1 : 0;
    let fpose = "clip";
    if (t >= BUILD && t < BUILD + HOLD + DESC) fpose = Math.floor(T / 0.4) % 2 ? "up" : "down";
    person(236, GROUND - 14 - bob, "foreman", true, fpose);

    // hammering
    const hp = T % 0.9;
    person(66, HY - 14, "hammerer", false, hp < 0.45 ? "hup" : "hdown");
    if (hp >= 0.45 && hp < 0.6) {
      box(ctx, 81, 114, 2, 2, "#ffd23f");
      box(ctx, 84, 113, 1, 1, "#ffd23f");
    }

    // bricklayer
    let lpose = "down";
    if (t < BUILD) {
      if (fracT >= 0.3 && fracT < 3.8) lpose = Math.floor(T / 0.5) % 2 ? "fwd" : "fwdlow";
    } else if (t < BUILD + HOLD) {
      lpose = Math.floor(T / 0.4) % 2 ? "up" : "down";
    }
    person(LIFT_X + 3, ypl - 14, "layer", true, lpose);

    ctx.drawImage(light.c, 0, 0);
  }

  /* ---------- loop ---------- */
  let visible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
    }).observe(canvas);
  }

  if (reduceMotion) {
    const still = () => render(22, 0);
    still();
    setInterval(still, 30000);
    document.addEventListener("visibilitychange", still);
  } else {
    let last = 0;
    const frame = (now) => {
      requestAnimationFrame(frame);
      if (!visible || now - last < 33) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      render(now / 1000, dt);
    };
    requestAnimationFrame(frame);
  }
})();
