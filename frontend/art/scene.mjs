// The scooter with its street, and the steam.
import { BRASS, PINK, TEAL } from "./genie.mjs";
import { Pixels, random } from "./pixels.mjs";

const COPPER = ["#5e2413", "#8f3d1b", "#c4622a", "#e98f45", "#ffc37d"];
const RED_CLAY = ["#6e1230", "#9f1d3c", "#d1384b", "#f0686a", "#ffb0a3"];

function wheel(p, x, y, turn) {
  p.disc(x, y, 9, 9, "#1c1524");
  p.disc(x, y, 6, 6, "#8b93a8");
  p.disc(x, y, 4.6, 4.6, "#3b3448");
  for (let i = 0; i < 3; i++) {
    const angle = turn + (i * Math.PI) / 3;
    p.line(x - Math.cos(angle) * 4, y - Math.sin(angle) * 4, x + Math.cos(angle) * 4, y + Math.sin(angle) * 4, "#dfe5f2");
  }
  p.disc(x, y, 1.6, 1.6, "#ffcb3d");
}

export function scooter(turn, bump = 0) {
  const p = new Pixels(84, 74);
  const y = bump;
  // delivery box
  p.rect(4, 18 + y, 27, 25, PINK[2]);
  p.rect(4, 18 + y, 27, 3, PINK[4]);
  p.rect(4, 21 + y, 2, 22, PINK[3]);
  p.rect(28, 21 + y, 3, 22, PINK[1]);
  p.rect(4, 41 + y, 27, 2, PINK[0]);
  p.bowl(17, 29 + y, 7, 2.5, 5, BRASS, [BRASS[1], BRASS[4]], "#fff3cd");
  // body of the scooter
  p.poly([[8, 45 + y], [36, 45 + y], [42, 54 + y], [58, 54 + y], [62, 34 + y], [68, 34 + y], [68, 58 + y], [60, 62 + y], [20, 62 + y], [8, 58 + y]], (a, b) =>
    p.shade(a, b, TEAL, 1.0 - (b - y - 34) / 34));
  p.rect(9, 43 + y, 29, 4, "#3a2438");
  p.rect(9, 43 + y, 29, 1, "#7d5670");
  p.rect(62, 37 + y, 2, 18, TEAL[4]);
  p.rect(12, 53 + y, 14, 3, TEAL[4]);
  p.line(64, 34 + y, 60, 22 + y, "#5d6b80", 3); // handlebar
  p.line(55, 21 + y, 62, 23 + y, "#1c1524", 3);
  p.disc(70, 36 + y, 4, 4, "#fff0a0");
  p.disc(71, 36 + y, 2, 2, "#ffffff");
  p.rect(5, 50 + y, 4, 5, "#ff4a4a");
  // rider: leg, body, arm and helmet
  const trousers = ["#1c2f6b", "#29479a", "#3d6bcb"];
  p.line(37, 41 + y, 50, 43 + y, trousers[1], 7);
  p.line(50, 43 + y, 51, 53 + y, trousers[1], 6);
  p.line(38, 41 + y, 50, 43 + y, trousers[2], 2);
  p.rect(49, 56 + y, 11, 4, "#ffffff");
  p.rect(49, 59 + y, 11, 1, "#a9b6c6");
  p.poly([[32, 45 + y], [33, 26 + y], [39, 21 + y], [46, 23 + y], [46, 45 + y]], (a, b) => p.shade(a, b, BRASS, 1 - (b - y - 20) / 34 - (a < 35 ? 0.25 : 0)));
  p.line(42, 27 + y, 49, 32 + y, BRASS[1], 5);
  p.line(42, 26 + y, 49, 31 + y, BRASS[3], 4);
  p.line(49, 31 + y, 56, 23 + y, "#a9673f", 4);
  p.ball(43, 13 + y, 9, 9, ["#7a4526", "#a9673f", "#cf8f60"]);
  p.each(41, 11 + y, 11, 11, (a, b, nx, ny) => (ny < 0.05 || nx < -0.3) && p.shade(a, b, PINK, 0.8 - ny * 0.35 - nx * 0.35));
  p.rect(30, 11 + y, 21, 2, "#ffffff");
  p.rect(49, 14 + y, 2, 2, "#2b0a22"); // eye
  p.line(47, 18 + y, 50, 18 + y, "#5c2c1a");
  p.outline("#2b0a22");
  wheel(p, 17, 63, turn);
  wheel(p, 64, 63, turn);
  return p;
}

// The street, 380 x 112 pixels: the restaurant on the left, home on the right.
export function street() {
  const p = new Pixels(380, 112);
  p.rect(0, 0, 380, 84, "#9fe3f5");
  for (const [x, y] of [[96, 16], [214, 10], [286, 22]]) // clouds
    for (const [dx, dy, r] of [[0, 4, 8], [10, 0, 10], [22, 4, 8]]) {
      p.disc(x + dx, y + dy, r, r * 0.6, "#ffffff");
      p.rect(x - 8, y + 5, 38, 4, "#ffffff");
    }
  const next = random(33); // far buildings
  for (let x = 72; x < 292; x += 22) {
    const h = 18 + Math.floor(next() * 28);
    const wall = ["#c3b0f0", "#ffc2a8", "#a8d8c8"][Math.floor(next() * 3)];
    p.rect(x, 84 - h, 20, h, wall);
    p.rect(x, 84 - h, 20, 2, "#ffffff");
    for (let y = 90 - h; y < 78; y += 8) for (let i = 4; i < 16; i += 7) p.rect(x + i, y, 3, 4, next() > 0.4 ? "#fff3b0" : "#6a62a8");
  }
  for (const x of [104, 176, 252]) { // trees
    p.rect(x + 9, 62, 4, 22, "#7a4a2a");
    for (const [dx, dy, r] of [[4, 60, 10], [18, 60, 10], [11, 50, 12]]) p.ball(x + dx, dy, r, r * 0.9, ["#14552a", "#2f8b3e", "#58b64e", "#a5e36f"]);
  }
  // restaurant with a striped awning
  p.rect(8, 28, 62, 56, "#ffe2b0");
  p.rect(8, 28, 4, 56, "#fff4d8");
  p.rect(16, 50, 26, 22, "#5a2a4a");
  p.rect(18, 52, 22, 18, "#ffc94a");
  p.bowl(29, 62, 8, 3, 5, COPPER, [COPPER[1], COPPER[4]], "#fff3cd");
  p.rect(48, 48, 17, 36, "#8d3a1e");
  p.rect(50, 50, 13, 34, "#b9562c");
  p.rect(60, 66, 2, 3, "#ffcb3d");
  for (let i = 0; i < 9; i++) {
    const color = i % 2 ? "#ffffff" : "#d42f7c";
    p.rect(3 + i * 8, 30, 8, 13, color);
    p.disc(7 + i * 8, 43, 4, 4, color);
  }
  p.rect(3, 29, 72, 2, "#6d0f45");
  p.rect(18, 14, 42, 14, "#0c4a52");
  p.rect(20, 16, 38, 10, "#1c9ca3");
  for (const x of [25, 34, 43, 51]) p.rect(x, 20, 4, 3, "#fff0a0");
  // home
  p.rect(306, 40, 60, 44, "#7cc7ff");
  p.rect(306, 40, 4, 44, "#c9ebff");
  p.poly([[298, 42], [336, 14], [374, 42]], (x, y) => p.shade(x, y, RED_CLAY, 0.8 - (x - 300) / 110 - (y % 5 === 0 ? 0.25 : 0)));
  p.rect(327, 54, 18, 30, "#8d1b46");
  p.rect(329, 56, 14, 28, "#d42f7c");
  p.rect(340, 70, 2, 3, "#ffcb3d");
  for (const x of [312, 350]) {
    p.rect(x, 52, 12, 13, "#ffffff");
    p.rect(x + 1, 53, 10, 11, "#fff3b0");
    p.rect(x + 5, 53, 2, 11, "#ffffff");
    p.rect(x, 66, 12, 4, "#8a4315");
    for (const dx of [1, 5, 9]) p.rect(x + dx, 63, 3, 3, dx === 5 ? "#f35c9c" : "#58b64e");
  }
  // pavement and road
  p.rect(0, 84, 380, 5, "#e9dff5");
  p.rect(0, 88, 380, 1, "#a894c4");
  p.rect(0, 89, 380, 23, "#5b4d78");
  for (let x = 6; x < 380; x += 26) p.rect(x, 100, 14, 2, "#ffe27a");
  return p;
}

// Steam rises in steps. It gets thinner by dropping pixels, not by fading.
// There are 10 pictures, and after the last one it starts again.
export function steam(step) {
  const p = new Pixels(96);
  for (let wisp = 0; wisp < 3; wisp++)
    for (let i = 0; i < 20; i++) {
      const height = (i + step * 2 + wisp * 7) % 20;
      if (height > 11 && (i + wisp) % 2) continue;
      const x = Math.round(47 + (wisp - 1) * 13 + Math.sin(height * 0.42 + wisp * 2) * 3);
      p.rect(x, 21 - height, height < 14 ? 3 : 2, 2, "#ffffff");
    }
  return p;
}
