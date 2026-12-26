// Genie's show for the message button. It has 6 acts, and each act has 20 pictures.
// GenieButton.tsx plays the acts one after the other, again and again.
import { BRASS, PINK, SIDE, TOP, brassPot, upperGenie } from "./genie.mjs";
import { Pixels } from "./pixels.mjs";

const FRAMES = 20;
const WIDTH = 96 + 2 * SIDE;
const HEIGHT = 150 + TOP;
const MIDDLE = 48 + SIDE;
const OPENING = 126 + TOP; // where the pot is open
const INK = "#2b0a22";

const MEAT = ["#6b2a0e", "#9c4416", "#cf6d22", "#f0a044", "#ffd48a"];
const MANGO = ["#b5480c", "#e07714", "#f9a51f", "#ffcf3f", "#fff09a"];
const IRON = ["#1c2230", "#3a4560", "#5f6e90", "#93a4c6", "#d5e0f5"];

// ---------- What he holds. His hand is in the middle of the picture. ----------

// angle: where the food points, in degrees (-90 is up). bites: how often he has bitten.
function food(kind, angle, size = 1, bites = 0) {
  const p = new Pixels(100);
  const dx = Math.cos((angle * Math.PI) / 180) * size;
  const dy = Math.sin((angle * Math.PI) / 180) * size;
  const ball = (far, radius, ramp) => p.ball(50 + dx * far, 50 + dy * far, radius * size, radius * size, ramp);

  if (kind === "chicken") {
    p.line(50 - dx * 8, 50 - dy * 8, 50 + dx * 8, 50 + dy * 8, "#fff3dc", Math.round(3 * size)); // bone
    p.disc(50 - dx * 9 - dy * 2, 50 - dy * 9 + dx * 2, 3 * size, 3 * size, "#fff3dc");
    p.disc(50 - dx * 9 + dy * 2, 50 - dy * 9 - dx * 2, 3 * size, 3 * size, "#fff3dc");
    ball(10, 5, MEAT);
    if (bites < 2) {
      ball(14, 7, MEAT);
      ball(18, 8.5, MEAT);
    } else { // almost only the bone is left
      p.line(50, 50, 50 + dx * 20, 50 + dy * 20, "#fff3dc", 3);
      p.disc(50 + dx * 21, 50 + dy * 21, 3.5, 3, "#fff3dc");
      return p.outline(INK);
    }
  } else {
    ball(12, 8, MANGO);
    ball(16, 9, MANGO);
    p.leaf(48 + dx * 25, 48 + dy * 25);
  }
  for (let i = 0; i < bites; i++) {
    const x = 50 + dx * 25 - dy * (i * 9 - 3);
    const y = 50 + dy * 25 + dx * (i * 9 - 3);
    p.each(x, y, 8, 8, (a, b) => p.get(a, b) && p.set(a, b, kind === "chicken" ? "#ffe6c0" : "#ffe45c"));
    p.disc(x, y, 6, 6, null);
  }
  return p.outline(INK);
}

function dumbbell() {
  const p = new Pixels(40);
  p.rect(8, 18, 24, 4, IRON[3]);
  for (const x of [6, 28]) {
    p.ball(x + 3, 20, 4, 9, IRON);
    p.ball(x + 3, 20, 3, 6, IRON);
  }
  return p.outline(INK);
}

// ---------- One picture: the pot, the long tail and Genie ----------

// up: 0 = he is inside the pot, 1 = he is out. lean: how far he leans to the side.
function picture({ up = 1, sway = 0, lean = 0, pose = {}, extra }) {
  const top = Math.round((1 - up) * 116) + 10; // where Genie's picture starts
  const p = new Pixels(WIDTH, HEIGHT);
  const bodyBottom = top + 74 + TOP;
  for (let y = OPENING; y > bodyBottom - 12; y--) { // a long tail in waves
    const t = (OPENING - y) / (OPENING - bodyBottom + 12);
    const middle = MIDDLE + Math.sin(t * 6.5 - sway) * 9 * (1 - t) + lean * t;
    const half = 5 + t * t * 9;
    for (let x = Math.round(middle - half); x <= middle + half; x++)
      p.shade(x, y, PINK, 0.8 - Math.abs((x - middle) / half + 0.35) * 0.6);
  }
  p.stamp(upperGenie("idle", sway, pose), Math.round(lean), top);

  // Close to the pot he is thin, so he fits through the opening.
  const thin = new Pixels(WIDTH, HEIGHT);
  for (let y = 0; y < OPENING; y++) {
    const width = Math.min(1, 0.4 + (OPENING - y) / 40);
    for (let x = 0; x < WIDTH; x++) {
      const color = p.get(Math.round(MIDDLE + (x - MIDDLE) / width), y);
      if (color) thin.set(x, y, color);
    }
  }
  thin.outline(INK);
  extra?.(thin);

  const pot = brassPot();
  const all = new Pixels(WIDTH, HEIGHT);
  all.stamp(pot, SIDE, 38 + TOP);
  all.stamp(thin, 0, 0);
  for (let y = 90; y < 112; y++) // the front of the pot covers his tail
    for (let x = 0; x < 96; x++) if (pot.get(x, y)) all.set(x + SIDE, y + 38 + TOP, pot.get(x, y));
  return all;
}

// ---------- The acts. i is the number of the picture, from 0 to 19. ----------

const RISE = [0, 0.14, 0.34, 0.58, 0.82, 1, 1.06, 1.03];

function hello(i) {
  if (i < RISE.length) return { up: RISE[i], sway: (i - 8) * 0.5 };
  const wave = [0, 5, 7, 4, -2, -5][(i - 8) % 6]; // the hand goes from side to side
  return {
    sway: (i - 8) * 0.5,
    lean: -3,
    pose: { right: [87 + wave, 24 + Math.abs(wave) / 3], waving: true, eyes: i % 12 > 9 ? "happy" : "open", mouth: "laugh" },
  };
}

function lift(i) {
  const step = i % 5;
  const y = [54, 40, 25, 17, 32][step]; // up slowly, down fast
  const isTop = step === 2 || step === 3;
  const weight = dumbbell();
  return {
    sway: i * 0.3,
    pose: { left: [11, y], right: [85, y], eyes: isTop ? "shut" : "open", mouth: "teeth", look: [0, -1] },
    extra(p) {
      p.stamp(weight, SIDE + 11 - 20, 10 + TOP + y - 20);
      p.stamp(weight, SIDE + 85 - 20, 10 + TOP + y - 20);
      for (const x of [11, 85]) p.ball(SIDE + x, 10 + TOP + y, 4, 5, PINK); // fingers
    },
  };
}

function eat(kind, i) {
  // 0 = he holds it beside his face, 1 = it is in his mouth
  const near = [0, 0, 0.5, 1, 1, 0.5, 0, 0, 0, 0.5, 1, 1, 0.5, 0, 0, 0, 0, 0, 0, 0][i];
  const bites = i < 4 ? 0 : i < 11 ? 1 : 2;
  const isChewing = (i > 4 && i < 9) || (i > 11 && i < 18);
  const isBiting = near > 0 && !isChewing;
  return {
    sway: i * 0.3,
    pose: {
      right: [82 - near * 13, 54 + near * 10],
      inFront: true,
      holding: food(kind, -90 - near * 45, 1, bites),
      look: [near < 1 ? 1 : 0, 1],
      eyes: isChewing ? "happy" : "open",
      mouth: isChewing ? (i % 2 ? "chew-left" : "chew-right") : isBiting ? "open" : "smile",
    },
  };
}

function tempt(kind, i) {
  const size = 1 + Math.min(1, Math.min(i, 19 - i) / 4) * 0.8; // it comes closer to you
  const swing = Math.sin((i / 20) * Math.PI * 6);
  return {
    sway: i * 0.3,
    lean: -4 * (size - 1),
    pose: {
      right: [82 - swing * 2, 60],
      inFront: true,
      holding: food(kind, -80 + swing * 14, size),
      eyes: i > 7 && i < 13 ? "wink" : "open",
      mouth: "laugh",
    },
    extra(p) { // it shines
      for (const [x, y, start] of [[121, 26, 4], [84, 22, 9], [120, 62, 13]]) {
        if (i < start || i > start + 3) continue;
        p.rect(x - 4, y - 1, 9, 3, BRASS[2]);
        p.rect(x - 1, y - 4, 3, 9, BRASS[2]);
        p.rect(x - 1, y - 1, 3, 3, "#ffffff");
      }
    },
  };
}

function dance(i) {
  const turn = (i / 10) * Math.PI * 2;
  const wave = Math.sin(turn) * 14;
  return {
    sway: turn,
    lean: Math.sin(turn) * 8,
    pose: { left: [14, 50 + wave], right: [82, 50 - wave], eyes: "happy", mouth: "laugh" },
  };
}

function rest(i) {
  return { up: i < 7 ? RISE[6 - i] : 0, sway: -i * 0.5 };
}

// All acts under each other, one row for each act. kind: "chicken" or "mango".
export function genieShow(kind) {
  const acts = [hello, lift, (i) => eat(kind, i), (i) => tempt(kind, i), dance, rest];
  const all = new Pixels(WIDTH * FRAMES, HEIGHT * acts.length);
  acts.forEach((act, row) => {
    for (let i = 0; i < FRAMES; i++) all.stamp(picture(act(i)), i * WIDTH, row * HEIGHT);
  });
  return all;
}
