// The food pictures, 96 x 96 pixels each. Every function returns a new drawing.
import { Pixels, random } from "./pixels.mjs";

const DARK = "#3a1626";
const STEEL = ["#5d6b80", "#a9b6c6", "#d3dce6", "#f7fbff"];
const TEAL_CLAY = ["#0c4a52", "#12707a", "#1c9ca3", "#4fcdc8", "#b2f5e6"];
const COPPER = ["#5e2413", "#8f3d1b", "#c4622a", "#e98f45", "#ffc37d"];
const BLUE_CLAY = ["#1c2f6b", "#29479a", "#3d6bcb", "#6d9cf0", "#b6d2ff"];
const RED_CLAY = ["#6e1230", "#9f1d3c", "#d1384b", "#f0686a", "#ffb0a3"];
const WHITE_CLAY = ["#7f86a8", "#b3bad3", "#dbe1f0", "#f5f8ff", "#ffffff"];
const IRON = ["#17181f", "#2a2c38", "#444858", "#6d7387", "#a5adc0"];
const BREAD = ["#8a4315", "#b9651f", "#dd8f35", "#f4b95c", "#ffe09a"];
const FRIED = ["#8a3f0e", "#bd6413", "#e39122", "#f8bd45", "#ffe58d"];
const PANEER = ["#d2a765", "#e8c88d", "#fff1cf", "#ffffff"];
const CHICKEN = ["#7a2410", "#a83c15", "#d5641f", "#f29a44", "#ffcf86"];

function onTable(draw) {
  const p = new Pixels(96);
  draw(p);
  return p.outline(DARK);
}

// ---------- Rice ----------

function riceMound(p, cx, cy, rx, ry, colors, seed = 7) {
  p.disc(cx, cy, rx, ry, colors[0]);
  const next = random(seed);
  const grains = Math.round(rx * ry * 0.95);
  for (let i = 0; i < grains; i++) {
    const angle = next() * Math.PI * 2;
    const far = Math.sqrt(next());
    const nx = Math.cos(angle) * far;
    const ny = Math.sin(angle) * far;
    const light = -nx * 0.4 - ny * 0.8 + next() * 0.9;
    const color = colors[light > 0.75 ? 3 : light > 0 ? 2 : 1];
    const x = Math.round(cx + nx * (rx - 2));
    const y = Math.round(cy + ny * (ry - 2));
    const slope = Math.floor(next() * 3) - 1;
    p.set(x, y, color);
    p.set(x + 1, y + (slope > 0 ? 1 : 0), color);
    p.set(x + 2, y + slope, color);
    p.set(x + 1, y + 2, colors[0]);
  }
}

function chickenLeg(p, x, y) {
  p.line(x + 11, y - 7, x + 17, y - 13, "#f3e3c3", 3);
  p.disc(x + 18, y - 15, 2.6, 2.6, "#fffaf0");
  p.disc(x + 21, y - 12, 2.4, 2.4, "#f3e3c3");
  p.ball(x + 7, y - 4, 7, 6, CHICKEN);
  p.ball(x, y, 11, 8.5, CHICKEN);
  for (const [dx, dy] of [[-4, 1], [1, 4], [4, -1], [-2, -4], [6, 3]]) p.rect(x + dx, y + dy, 2, 1, CHICKEN[0]);
}

// A piece of mutton with a round bone in it.
function meat(p, x, y) {
  p.ball(x, y, 9, 7, ["#3f1206", "#6b230c", "#8f3d1b", "#c4622a"]);
  p.disc(x + 2, y - 1, 3, 2.4, "#fffaf0");
  p.disc(x + 2, y - 1, 1.2, 1, "#c4622a");
}

function halfEgg(p, x, y) {
  p.disc(x, y + 1, 7, 6, "#c9b9a4");
  p.disc(x, y, 7, 6, "#fffdf6");
  p.disc(x + 0.5, y + 0.5, 3.8, 3.4, "#e88a12");
  p.disc(x, y, 3, 2.6, "#ffc02e");
  p.set(x - 1, y - 1, "#fff0a8");
}

function biryani(kind = "chicken") {
  return onTable((p) => {
    // a round copper handi with a wide lip
    p.bowl(48, 52, 36, 11, 24, COPPER, [COPPER[1], COPPER[4]], COPPER[0]);
    p.rect(16, 66, 64, 2, COPPER[1]);
    for (let x = 20; x < 78; x += 6) p.rect(x, 70, 2, 2, COPPER[4]);
    p.disc(9, 57, 5, 6, COPPER[2]);
    p.disc(9, 57, 2, 3, null);
    p.disc(87, 57, 5, 6, COPPER[1]);
    p.disc(87, 57, 2, 3, null);
    riceMound(p, 48, 42, 32, 19, ["#a8621a", "#f0a62e", "#ffd977", "#fff6d8"], 11);
    const next = random(5); // saffron rice in patches
    for (let i = 0; i < 46; i++) {
      const x = 22 + next() * 50;
      const y = 28 + next() * 26;
      if (((x - 48) / 29) ** 2 + ((y - 42) / 16) ** 2 < 1) p.line(x, y, x + 2, y + 1, next() > 0.5 ? "#f58a1f" : "#ffb52e");
    }
    if (kind === "chicken") {
      chickenLeg(p, 36, 42);
      p.ball(66, 42, 8, 6.5, CHICKEN);
    } else if (kind === "mutton") {
      for (const [x, y] of [[33, 40], [52, 34], [62, 47]]) meat(p, x, y);
    } else if (kind === "paneer") {
      for (const [x, y] of [[28, 38], [48, 31], [58, 42], [40, 47]]) p.box(x, y, 9, 5, 3, PANEER);
    } else if (kind === "egg") {
      halfEgg(p, 36, 38);
      halfEgg(p, 55, 33);
      halfEgg(p, 62, 46);
    } else {
      for (const [x, y] of [[32, 38], [57, 34], [48, 47]]) p.box(x, y, 8, 5, 3, ["#a93c12", "#d9641c", "#f7902f", "#ffc070"]);
      for (const [x, y] of [[44, 32], [66, 43], [38, 49], [58, 49]]) p.ball(x, y, 2.6, 2.6, ["#1e6b34", "#3fa34d", "#a4e07a"]);
    }
    for (const [x, y] of [[27, 45], [52, 25], [60, 53], [34, 28]]) p.leaf(x, y);
    for (const [x, y] of [[30, 33], [47, 53], [70, 37], [40, 26]]) p.line(x, y, x + 4, y + 1, "#7c3513", 1); // fried onion
  });
}

function friedRice(egg) {
  return onTable((p) => {
    p.bowl(48, 54, 36, 11, 22, RED_CLAY, [RED_CLAY[1], RED_CLAY[4]], RED_CLAY[0]);
    p.rect(22, 72, 52, 2, "#ffd166");
    riceMound(p, 48, 43, 31, 19, ["#a4531a", "#e69a3c", "#ffd384", "#fff4cf"], 23);
    const next = random(egg ? 9 : 31);
    const bits = egg ? ["#ffd22e", "#fff3a1", "#3fa34d"] : ["#e23b2e", "#3fa34d", "#ff8a1f"];
    for (let i = 0; i < 42; i++) {
      const x = 22 + next() * 50;
      const y = 27 + next() * 30;
      if (((x - 48) / 28) ** 2 + ((y - 43) / 16) ** 2 < 1) p.rect(x, y, egg ? 4 : 3, 2, bits[i % 3]);
    }
    if (egg) halfEgg(p, 50, 34);
    p.leaf(32, 34);
    p.leaf(60, 48);
  });
}

// ---------- Dosa ----------

function katori(p, cx, cy, rx, color, light, bowl = STEEL) {
  p.bowl(cx, cy, rx, rx * 0.5, rx * 0.6, [bowl[0], bowl[1], bowl[2], bowl[3]], [bowl[1], bowl[3]], color);
  p.each(cx - rx * 0.2, cy - 1, rx * 0.4, rx * 0.16, (x, y) => (x + y) % 2 && p.set(x, y, light));
}

function dosa() {
  return onTable((p) => {
    // banana leaf
    p.poly([[4, 62], [14, 46], [44, 38], [82, 42], [93, 56], [84, 74], [50, 84], [16, 78]], (x, y) =>
      p.shade(x, y, ["#1b6a3a", "#2c8a46", "#4dae57", "#7fce6b"], 0.75 - (y - 38) / 70 + ((x + y * 3) % 11 === 0 ? -0.25 : 0)),
    );
    p.line(8, 63, 90, 57, "#b6ea8b", 1);
    // the long rolled dosa, wider at the open end
    const crisp = ["#93470e", "#c57419", "#eca233", "#ffcb5c", "#ffeaa6"];
    for (let x = 5; x <= 89; x++) {
      const along = (x - 5) / 84;
      const half = 9 + along * 6;
      const middle = 56 - along * 12;
      for (let y = Math.round(middle - half); y <= middle + half; y++) {
        const n = (y - middle) / half;
        const ring = Math.sin(x * 0.42 + n * 2.4) > 0.72 ? -0.2 : 0; // rings from the griddle
        p.shade(x, y, crisp, 0.86 - Math.abs(n + 0.35) * 0.62 + ring);
      }
    }
    // open end with the potato filling
    p.disc(88, 44, 5, 15, crisp[0]);
    p.disc(88, 44, 4, 13, crisp[3]);
    p.disc(88, 45, 3.2, 11, "#c98a14");
    for (const [x, y] of [[86, 38], [88, 42], [87, 47], [89, 51]]) p.ball(x, y, 2.4, 2.6, ["#d99a16", "#ffcf3f", "#fff0a0"]);
    p.set(88, 40, "#3fa34d");
    p.set(87, 49, "#3fa34d");
    // folded edge
    for (let x = 8; x < 82; x++) p.set(x, Math.round(58 - ((x - 5) / 84) * 10 + 3), crisp[1]);
    // chutneys
    katori(p, 24, 76, 11, "#f7f6ea", "#ffffff");
    p.set(21, 76, "#3fa34d");
    p.set(27, 77, "#7c2a12");
    katori(p, 48, 80, 11, "#d63a22", "#ff8a5c");
    katori(p, 73, 77, 12, "#c9741a", "#ffc05c");
    p.rect(74, 77, 3, 2, "#e2482d");
    p.leaf(67, 76);
  });
}

// Mysore masala dosa: folded into a triangle, with red chutney spread inside.
function mysoreDosa() {
  return onTable((p) => {
    p.plate(48, 62, 46, 29, STEEL);
    const crisp = ["#7c260c", "#ad4312", "#d96f1e", "#f5a238", "#ffd477"];
    p.poly([[4, 62], [46, 10], [92, 58], [50, 74]], "#a81f16");
    p.poly([[8, 58], [46, 12], [88, 55], [50, 67]], (x, y) => {
      const ring = Math.sin(Math.hypot(x - 46, y - 12) * 0.5) > 0.7 ? -0.22 : 0;
      p.shade(x, y, crisp, 0.95 - (y - 12) / 95 - Math.abs(x - 40) / 130 + ring);
    });
    p.line(46, 13, 50, 66, crisp[1]); // the fold
    for (let x = 10; x < 88; x += 6) p.ball(x, x < 50 ? 60 + (x - 8) * 0.24 : 70 - (x - 50) * 0.3, 2.6, 2.2, ["#d99a16", "#ffcf3f", "#fff0a0"]); // potato
    p.leaf(28, 64);
    p.leaf(68, 65);
    katori(p, 24, 78, 12, "#f7f6ea", "#ffffff");
    katori(p, 70, 78, 12, "#c9741a", "#ffc05c");
  });
}

// ---------- South Indian breakfast ----------

function idli() {
  return onTable((p) => {
    p.plate(48, 60, 46, 28, ["#1b6a3a", "#2c8a46", "#4dae57", "#8edb77"]);
    for (const [x, y] of [[26, 46], [54, 40], [44, 58]]) {
      p.disc(x, y + 4, 19, 11, "#a9adc4");
      p.ball(x, y, 19, 12, ["#c3c6da", "#e4e6f1", "#fbfbff", "#ffffff"]);
      for (const [dx, dy] of [[-7, -2], [2, -5], [6, 1], [-2, 3]]) p.set(x + dx, y + dy, "#c3c6da");
    }
    katori(p, 78, 58, 14, "#c9741a", "#ffc05c");
    p.rect(74, 57, 4, 3, "#e2482d");
    p.leaf(79, 56);
    katori(p, 18, 74, 11, "#f7f6ea", "#ffffff");
  });
}

function meduVada() {
  return onTable((p) => {
    p.plate(48, 62, 46, 28, ["#1b6a3a", "#2c8a46", "#4dae57", "#8edb77"]);
    for (const [x, y] of [[28, 38], [62, 40], [45, 60]]) {
      p.ball(x, y, 20, 15, FRIED);
      for (const [dx, dy] of [[-13, 0], [-8, -8], [5, -10], [13, -2], [9, 7], [-6, 9]]) p.rect(x + dx, y + dy, 3, 2, FRIED[1]);
      p.disc(x, y - 1, 6, 4.4, FRIED[0]);
      p.disc(x, y, 4.6, 3, "#5a2408");
    }
    katori(p, 80, 70, 13, "#f7f6ea", "#ffffff");
    p.leaf(76, 69);
    katori(p, 14, 70, 12, "#c9741a", "#ffc05c");
  });
}

// ---------- Plain rice, khichdi and upma ----------

function riceBowl(kind) {
  const looks = {
    lemon: { rice: ["#b98a0c", "#f2c81f", "#ffe75e", "#fffac0"], bits: ["#8a4a16", "#1e6b34", "#c4300f"] },
    jeera: { rice: ["#a9a48f", "#ded9c6", "#fbf8ec", "#ffffff"], bits: ["#7a4a18", "#7a4a18", "#3fa34d"] },
    khichdi: { rice: ["#a8740f", "#dba428", "#f7cf5a", "#ffeb9c"], bits: ["#e2482d", "#3fa34d", "#ff9a30"] },
    upma: { rice: ["#b59a64", "#e3cd98", "#f8ecc9", "#fffdf2"], bits: ["#ff8a1f", "#3fa34d", "#7a2a12"] },
  }[kind];
  const clay = kind === "lemon" || kind === "upma" ? TEAL_CLAY : COPPER;
  return onTable((p) => {
    p.bowl(48, 54, 38, 12, 23, clay, [clay[1], clay[4]], clay[0]);
    riceMound(p, 48, 44, 33, 19, looks.rice, 37);
    const next = random(19);
    for (let i = 0; i < 30; i++) {
      const angle = next() * 6.28;
      const far = Math.sqrt(next());
      p.rect(48 + Math.cos(angle) * far * 28, 44 + Math.sin(angle) * far * 15, 3, kind === "jeera" ? 1 : 2, looks.bits[i % 3]);
    }
    if (kind === "lemon") for (const [x, y] of [[34, 38], [58, 34], [64, 48], [44, 52]]) p.ball(x, y, 3, 2.4, ["#8a3f0e", "#d98b3a", "#ffd08a"]); // peanuts
    if (kind === "khichdi") p.box(44, 32, 9, 5, 3, ["#d99a16", "#f3c13c", "#ffe27a", "#fff7c4"]); // butter
    p.leaf(32, 46);
    p.leaf(56, 42);
  });
}

// ---------- Chinese starters ----------

function wok(kind) {
  return onTable((p) => {
    p.bowl(48, 54, 41, 15, 20, WHITE_CLAY, ["#d1384b", "#ffffff"], "#7c1408");
    p.rect(14, 68, 68, 2, "#d1384b");
    p.disc(48, 53, 36, 12, kind === "manchurian" ? "#5f2716" : "#b8280f");
    const spots = [[24, 47], [40, 41], [58, 41], [73, 48], [32, 56], [50, 53], [65, 57]];
    for (const [x, y] of spots) {
      if (kind === "manchurian") p.ball(x, y, 9, 8, ["#33140c", "#6b2c14", "#a04a1e", "#e08a48"]);
      else if (kind === "paneer") p.box(x - 5, y - 4, 11, 6, 4, ["#b8280f", "#f0b070", "#ffe3bd", "#ffffff"]);
      else p.ball(x, y, 8, 6.5, CHICKEN);
    }
    const next = random(15);
    const pepper = [["#1e6b34", "#57bd55"], ["#a81f16", "#ff5a42"]];
    for (let i = 0; i < 12; i++) {
      const x = 18 + next() * 54;
      const y = 40 + next() * 20;
      p.rect(x, y + 1, 6, 3, pepper[i % 2][0]);
      p.rect(x, y, 6, 2, pepper[i % 2][1]);
    }
    if (kind === "peanut") for (let i = 0; i < 9; i++) p.ball(20 + next() * 54, 42 + next() * 16, 3, 2.4, ["#a8641c", "#e8b064", "#ffe2a8"]);
  });
}

// ---------- Healthy bowls ----------

function salad(kind) {
  return onTable((p) => {
    p.bowl(48, 54, 41, 14, 22, TEAL_CLAY, [TEAL_CLAY[1], "#ffffff"], "#14552a");
    const next = random(27);
    for (let i = 0; i < 26; i++) { // salad leaves
      const angle = next() * 6.28;
      const far = Math.sqrt(next());
      p.ball(48 + Math.cos(angle) * far * 30, 46 + Math.sin(angle) * far * 13, 8, 5.5, i % 2 ? ["#1e6b34", "#3fa34d", "#8ed46b"] : ["#2f8b3e", "#74c94f", "#c9f07f"]);
    }
    if (kind === "quinoa") riceMound(p, 48, 43, 22, 11, ["#a8641c", "#dba860", "#f7dcaa", "#fff6e0"], 5);
    if (kind === "sprouts")
      for (let i = 0; i < 22; i++) {
        const x = 24 + next() * 46;
        const y = 34 + next() * 20;
        p.strand((t) => [x + t * 7, y + Math.sin(t * 3) * 3], ["#b9a868", "#f3ecc8", "#ffffff"], 2, 10);
        p.ball(x, y, 3, 2.6, ["#4f7a1c", "#8fb83a", "#d8ef8a"]);
      }
    for (const [x, y] of [[20, 48], [74, 44], [58, 56]]) { // tomato
      p.disc(x, y, 6, 5, "#a81f16");
      p.disc(x, y, 5, 4, "#ff5a42");
      p.rect(x - 2, y - 1, 2, 2, "#ffd98a");
      p.rect(x + 1, y, 2, 2, "#ffd98a");
    }
    for (const [x, y] of [[32, 56], [66, 34]]) { // cucumber
      p.disc(x, y, 6, 5, "#2f8b3e");
      p.disc(x, y, 5, 4, "#e3ffb8");
      p.rect(x - 1, y - 1, 3, 2, "#a5d86f");
    }
    if (kind === "paneer") for (const [x, y] of [[28, 36], [45, 31], [40, 45], [56, 42]]) p.box(x, y, 11, 6, 4, ["#a93c12", "#e07a2c", "#ffc98a", "#fff1cf"]);
    if (kind === "chicken")
      for (let i = 0; i < 4; i++) { // slices with marks from the grill
        p.ball(33 + i * 10, 42 - (i % 2) * 2, 7, 10, ["#8a3f0e", "#d98b3a", "#f7c27a", "#fff0d2"]);
        for (const dy of [-5, 0, 5]) p.line(29 + i * 10, 43 + dy, 36 + i * 10, 40 + dy, "#5a2408");
      }
  });
}

// ---------- Seafood ----------

function crab() {
  return onTable((p) => {
    const shell = ["#7c1408", "#b8280f", "#e8481c", "#ff7d3f", "#ffc08a"];
    p.plate(48, 66, 46, 24, WHITE_CLAY);
    p.disc(48, 66, 37, 15, "#a3420f");
    p.disc(48, 65, 35, 13, "#e08a1c");
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) { // legs
        p.line(48 + side * 16, 52 + i * 5, 48 + side * (32 + i), 48 + i * 8, shell[2], 3);
        p.line(48 + side * (32 + i), 48 + i * 8, 48 + side * (38 - i), 60 + i * 7, shell[1], 3);
      }
      p.line(48 + side * 16, 44, 48 + side * 30, 34, shell[2], 5); // claw
      p.ball(48 + side * 32, 24, 11, 12, shell);
      p.poly([[48 + side * 32, 24], [48 + side * 26, 8], [48 + side * 36, 8]], null);
    }
    p.ball(48, 52, 24, 17, shell);
    for (const [x, y] of [[38, 46], [56, 46], [47, 58], [34, 54], [61, 55]]) p.rect(x, y, 3, 2, shell[4]);
    for (const x of [40, 55]) {
      p.rect(x, 30, 2, 8, shell[1]);
      p.disc(x + 0.5, 29, 3, 3, "#ffffff");
      p.disc(x + 1, 29, 1.6, 1.6, DARK);
    }
    p.leaf(20, 72);
    p.leaf(70, 74);
  });
}

function fishFry() {
  return onTable((p) => {
    p.plate(48, 60, 47, 30, ["#8d1b46", "#c92f66", "#ee5b88", "#ffd6e2"]);
    p.poly([[72, 50], [92, 32], [88, 52], [93, 68]], (x, y) => p.shade(x, y, CHICKEN, 0.9 - (y - 32) / 60)); // tail
    p.poly([[34, 40], [48, 26], [60, 40]], (x, y) => p.shade(x, y, CHICKEN, 0.6)); // fin
    p.ball(42, 52, 36, 17, ["#7a2410", "#b5480f", "#e07a1c", "#f7a83a", "#ffd98a"]);
    for (const x of [36, 47, 58]) p.strand((t) => [x + Math.sin(t * 3) * 4, 40 + t * 22], ["#5a1a08", "#8a2f0c", "#8a2f0c"], 2, 30); // cuts
    p.strand((t) => [24 - Math.sin(t * 3) * 4, 41 + t * 21], ["#7a2410", "#a83c15", "#ffd98a"], 1, 30); // gill
    p.disc(16, 48, 3.6, 3.6, "#ffffff");
    p.disc(16, 48, 1.8, 1.8, DARK);
    p.line(7, 56, 13, 57, "#5a1a08");
    for (const [x, y] of [[26, 78], [68, 78]]) { // lemon
      p.disc(x, y, 9, 6, "#e0b90c");
      p.disc(x, y, 7, 4.6, "#fff27a");
      p.line(x - 6, y, x + 6, y, "#e0b90c");
      p.line(x, y - 4, x, y + 4, "#e0b90c");
    }
    for (const x of [42, 52]) p.strand((t) => [x + Math.cos(t * 6.3) * 6, 80 + Math.sin(t * 6.3) * 4], ["#7b1c5c", "#c14f9b", "#f3a9dd"], 1, 40); // onion
  });
}

// ---------- Breads ----------

function choleBhature() {
  return onTable((p) => {
    p.plate(48, 66, 46, 26, WHITE_CLAY);
    p.ball(34, 40, 31, 28, FRIED); // a bhatura puffs up like a balloon
    for (const [x, y] of [[20, 34], [40, 24], [48, 46], [28, 54]]) p.disc(x, y, 4, 2.4, FRIED[1]);
    p.each(24, 24, 8, 3.6, (x, y) => (x + y) % 3 && p.set(x, y, "#fff3cd"));
    p.bowl(66, 62, 24, 9, 15, STEEL, [STEEL[1], STEEL[3]], "#5f2716");
    const next = random(3);
    for (let i = 0; i < 20; i++) {
      const angle = next() * 6.28;
      const far = Math.sqrt(next());
      p.ball(66 + Math.cos(angle) * far * 18, 61 + Math.sin(angle) * far * 5, 3.4, 3, ["#8a4a16", "#d99a4a", "#ffdf9c"]);
    }
    p.leaf(62, 58);
    p.rect(72, 60, 5, 2, "#c14f9b");
    greenChilli(p, 14, 80);
  });
}

function alooParatha() {
  return onTable((p) => {
    p.plate(48, 62, 46, 29, STEEL);
    for (let i = 0; i < 3; i++) {
      const y = 62 - i * 6;
      p.disc(42, y + 3, 34, 20, "#8a4315");
      p.ball(42, y, 34, 20, ["#b9651f", "#e0a04a", "#f5c878", "#ffe6b0"]);
    }
    const next = random(18);
    for (let i = 0; i < 16; i++) {
      const angle = next() * 6.28;
      const far = Math.sqrt(next()) * 0.85;
      p.disc(42 + Math.cos(angle) * far * 30, 50 + Math.sin(angle) * far * 16, 3, 1.8, i % 2 ? "#a9682b" : "#8a4315");
    }
    p.box(36, 43, 12, 7, 4, ["#d99a16", "#f3c13c", "#ffe27a", "#fff7c4"]); // butter
    katori(p, 80, 66, 13, "#fbfbf5", "#ffffff");
    katori(p, 74, 34, 11, "#c02a12", "#ff8a4c");
  });
}

// ---------- More desserts ----------

function custard() {
  return onTable((p) => {
    p.bowl(48, 46, 38, 14, 30, ["#7ab8d6", "#a8daf0", "#d0f0fb", "#f0fcff"], ["#a8daf0", "#ffffff"], "#e0a82e");
    p.disc(48, 47, 34, 11, "#ffe58d");
    p.each(48, 47, 34, 11, (x, y, nx, ny) => nx + ny > 0.5 && (x + y) % 2 && p.set(x, y, "#f7c84a"));
    const fruit = [["#a81f3c", "#e23b5c", "#ff8a9c", "#ffd0d8"], ["#2f8b3e", "#74c94f", "#b9e769", "#efffc8"], ["#b9651f", "#f7902f", "#ffc04a", "#ffe9a0"], ["#4a1a6b", "#7a3aa8", "#a86ad6", "#e0c0ff"]];
    for (const [i, [x, y]] of [[24, 42], [38, 38], [54, 40], [68, 43], [32, 49], [48, 47], [62, 51]].entries())
      i % 2 ? p.ball(x + 3, y + 3, 5, 4.4, fruit[(i + 1) % 4]) : p.box(x, y, 8, 5, 3, fruit[i % 4]);
    p.ball(47, 32, 5, 5, ["#7a0a20", "#c5162f", "#f04a50", "#ffc0b8"]);
  });
}

function chikki() {
  return onTable((p) => {
    p.plate(48, 68, 46, 22, ["#1c5c6b", "#2489a0", "#45b9cf", "#9be8f2"]);
    const next = random(44);
    for (const [x, y] of [[8, 46], [44, 50], [24, 22]]) { // flat squares of peanuts in caramel
      const slab = [[x, y + 11], [x + 24, y], [x + 46, y + 11], [x + 22, y + 23]];
      p.poly(slab.map(([a, b]) => [a, b + 6]), "#6b2c0c");
      p.poly(slab, (a, b) => p.shade(a, b, ["#8f4a12", "#c4781f", "#eba83c"], 0.9 - (b - y) / 40));
      for (let i = 0; i < 26; i++) {
        const u = next() * 0.86 + 0.07;
        const v = next() * 0.86 + 0.07;
        p.ball(x + u * 24 + v * 22, y + 11 - u * 11 + v * 12, 3, 2.2, ["#b9803a", "#f0c98a", "#fff0cf"]);
      }
    }
  });
}

// ---------- Noodles ----------

function noodles() {
  return onTable((p) => {
    // chopsticks behind the lifted noodles
    p.line(58, 27, 93, 6, "#7a2b16", 3);
    p.line(58, 26, 93, 5, "#c9572c", 2);
    p.line(56, 21, 88, 1, "#7a2b16", 3);
    p.line(56, 20, 88, 0, "#c9572c", 2);
    p.bowl(48, 55, 38, 12, 24, BLUE_CLAY, [BLUE_CLAY[1], "#ffffff"], "#6b3010");
    for (let x = 20; x < 72; x += 8) { // painted waves on the bowl
      p.line(x, 74, x + 3, 71, "#ffffff", 1);
      p.line(x + 4, 71, x + 7, 74, "#ffffff", 1);
    }
    const colors = ["#a45412", "#f3b233", "#ffe48a"];
    const next = random(4);
    p.disc(48, 50, 33, 13, "#c9781c");
    for (let i = 0; i < 24; i++) {
      const cx = 27 + next() * 42;
      const cy = 42 + next() * 15;
      const rx = 7 + next() * 11;
      const ry = 3 + next() * 5;
      const from = next() * 6;
      p.strand((t) => [cx + Math.cos(from + t * 4.6) * Math.min(rx, 78 - cx, cx - 17), cy + Math.sin(from + t * 4.6) * ry], colors);
    }
    for (let i = 0; i < 6; i++) { // noodles held by the chopsticks
      p.strand((t) => [55 + i * 2.6 + Math.sin(t * 5 + i) * 1.6 - t * 6, 21 + t * 26], colors, 2, 40);
    }
    const strip = (x, y, dx, dy, a, b) => { p.line(x, y + 1, x + dx, y + dy + 1, a, 2); p.line(x, y, x + dx, y + dy, b, 1); };
    strip(24, 46, 9, 3, "#a81f16", "#f0543c");
    strip(62, 50, 9, -3, "#1e6b34", "#57bd55");
    strip(38, 57, 10, 2, "#b34a00", "#ff9a30");
    strip(30, 39, 6, -3, "#1e6b34", "#57bd55");
    strip(66, 42, 6, 4, "#a81f16", "#f0543c");
    p.leaf(49, 52);
  });
}

// ---------- Curry ----------

// A curled prawn: thick at the head, thin at the tail.
function prawn(p, x, y) {
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const angle = 2.6 + t * 4.2;
    const stripe = i % 6 === 0;
    const size = 5.2 - t * 2.8;
    p.ball(x + Math.cos(angle) * 8, y + Math.sin(angle) * 6, size, size * 0.85, stripe ? ["#a8341c", "#d9562c", "#f0814a"] : ["#d9562c", "#ff8f5c", "#ffc09a", "#fff0e2"]);
  }
  p.poly([[x + 6, y + 3], [x + 13, y + 1], [x + 11, y + 8]], "#e2482d");
}

function curry(kind = "butter") {
  const looks = {
    butter: { gravy: ["#a3290f", "#dc5216", "#f98a2b"], pieces: "chicken" },
    paneer: { gravy: ["#a62312", "#e2491d", "#ff8a3d"], pieces: "paneer" },
    dark: { gravy: ["#3d1009", "#74210f", "#a83f1c"], pieces: "chicken" },
    mutton: { gravy: ["#5a120c", "#9c2414", "#cf4a26"], pieces: "mutton" },
    prawn: { gravy: ["#a8500c", "#e08a1c", "#ffbe4a"], pieces: "prawn" },
    dal: { gravy: ["#33140c", "#5f2716", "#91472a"], pieces: "beans" },
  }[kind];
  return onTable((p) => {
    // a black iron kadai with two ring handles
    for (const [x, inner] of [[8, IRON[3]], [88, IRON[2]]]) {
      p.disc(x, 48, 7, 7, inner);
      p.disc(x, 48, 3.5, 3.5, null);
    }
    p.bowl(48, 48, 39, 16, 25, IRON, [IRON[2], IRON[4]], looks.gravy[0]);
    p.disc(48, 48, 35, 13, looks.gravy[1]);
    p.each(48, 48, 35, 13, (x, y, nx, ny) => nx + ny * 1.4 < -0.7 && (x + y) % 2 && p.set(x, y, looks.gravy[2]));
    if (looks.pieces === "chicken")
      for (const [x, y, r] of [[27, 45, 10], [47, 41, 10], [67, 46, 10], [46, 54, 9]]) {
        p.disc(x, y + 2, r + 1, r * 0.7, looks.gravy[0]);
        p.ball(x, y, r, r * 0.72, CHICKEN);
        p.rect(x - 3, y - 1, 3, 1, CHICKEN[0]);
        p.rect(x + 1, y + 2, 3, 1, CHICKEN[0]);
      }
    if (looks.pieces === "mutton") for (const [x, y] of [[26, 45], [46, 41], [67, 46], [47, 54]]) meat(p, x, y);
    if (looks.pieces === "prawn") for (const [x, y] of [[24, 48], [44, 42], [66, 45], [48, 57]]) prawn(p, x, y);
    if (looks.pieces === "paneer") {
      for (const [x, y] of [[22, 40], [39, 36], [58, 39], [30, 50], [49, 49], [66, 48]]) {
        p.rect(x - 1, y + 9, 13, 2, looks.gravy[0]);
        p.box(x, y, 11, 6, 4, PANEER);
        p.rect(x + 3, y + 2, 4, 1, "#e6a94f");
      }
    }
    if (looks.pieces === "beans") {
      const next = random(3);
      for (let i = 0; i < 30; i++) {
        const angle = next() * 6.28;
        const far = Math.sqrt(next());
        p.ball(48 + Math.cos(angle) * far * 30, 48 + Math.sin(angle) * far * 10, 3, 2, ["#220a08", "#57201a", "#a8574a"]);
      }
      p.box(44, 41, 9, 5, 3, ["#d99a16", "#f3c13c", "#ffe27a", "#fff7c4"]); // butter
    }
    // a swirl of cream
    p.strand((t) => [48 + Math.cos(t * 6) * (4 + t * 24), 48 + Math.sin(t * 6) * (2 + t * 8)], ["#f1b98c", "#fff4e2", "#ffffff"], 1, 160);
    p.leaf(56, 53);
    p.leaf(36, 47);
    p.leaf(62, 40);
  });
}

// ---------- Thali ----------

function thali() {
  return onTable((p) => {
    p.disc(48, 53, 46, 37, STEEL[0]);
    p.disc(48, 49, 46, 37, STEEL[1]);
    p.disc(47, 48, 44, 35, STEEL[3]);
    p.disc(48, 50, 42, 33, STEEL[2]);
    p.each(48, 50, 42, 33, (x, y, nx, ny) => nx * 0.5 + ny > 0.62 && (x + y) % 2 && p.set(x, y, STEEL[1]));
    // rotis, folded and overlapping
    for (const [x, y] of [[26, 65], [36, 68]]) {
      p.disc(x, y + 1, 14, 10, BREAD[1]);
      p.ball(x, y, 14, 10, ["#cf9a55", "#e9bf7a", "#f8dba0", "#fff0c8"]);
      for (const [dx, dy] of [[-6, -3], [3, -5], [-2, 2], [6, 1], [0, -1]]) p.rect(x + dx, y + dy, 3, 2, "#a9682b");
    }
    // rice in the middle
    riceMound(p, 62, 63, 18, 12, ["#b4b6cc", "#e2e3f0", "#ffffff", "#ffffff"], 17);
    p.set(60, 58, "#3fa34d");
    p.set(66, 62, "#7c2a12");
    // four small bowls
    katori(p, 17, 41, 11, "#e2a516", "#ffe27a");
    katori(p, 37, 29, 11, "#c93818", "#ff8a4c");
    katori(p, 60, 29, 11, "#2f8b3e", "#8ed46b");
    katori(p, 79, 41, 11, "#fbfbf5", "#ffffff");
    p.box(35, 26, 4, 2, 2, PANEER);
    p.box(57, 27, 4, 2, 2, PANEER);
    p.box(62, 28, 4, 2, 2, PANEER);
    p.rect(76, 40, 2, 1, "#3fa34d");
    p.rect(81, 42, 2, 1, "#3fa34d");
    p.leaf(14, 40);
    // pickle, lemon and a sweet
    p.ball(45, 50, 5, 4, ["#7c1408", "#c02a12", "#ff6b3a"]);
    p.disc(50, 78, 6, 4, "#e0b90c");
    p.disc(50, 77, 5, 3, "#fff27a");
    p.line(47, 77, 53, 77, "#e0b90c");
    p.ball(79, 57, 5, 4.5, ["#5e210c", "#963d14", "#d6732c", "#ffb974"]);
  });
}

// ---------- Chaat ----------

function puri(p, x, y, open) {
  p.ball(x, y, 11, 10, FRIED);
  p.set(x - 6, y - 2, FRIED[4]);
  p.set(x + 5, y + 4, FRIED[1]);
  if (!open) return;
  p.disc(x, y - 3, 7, 5, FRIED[0]);
  p.disc(x, y - 3, 6, 4, "#5c8f1d");
  p.ball(x - 2, y - 5, 3, 2.6, ["#b98519", "#f0c640", "#fff0a0"]);
  p.ball(x + 3, y - 4, 2.4, 2.2, ["#7a3b16", "#b9672a", "#eaa35a"]);
  p.rect(x, y - 2, 2, 1, "#d62f22");
  p.set(x - 4, y - 2, "#c9f07f");
  p.set(x + 1, y - 6, "#c9f07f");
}

function paniPuri() {
  return onTable((p) => {
    p.plate(48, 60, 46, 27, BLUE_CLAY);
    puri(p, 22, 50, true);
    puri(p, 76, 52, true);
    puri(p, 16, 66, true);
    puri(p, 38, 72, true);
    puri(p, 62, 73, true);
    puri(p, 81, 69, false);
    // the glass bowl of green mint water
    p.bowl(49, 42, 19, 8, 16, ["#1c5c33", "#2f8b3e", "#58b64e", "#a5e36f", "#e3ffb8"], ["#e6fff0", "#ffffff"], "#2f7d2c");
    p.disc(49, 43, 15, 5, "#63b530");
    p.leaf(42, 41);
    p.leaf(52, 43);
    p.rect(48, 40, 2, 2, "#ffd22e");
    p.rect(57, 41, 2, 1, "#c9f07f");
  });
}

function bhelPuri() {
  return onTable((p) => {
    p.plate(48, 64, 45, 24, ["#1c5c6b", "#2489a0", "#45b9cf", "#9be8f2"]);
    riceMound(p, 48, 50, 34, 22, ["#a3621b", "#efc36a", "#fff0bd", "#ffffff"], 41);
    const next = random(8);
    const bits = ["#d62f22", "#b0307a", "#3fa34d", "#f7a11b", "#f7a11b"];
    for (let i = 0; i < 80; i++) {
      const angle = next() * 6.28;
      const far = Math.sqrt(next());
      const x = 48 + Math.cos(angle) * far * 30;
      const y = 50 + Math.sin(angle) * far * 18;
      if (i % 5 > 2) p.line(x, y, x + 5, y + (i % 3) - 1, bits[i % 5]);
      else p.rect(x, y, 3, 3, bits[i % 5]);
    }
    p.strand((t) => [24 + t * 48, 46 + Math.sin(t * 16) * 7], ["#3c0f12", "#7a2217", "#c25a35"], 2, 80); // tamarind
    for (const [x, y] of [[66, 36], [76, 45], [70, 56]]) { // round papdi crackers
      p.disc(x, y + 1, 10, 8, FRIED[0]);
      p.ball(x, y, 10, 8, FRIED);
      for (const [dx, dy] of [[-4, -2], [2, -3], [-1, 2], [4, 1]]) p.set(x + dx, y + dy, FRIED[1]);
    }
    p.leaf(44, 36);
    p.leaf(54, 58);
  });
}

// ---------- Rolls and pav ----------

function kathiRollAt(p, x, y, size) {
  // stands at an angle: paper at the bottom, filling at the top
  const half = 13 * size;
  const at = (along, across) => [x + along * 0.62 + across * 0.78, y - along * 0.78 + across * 0.62];
  const length = 62 * size;
  for (let a = 0; a <= length; a += 0.5)
    for (let c = -half; c <= half; c += 0.5) {
      const n = c / half;
      const [px, py] = at(a, c);
      const edge = length * 0.6 + Math.abs(n) * 5;
      const taper = a < 10 ? half * (0.72 + a / 36) : half;
      if (Math.abs(c) > taper) continue;
      const light = 0.88 - Math.abs(n + 0.35) * 0.62;
      if (a < edge) {
        const stripe = Math.floor((a + c * 0.5) / 7) % 2 === 0;
        p.shade(Math.round(px), Math.round(py), stripe ? ["#8d1b46", "#c92f66", "#ee5b88", "#ff9cb7"] : ["#a9b0c9", "#d3d9ea", "#f3f6ff", "#ffffff"], light);
      } else {
        const spot = Math.sin(a * 0.9) * Math.cos(c * 0.7 + a * 0.2) > 0.62 ? -0.35 : 0;
        p.shade(Math.round(px), Math.round(py), BREAD, light + spot);
      }
    }
  const [tx, ty] = at(length, 0);
  p.disc(tx, ty, half * 0.98, half * 0.9, BREAD[1]);
  p.disc(tx, ty, half * 0.86, half * 0.78, "#6a2a10");
  const next = random(12);
  const bits = [["#1e6b34", "#6cc957"], ["#a81f16", "#ff6a4c"], ["#8f3d12", "#f0913e"], ["#7b1c5c", "#e48acb"], ["#8f3d12", "#ffb060"]];
  for (let i = 0; i < 17 * size; i++) {
    const angle = next() * 6.28;
    const far = Math.sqrt(next()) * 0.72;
    const [dark, light] = bits[i % 5];
    const bx = tx + Math.cos(angle) * far * half;
    const by = ty + Math.sin(angle) * far * half * 0.9;
    p.rect(bx - 1, by - 1, 5, 4, dark);
    p.rect(bx - 1, by - 1, 4, 3, light);
  }
}

// A pav is a soft, square bun. It stands open, so you see what is inside.
function pavHalf(p, x, y, w, h, light = 0.95) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const nx = (i / w) * 2 - 1;
      const ny = (j / h) * 2 - 1;
      if (nx ** 6 + ny ** 6 > 0.9) continue; // round corners
      p.shade(x + i, y + j, BREAD, light - (ny + 1) * 0.22 - Math.abs(nx + 0.3) * 0.18);
    }
}

function vadaPavAt(p, cx, cy, size) {
  pavHalf(p, cx - size * 1.1, cy - size * 1.35, size * 2.2, size * 1.7);
  for (let x = -size * 0.95; x < size * 0.95; x++) p.rect(cx + x, cy - size * 0.05 + Math.sin(x * 0.7) * 1.5, 1, 6, "#3fa34d"); // green chutney
  // the round potato vada, bigger than the bun can hold
  p.ball(cx, cy + size * 0.1, size * 0.86, size * 0.78, ["#a34a08", "#d9780f", "#f9a81f", "#ffd046", "#fff0a0"]);
  const next = random(6);
  for (let i = 0; i < 24; i++) {
    const angle = next() * 6.28;
    const far = Math.sqrt(next()) * size * 0.65;
    p.rect(cx + Math.cos(angle) * far, cy + Math.sin(angle) * far * 0.85, 2, 1, i % 3 ? "#a34a08" : "#fff0a0");
  }
  pavHalf(p, cx - size * 1.15, cy + size * 0.5, size * 2.3, size * 0.75, 0.85);
  for (let x = -size * 0.9; x < size * 0.8; x += 5) p.rect(cx + x, cy + size * 0.5 - 1, 3, 2, "#d62f22"); // garlic chutney
}

const greenChilli = (p, x, y) => {
  p.strand((t) => [x + t * 20, y + Math.sin(t * 2.6) * 5], ["#14552a", "#2f9a3f", "#93df66"], 3, 30);
  p.line(x - 3, y - 2, x, y, "#7a4a18", 2);
};

const vadaPav = () =>
  onTable((p) => {
    p.poly([[4, 62], [48, 46], [92, 62], [48, 90]], (x, y) => p.set(x, y, (x + y) % 12 < 2 ? "#d8dcea" : "#f7f8ff")); // paper
    vadaPavAt(p, 47, 46, 29);
    greenChilli(p, 70, 78);
    greenChilli(p, 6, 74);
  });

// Dabeli: two small pavs, covered with yellow sev, pomegranate and peanuts.
const dabeli = () =>
  onTable((p) => {
    p.plate(48, 68, 46, 22, ["#1c5c6b", "#2489a0", "#45b9cf", "#9be8f2"]);
    const next = random(9);
    for (const [x, y] of [[5, 30], [48, 38]]) {
      pavHalf(p, x, y + 20, 42, 17, 0.85);
      p.rect(x + 2, y + 15, 38, 7, "#7a2f12");
      pavHalf(p, x, y, 42, 18);
      for (let i = 0; i < 26; i++) p.line(x + 3 + next() * 32, y + 1 + next() * 7, x + 5 + next() * 34, y + 2 + next() * 6, i % 2 ? "#ffd22e" : "#f0a010");
      for (let i = 0; i < 9; i++) p.ball(x + 5 + next() * 32, y + 2 + next() * 6, 2, 2, ["#8d0f2e", "#d6254a", "#ff8a9c"]);
      for (let i = 0; i < 12; i++) p.rect(x + 3 + next() * 34, y + 16 + next() * 4, 3, 2, ["#d6254a", "#ffd22e", "#3fa34d", "#d98b3a"][i % 4]);
    }
    for (const [x, y] of [[22, 82], [32, 84], [66, 85]]) p.ball(x, y, 2.8, 2.2, ["#8a3f0e", "#d98b3a", "#ffd08a"]);
  });

const kathiRoll = () =>
  onTable((p) => {
    kathiRollAt(p, 16, 71, 1.02);
    kathiRollAt(p, 42, 80, 1.02);
  });

const pavBhaji = () =>
  onTable((p) => {
    p.plate(48, 60, 46, 30, WHITE_CLAY);
    p.ball(70, 38, 17, 14, BREAD);
    p.ball(76, 54, 17, 14, BREAD);
    p.each(66, 32, 6, 2, (x, y) => (x + y) % 3 && p.set(x, y, "#fff3cd"));
    p.each(72, 48, 6, 2, (x, y) => (x + y) % 3 && p.set(x, y, "#fff3cd"));
    p.disc(34, 58, 28, 20, "#8f1f0c");
    p.disc(34, 56, 27, 19, "#d9481a");
    const next = random(14);
    for (let i = 0; i < 90; i++) {
      const angle = next() * 6.28;
      const far = Math.sqrt(next());
      p.rect(34 + Math.cos(angle) * far * 24, 56 + Math.sin(angle) * far * 16, 2, 2, ["#f47a2c", "#b5300f", "#ff9d45", "#3fa34d"][i % 4]);
    }
    p.box(29, 49, 11, 6, 4, ["#d99a16", "#f3c13c", "#ffe27a", "#fff7c4"]);
    p.leaf(20, 58);
    p.leaf(43, 62);
    for (const [x, y] of [[62, 74], [68, 72], [65, 77]]) p.rect(x, y, 4, 3, "#c14f9b");
  });

// ---------- Desserts ----------

function gulabJamun() {
  return onTable((p) => {
    p.bowl(48, 56, 38, 13, 21, TEAL_CLAY, ["#12707a", "#e4fbf6"], "#a8480c");
    p.rect(18, 72, 60, 2, "#ffd166");
    p.disc(48, 56, 34, 10, "#e58a1c");
    p.each(48, 57, 33, 9, (x, y, nx, ny) => ny > 0.35 && (x + y) % 2 && p.set(x, y, "#ffc354"));
    const ramp = ["#3f1206", "#6b230c", "#983d14", "#c9682a", "#f2a866"];
    for (const [x, y] of [[30, 48], [66, 49], [48, 53], [48, 34]]) {
      p.disc(x, y + 3, 14, 11, "#6b230c");
      p.ball(x, y, 14, 12.5, ramp);
      p.rect(x - 7, y - 7, 4, 2, "#ffe6c2");
      p.rect(x - 8, y - 5, 2, 2, "#ffe6c2");
    }
    for (const [x, y] of [[45, 28], [50, 31], [44, 48], [51, 50], [27, 43], [68, 44], [47, 25]]) {
      p.rect(x, y, 3, 2, "#6fae2e");
      p.set(x, y, "#c9f07f");
    }
    p.line(30, 41, 35, 43, "#f4f7ff"); // silver leaf
    p.rect(64, 42, 3, 2, "#f4f7ff");
  });
}

function rasmalai() {
  return onTable((p) => {
    p.bowl(48, 52, 41, 17, 18, ["#1c5c6b", "#2489a0", "#45b9cf", "#9be8f2", "#d9fbff"], ["#2489a0", "#ffffff"], "#e0b04a");
    p.disc(48, 52, 37, 14, "#fff0bd");
    p.each(48, 52, 37, 14, (x, y, nx, ny) => nx + ny > 0.6 && (x + y) % 2 && p.set(x, y, "#ffdc85"));
    for (const [x, y] of [[29, 48], [50, 43], [68, 50], [47, 56]]) {
      p.disc(x, y + 3, 12, 7, "#e2b24c");
      p.ball(x, y, 12, 7.5, ["#dba53a", "#f8d269", "#ffeca6", "#fffbe0"]);
      p.rect(x - 2, y - 2, 3, 2, "#6fae2e");
      p.rect(x + 2, y - 1, 3, 1, "#c4300f");
      p.rect(x - 5, y, 2, 1, "#c4300f");
    }
    for (const [x, y] of [[20, 55], [60, 59], [38, 38], [74, 43]]) p.line(x, y, x + 3, y + 1, "#ef7d1a");
  });
}

function brownie() {
  return onTable((p) => {
    p.plate(48, 70, 45, 20, WHITE_CLAY);
    const cake = ["#2a0d08", "#451911", "#6b2c1b", "#94472c"];
    p.poly([[14, 46], [48, 34], [82, 46], [48, 60]], (x, y) => p.shade(x, y, ["#6b2c1b", "#94472c", "#b9633d"], 0.9 - (y - 34) / 34));
    p.poly([[14, 46], [48, 60], [48, 82], [14, 67]], cake[1]);
    p.poly([[48, 60], [82, 46], [82, 67], [48, 82]], cake[2]);
    const next = random(21);
    for (let i = 0; i < 70; i++) {
      const x = 16 + next() * 64;
      const y = 58 + next() * 18;
      const c = p.get(Math.round(x), Math.round(y));
      if (c === cake[1] || c === cake[2]) p.rect(x, y, 2, 1, i % 3 ? cake[0] : cake[3]);
    }
    p.strand((t) => [22 + t * 54, 46 + Math.sin(t * 22) * 6 * (1 - Math.abs(t - 0.5))], ["#1b0705", "#3a120b", "#8a4a35"], 2, 120);
    p.ball(48, 30, 15, 14, ["#c99b6a", "#f0d3a4", "#fff1d6", "#ffffff"]); // ice cream
    p.each(48, 23, 13, 8, (x, y, nx, ny) => p.shade(x, y, ["#2a0d08", "#54210f", "#8c4526"], 0.5 - ny * 0.4 - nx * 0.3));
    for (const [x, h] of [[37, 5], [43, 9], [50, 7], [57, 10]]) p.rect(x, 27, 3, h, "#54210f");
    p.ball(48, 13, 5, 5, ["#7a0a20", "#c5162f", "#f04a50", "#ffc0b8"]);
    p.line(49, 8, 54, 2, "#2c6b2c", 1);
    for (const [x, y] of [[26, 47], [68, 50], [60, 41]]) p.rect(x, y, 4, 3, "#e0b071");
  });
}

// File name -> drawing.
export const FOOD = {
  "chicken-biryani": () => biryani("chicken"),
  "mutton-biryani": () => biryani("mutton"),
  "paneer-biryani": () => biryani("paneer"),
  "veg-biryani": () => biryani("veg"),
  "egg-biryani": () => biryani("egg"),
  dosa,
  "mysore-dosa": mysoreDosa,
  idli,
  "medu-vada": meduVada,
  "lemon-rice": () => riceBowl("lemon"),
  "jeera-rice": () => riceBowl("jeera"),
  khichdi: () => riceBowl("khichdi"),
  upma: () => riceBowl("upma"),
  noodles,
  "fried-rice": () => friedRice(false),
  "egg-fried-rice": () => friedRice(true),
  manchurian: () => wok("manchurian"),
  "chilli-paneer": () => wok("paneer"),
  "kung-pao": () => wok("peanut"),
  "butter-chicken": () => curry("butter"),
  "dark-chicken": () => curry("dark"),
  "mutton-curry": () => curry("mutton"),
  "paneer-curry": () => curry("paneer"),
  "prawn-curry": () => curry("prawn"),
  dal: () => curry("dal"),
  "chole-bhature": choleBhature,
  "aloo-paratha": alooParatha,
  thali,
  crab,
  "fish-fry": fishFry,
  "chicken-bowl": () => salad("chicken"),
  "paneer-salad": () => salad("paneer"),
  "quinoa-salad": () => salad("quinoa"),
  sprouts: () => salad("sprouts"),
  "pani-puri": paniPuri,
  "bhel-puri": bhelPuri,
  "kathi-roll": kathiRoll,
  "vada-pav": vadaPav,
  "pav-bhaji": pavBhaji,
  dabeli,
  "gulab-jamun": gulabJamun,
  rasmalai,
  custard,
  chikki,
  brownie,
};
