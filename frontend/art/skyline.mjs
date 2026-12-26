// The background of the home page: an Indian city at sunset. There is no pink and there are
// no outlines here, so Genie and the dish stand out in front of it.
// It is 640 pixels wide and fits together with itself, so it can repeat on wide screens.
import { Pixels, random } from "./pixels.mjs";

const WIDTH = 640;
const HEIGHT = 170;
const GROUND = HEIGHT - 16;
const FAR = "#ffa347";
const MIDDLE = "#ee7b3c";
const NEAR = "#0f6470";
const NEAR_DARK = "#0a4c57";
const LIGHT = "#ffe08a";

export function skyline() {
  const p = new Pixels(WIDTH, HEIGHT);
  const next = random(7);

  row(p, next, { color: FAR, low: 62, high: 104, wide: 38 });
  temple(p, 70, FAR);
  dome(p, 470, FAR);

  row(p, next, { color: MIDDLE, low: 34, high: 66, wide: 32, window: "#ffb95e" });
  for (const x of [12, 604]) palm(p, x, MIDDLE);

  for (let x = 0; x < WIDTH; x += 80) stall(p, x, next);
  lights(p);

  p.rect(0, GROUND, WIDTH, 16, NEAR_DARK);
  p.rect(0, GROUND, WIDTH, 2, "#2b8c93");
  for (let x = 6; x < WIDTH; x += 32) p.rect(x, GROUND + 8, 16, 2, LIGHT);

  for (const [x, y] of [[26, 34], [598, 22], [560, 50]]) kite(p, x, y);
  return p;
}

// Houses next to each other, with a water tank on some roofs.
function row(p, next, { color, low, high, wide, window }) {
  for (let x = 0; x < WIDTH; x += wide) {
    const w = Math.min(wide - Math.floor(next() * 8), WIDTH - x);
    const top = GROUND - low - Math.floor(next() * (high - low));
    p.rect(x, top, w, GROUND - top, color);
    if (next() < 0.5) {
      p.rect(x + 5, top - 8, 10, 6, color);
      p.rect(x + 6, top - 2, 1, 2, color);
      p.rect(x + 13, top - 2, 1, 2, color);
    }
    if (!window) continue;
    for (let wy = top + 6; wy < GROUND - 26; wy += 9)
      for (let wx = x + 5; wx < x + w - 5; wx += 7) if (next() < 0.55) p.rect(wx, wy, 3, 4, window);
  }
}

// A temple tower: every floor is a bit smaller.
function temple(p, x, color) {
  for (let level = 0; level < 11; level++)
    p.rect(x + level * 3, GROUND - 60 - level * 8, 72 - level * 6, 9, color);
  p.rect(x + 34, GROUND - 156, 4, 10, color);
}

function dome(p, x, color) {
  p.rect(x, GROUND - 100, 60, 100, color);
  p.disc(x + 30, GROUND - 102, 26, 24, color);
  p.rect(x + 29, GROUND - 138, 2, 14, color);
  for (const side of [-8, 62]) {
    p.rect(x + side, GROUND - 116, 6, 116, color);
    p.disc(x + side + 3, GROUND - 117, 5, 6, color);
  }
}

function palm(p, x, color) {
  p.rect(x + 9, GROUND - 78, 3, 78, color);
  for (const [dx, dy] of [[-14, 6], [-11, -5], [0, -11], [11, -5], [14, 6]])
    p.line(x + 10, GROUND - 78, x + 10 + dx, GROUND - 78 + dy, color, 3);
}

// A small food stall with a striped roof and a warm light inside.
function stall(p, x, next) {
  const w = 50 + Math.floor(next() * 14);
  p.rect(x, GROUND - 26, w, 26, NEAR);
  p.rect(x + 5, GROUND - 17, w - 10, 9, "#ffc24d");
  for (let i = x + 9; i < x + w - 12; i += 11) {
    p.disc(i + 3, GROUND - 10, 4, 3, NEAR_DARK); // pots
    p.rect(i, GROUND - 14, 7, 1, NEAR_DARK);
  }
  for (let i = 0; i * 6 < w + 4; i++) p.rect(x - 2 + i * 6, GROUND - 30, 6, 9, i % 2 ? "#e9fbf4" : "#1c9ca3");
}

// Bulbs on a rope that hangs between the stalls.
function lights(p) {
  for (let x = 0; x < WIDTH; x++) {
    const y = GROUND - 46 + Math.round(Math.sin(((x % 80) / 80) * Math.PI) * 9);
    p.set(x, y, NEAR_DARK);
    if (x % 10 === 5) p.rect(x - 1, y + 1, 3, 3, "#fff3bf");
  }
  for (let x = 0; x < WIDTH; x += 80) p.rect(x, GROUND - 47, 2, 47, NEAR_DARK);
}

function kite(p, x, y) {
  p.poly([[x, y - 9], [x + 8, y], [x, y + 9], [x - 8, y]], "#1c9ca3");
  p.poly([[x, y - 9], [x + 8, y], [x, y]], "#8fe6dc");
  for (let i = 0; i < 16; i++) p.set(x + Math.round(Math.sin(i / 2) * 2), y + 10 + i, NEAR);
}

// The evening sun. It stands behind Genie.
export function sun() {
  const p = new Pixels(130, 130);
  p.disc(65, 65, 64, 64, "#ffdb6e");
  p.disc(65, 65, 56, 56, "#ffeba3");
  return p;
}
