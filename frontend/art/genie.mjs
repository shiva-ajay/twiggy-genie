// Genie: his body, his face and his brass pot. genieShow.mjs makes him perform.
import { Pixels } from "./pixels.mjs";

export const PINK = ["#6d0f45", "#a3195f", "#d42f7c", "#f35c9c", "#ff9cc4"];
// Genie lives in a brass cooking pot instead of a lamp.
export const BRASS = ["#7a4208", "#b56d0c", "#e39d1c", "#ffcb3d", "#fff0a0"];
export const TEAL = ["#0c4a52", "#12707a", "#1c9ca3", "#4fcdc8", "#b2f5e6"];

// Free space beside and above Genie, for raised hands and for what he holds.
export const SIDE = 16;
export const TOP = 14;

class RoomyPixels extends Pixels {
  set(x, y, color) {
    super.set(x + SIDE, y + TOP, color);
  }
}

// side: -1 = left, 1 = right. The arm bends a little on its way to the hand.
function arm(p, side, [x, y]) {
  const shoulder = 48 + side * 17;
  const isRaised = Math.abs(y - 59) > Math.abs(x - shoulder);
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const elbow = isRaised ? side * Math.sin(t * Math.PI) * 6 : 0;
    p.ball(shoulder + (x - shoulder) * t + elbow, 59 + Math.sin(t * 3) * 5 + (y - 59) * t, 5, 5, PINK);
  }
  if (!isRaised) { // bracelet
    p.rect(x - side * 5 - 2, y - 2, 4, 9, BRASS[2]);
    p.rect(x - side * 5 - 2, y - 2, 1, 9, BRASS[4]);
  } else {
    p.rect(x - 5, y + 6, 10, 3, BRASS[2]);
    p.rect(x - 5, y + 6, 10, 1, BRASS[4]);
  }
  p.ball(x + side, y, 6, 6, PINK);
}

function drawMouth(p, mouth, ink) {
  if (mouth === "open") { // ready to bite
    p.disc(48, 50, 8, 6, ink);
    p.disc(48, 53, 5, 2.5, "#ff6f6f");
    p.rect(43, 45, 11, 1, "#ffffff");
    return;
  }
  if (mouth === "chew-left" || mouth === "chew-right") { // a full cheek
    const side = mouth === "chew-left" ? -1 : 1;
    p.ball(48 + side * 14, 48, 7, 6, PINK);
    p.rect(43 + side, 49, 11, 2, ink);
    return;
  }
  if (mouth === "teeth") { // lifting something heavy
    p.rect(40, 46, 17, 7, ink);
    p.rect(41, 47, 15, 5, "#ffffff");
    for (let x = 44; x < 56; x += 4) p.rect(x, 47, 1, 5, ink);
    return;
  }
  const smile = mouth === "laugh" ? [17, 15, 15, 13, 11, 7] : [15, 11, 9, 5]; // width of each row
  smile.forEach((width, row) => {
    p.rect(48 - (width - 1) / 2, 46 + row, width, 1, ink);
    if (row >= smile.length - 2) p.rect(48 - (width - 5) / 2, 46 + row - 1, width - 4, 1, "#ff6f6f");
  });
  p.rect(44, 46, 9, 1, "#ffffff");
}

// Genie without his tail and his pot.
// pose (all optional): left and right = where the hands are, eyes, look = where the eyes
// look, mouth, holding = what is in the right hand, waving, inFront = right arm in front.
export function upperGenie(mood, sway, pose = {}) {
  const p = new RoomyPixels(96 + 2 * SIDE, 112 + TOP);
  const lift = mood === "happy" ? -9 : Math.round(Math.sin(sway) * 1.5);
  const { left = [14, 55 + lift], right = [82, 55 + lift] } = pose;
  const eyes = pose.eyes ?? (mood === "idle" ? "open" : mood === "happy" ? "happy" : "shut");
  const mouth = pose.mouth ?? (mood === "happy" ? "laugh" : "smile");
  const [lookX, lookY] = pose.look ?? [0, 0];

  arm(p, -1, left);
  if (!pose.inFront) arm(p, 1, right);
  // body in a teal waistcoat
  p.ball(48, 62, 20, 16, PINK);
  p.each(48, 62, 20, 16, (x, y, nx, ny) => {
    if (Math.abs(x - 48) > 6 + (y - 50) * 0.15) p.shade(x, y, TEAL, 0.72 - nx * 0.3 - ny * 0.35);
  });
  for (const x of [39, 56]) for (const y of [57, 63, 69]) p.rect(x, y, 2, 2, BRASS[3]);
  // the head
  p.ball(26, 38, 5, 6, PINK);
  p.ball(70, 38, 5, 6, PINK);
  p.disc(26, 44, 2, 2.4, BRASS[3]);
  p.disc(70, 44, 2, 2.4, BRASS[3]);
  p.ball(48, 37, 23, 19, PINK);
  // the face
  const ink = "#2b0a22";
  for (const x of [39, 57]) {
    if (eyes === "open" || (eyes === "wink" && x === 39)) {
      p.disc(x, 38, 5.4, 6.4, "#ffffff");
      p.disc(x + 1 + lookX, 39 + lookY, 3.6, 4.6, ink);
      p.rect(x - 1 + lookX, 35 + lookY, 3, 3, "#ffffff");
      p.rect(x + 2 + lookX, 41 + lookY, 1, 1, "#ffffff");
    } else {
      const bend = eyes === "shut" ? 1 : -1;
      for (let i = -5; i <= 5; i++) p.rect(x + i, 39 + Math.round(bend * (1 - (i / 5) ** 2) * 3), 1, 2, ink);
    }
  }
  p.disc(31, 45, 3.6, 2.4, "#ff7a8a");
  p.disc(65, 45, 3.6, 2.4, "#ff7a8a");
  drawMouth(p, mouth, ink);
  // turban with a curry leaf
  for (const [cx, cy, rx, ry] of [[48, 16, 19, 12], [34, 23, 14, 7], [62, 23, 14, 7], [48, 25, 17, 6]]) {
    p.disc(cx, cy + 1, rx, ry, BRASS[0]);
    p.ball(cx, cy, rx, ry, BRASS);
  }
  p.line(34, 14, 60, 9, BRASS[1], 1);
  p.line(33, 19, 64, 14, BRASS[1], 1);
  p.poly([[48, 16], [52, 3], [60, 0], [59, 9], [52, 18]], (x, y) => p.shade(x, y, ["#14552a", "#2f9a3f", "#7fd65a"], 1 - (x - 46) / 16));
  p.line(50, 16, 58, 3, "#c4f59a", 1);
  p.ball(48, 22, 4.5, 4.5, ["#0c4a52", "#1c9ca3", "#7ff0e0", "#ffffff"]);
  // what he holds, and the hand in front of it
  if (pose.inFront) arm(p, 1, right);
  if (pose.holding) {
    const half = pose.holding.width / 2;
    p.stamp(pose.holding, right[0] - half, right[1] - half);
    p.ball(right[0], right[1], 6, 6, PINK);
  }
  if (pose.waving) for (const [dx, dy] of [[-6, -5], [-2, -8], [3, -8], [7, -4]]) p.ball(right[0] + dx, right[1] + dy, 2.6, 3.4, PINK);
  return p;
}

export function brassPot() {
  const pot = new Pixels(96, 112);
  pot.bowl(48, 88, 21, 6, 14, BRASS, [BRASS[1], BRASS[4]], "#5a2408");
  pot.rect(31, 97, 34, 2, BRASS[1]);
  for (let x = 33; x < 64; x += 5) pot.rect(x, 101, 2, 2, BRASS[0]);
  return pot.outline("#2b0a22");
}

// mood: "idle", "blink" or "happy". sway moves the tail and the arms.
export function genie(mood, sway = 0) {
  const p = new Pixels(96, 112);
  // the smoky tail, from the pot up to the body
  for (let y = 88; y > 58; y--) {
    const t = (88 - y) / 30;
    const middle = 48 + Math.sin(t * 4.5 + sway) * 7 * (1 - t);
    const half = 5 + t * t * 13;
    for (let x = Math.round(middle - half); x <= middle + half; x++)
      p.shade(x, y, PINK, 0.8 - Math.abs((x - middle) / half + 0.35) * 0.6);
  }
  p.stamp(upperGenie(mood, sway), -SIDE, -TOP);
  p.outline("#2b0a22");
  const pot = brassPot();
  // the tail comes out of the pot, so the front of the pot covers it
  const all = new Pixels(96, 112);
  all.stamp(pot, 0, 0);
  all.stamp(p, 0, 0);
  for (let y = 90; y < 112; y++) for (let x = 0; x < 96; x++) if (pot.get(x, y)) all.set(x, y, pot.get(x, y));
  return all;
}
