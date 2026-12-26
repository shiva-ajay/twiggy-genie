// The profile pictures: six men and six women. Everyone is the same head and shoulders,
// with other colours, hair and extras. The list at the end says who has what.
import { Pixels } from "./pixels.mjs";

export const PERSON_SIZE = 48;
const DARK = "#2b0a1f";

// Ramps, from dark to bright.
const SKIN = {
  light: ["#b9734f", "#dc9a6c", "#f2bd8c", "#ffd9ac"],
  tan: ["#94532f", "#bd7647", "#d99560", "#efb47e"],
  brown: ["#643521", "#8a4e2f", "#aa6a41", "#c98a5a"],
  deep: ["#42221a", "#633526", "#824a34", "#a26449"],
};
const HAIR = {
  black: ["#17101c", "#2a1f33", "#43344f", "#614e70"],
  brown: ["#2e150f", "#4d271a", "#6f3c26", "#955838"],
  grey: ["#74707f", "#9b98a6", "#c2c0ca", "#e6e5ea"],
};
const CLOTH = {
  pink: ["#7a0f45", "#b81e66", "#e0468a", "#ff86b5"],
  teal: ["#0b4a52", "#13747c", "#2aa5a5", "#6fd6cc"],
  sun: ["#a85a08", "#e08a12", "#ffc93c", "#ffe58a"],
  green: ["#17522f", "#267a45", "#46a75f", "#8ed58a"],
  blue: ["#1c2f77", "#3150b0", "#5480dd", "#93b7f7"],
  orange: ["#8c2f0c", "#c94e18", "#f27a35", "#ffab6b"],
  white: ["#9c93a6", "#c9c2d0", "#ebe6ef", "#ffffff"],
};
const GOLD = "#ffc93c";

// Fills the part of an oval that is above a line. Used for hair on top of the head.
function cap(p, cx, cy, rx, ry, ramp, isHair) {
  p.each(cx, cy, rx, ry, (x, y, nx, ny) => {
    if (isHair(x, y)) p.shade(x, y, ramp, 0.62 - 0.35 * nx - 0.45 * ny);
  });
}

// Drawn before the head, so the head covers the middle.
const BEHIND = {
  long: (p, hair) => {
    p.ball(24, 21, 15, 16, hair);
    p.poly([[9, 21], [39, 21], [41, 44], [7, 44]], (x, y) => p.shade(x, y, hair, 0.6 - (x - 8) / 60));
  },
  bob: (p, hair) => {
    p.ball(24, 22, 15, 16, hair);
    p.poly([[9, 21], [39, 21], [39, 34], [9, 34]], (x, y) => p.shade(x, y, hair, 0.6 - (x - 8) / 60));
  },
  bun: (p, hair) => {
    p.ball(24, 6, 7, 5.5, hair);
    p.ball(24, 20, 13.5, 14, hair);
  },
  curls: (p, hair) => {
    for (const [x, y] of [[11, 17], [10, 25], [12, 33], [37, 17], [38, 25], [36, 33], [16, 10], [24, 8], [32, 10]])
      p.ball(x, y, 7, 7, hair);
  },
  scarf: (p, _hair, cloth) => {
    p.ball(24, 22, 16, 17, cloth);
    p.poly([[9, 24], [39, 24], [42, 47], [6, 47]], (x, y) => p.shade(x, y, cloth, 0.72 - (x - 6) / 60));
  },
};

// Drawn after the face.
const FRONT = {
  short: (p, hair) => cap(p, 24, 19, 12.5, 12, hair, (x, y) => y < 15 + (x > 24 ? (x - 24) / 5 : 0) || (Math.abs(x - 24) > 10 && y < 21)),
  side: (p, hair) => cap(p, 24, 19, 13, 13, hair, (x, y) => y < 11 + Math.abs(x - 17) / 2.6 || (Math.abs(x - 24) > 10.5 && y < 22)),
  curly: (p, hair) => {
    for (const [x, y] of [[13, 15], [35, 15], [17, 9], [24, 7], [31, 9], [21, 12], [28, 12]]) p.ball(x, y, 4.6, 4.4, hair);
  },
  parted: (p, hair) => cap(p, 24, 20, 13.5, 14, hair, (x, y) => y < 11 + Math.abs(x - 24) * 0.75 || Math.abs(x - 24) > 11.2),
  fringe: (p, hair) => cap(p, 24, 20, 14, 14.5, hair, (x, y) => y < 16.5 - (x % 5 === 0 ? 1 : 0) || Math.abs(x - 24) > 11),
  turban: (p, _hair, cloth) => {
    p.ball(24, 10, 16, 9.5, cloth);
    p.poly([[9, 11], [24, 5], [39, 11], [36, 16], [24, 10], [12, 16]], (x, y) => p.shade(x, y, cloth, 0.9 - (x - 9) / 45));
    for (let i = 0; i < 3; i++) p.line(11 + i * 4, 8 - i * 2, 22 + i * 2, 3 + i, cloth[1]);
  },
  scarf: (p, _hair, cloth) => cap(p, 24, 22, 15, 16, cloth, (x, y) => ((x - 24) / 10) ** 2 + ((y - 24) / 11.5) ** 2 > 1 && y < 36),
};

const EXTRAS = {
  beard: (p, hair) => {
    p.each(24, 25, 11.6, 13, (x, y) => {
      const mouth = Math.abs(x - 24) < 5 && y > 29 && y < 33;
      if (y > 27 + (Math.abs(x - 24) < 8 ? 2 : 0) - (Math.abs(x - 24) > 9 ? 4 : 0) && !mouth) p.shade(x, y, hair, 0.55 - (x - 24) / 40);
    });
    p.rect(19, 28, 10, 2, hair[1]);
  },
  moustache: (p, hair) => {
    p.rect(18, 28, 12, 2, hair[1]);
    p.rect(17, 29, 2, 2, hair[1]);
    p.rect(29, 29, 2, 2, hair[1]);
    p.rect(20, 28, 8, 1, hair[2]);
  },
  glasses: (p) => {
    for (const x of [15, 26]) {
      p.rect(x, 20, 7, 1, DARK);
      p.rect(x, 26, 7, 1, DARK);
      p.rect(x - 1, 21, 1, 5, DARK);
      p.rect(x + 7, 21, 1, 5, DARK);
    }
    p.rect(23, 22, 2, 1, DARK);
  },
  bindi: (p) => p.rect(23, 16, 2, 2, "#d3123f"),
  earrings: (p) => {
    for (const x of [11, 35]) {
      p.rect(x, 28, 2, 3, GOLD);
      p.set(x, 31, "#e08a12");
    }
  },
};

function person({ skin, hair, cloth, scarf, back, sky, behind, front, extras = [] }, blink) {
  const p = new Pixels(PERSON_SIZE);
  const [skinRamp, hairRamp, clothRamp, scarfRamp] = [SKIN[skin], HAIR[hair], CLOTH[cloth], CLOTH[scarf]];

  if (behind) BEHIND[behind](p, hairRamp, scarfRamp);
  p.ball(24, 51, 19, 13, clothRamp); // shoulders
  p.rect(20, 33, 8, 7, skinRamp[1]); // neck
  p.disc(24, 40, 5, 3, skinRamp[1]);
  p.disc(12.5, 24, 2, 3, skinRamp[1]); // ears
  p.disc(35.5, 24, 2, 3, skinRamp[1]);
  p.ball(24, 23, 11.5, 13, skinRamp); // head

  for (const x of [17, 27]) {
    p.rect(x, 18, 4, 1, hairRamp[1]); // eyebrow
    if (blink) p.rect(x, 24, 4, 1, DARK);
    else {
      p.rect(x, 21, 4, 4, "#ffffff");
      p.rect(x + 1, 21, 2, 4, DARK);
      p.set(x + 1, 21, "#ffffff");
    }
  }
  p.rect(23, 26, 2, 1, skinRamp[0]); // nose
  p.rect(20, 30, 8, 1, DARK); // smile
  p.rect(21, 31, 6, 1, "#ffffff");
  p.rect(22, 32, 4, 1, DARK);
  p.rect(14, 27, 3, 2, skinRamp[3]); // cheeks
  p.rect(31, 27, 3, 2, skinRamp[3]);

  for (const name of extras) EXTRAS[name](p, hairRamp);
  FRONT[front](p, hairRamp, scarfRamp);
  if (scarf && front === "scarf") p.disc(24, 42, 9, 4, scarfRamp[2]);
  p.outline(DARK);

  const card = new Pixels(PERSON_SIZE);
  card.rect(0, 0, PERSON_SIZE, PERSON_SIZE, sky);
  card.disc(24, 26, 21, 21, back);
  card.stamp(p, 0, 0);
  return card;
}

const PEOPLE = {
  "man-1": { skin: "tan", hair: "black", cloth: "teal", front: "short", sky: "#ffd97a", back: "#ffc93c" },
  "man-2": { skin: "brown", hair: "black", cloth: "orange", front: "side", extras: ["beard"], sky: "#bfeee4", back: "#8fdccd" },
  "man-3": { skin: "light", hair: "brown", cloth: "blue", front: "side", extras: ["glasses"], sky: "#ffd3c4", back: "#ffb29a" },
  "man-4": { skin: "tan", hair: "black", cloth: "white", scarf: "pink", front: "turban", extras: ["beard"], sky: "#cfe6ff", back: "#a5cdfb" },
  "man-5": { skin: "brown", hair: "grey", cloth: "green", front: "short", extras: ["moustache"], sky: "#e4d8ff", back: "#c9b5fb" },
  "man-6": { skin: "deep", hair: "black", cloth: "sun", front: "curly", sky: "#ffc9de", back: "#ff9fc4" },
  "woman-1": { skin: "tan", hair: "black", cloth: "pink", behind: "long", front: "parted", extras: ["bindi", "earrings"], sky: "#ffd97a", back: "#ffc93c" },
  "woman-2": { skin: "light", hair: "brown", cloth: "teal", behind: "bun", front: "parted", extras: ["earrings"], sky: "#ffc9de", back: "#ff9fc4" },
  "woman-3": { skin: "brown", hair: "black", cloth: "sun", behind: "bob", front: "fringe", extras: ["glasses"], sky: "#bfeee4", back: "#8fdccd" },
  "woman-4": { skin: "light", hair: "black", cloth: "blue", scarf: "teal", behind: "scarf", front: "scarf", sky: "#ffd3c4", back: "#ffb29a" },
  "woman-5": { skin: "tan", hair: "grey", cloth: "orange", behind: "bun", front: "parted", extras: ["bindi", "glasses"], sky: "#cfe6ff", back: "#a5cdfb" },
  "woman-6": { skin: "deep", hair: "brown", cloth: "green", behind: "curls", front: "curly", extras: ["earrings"], sky: "#e4d8ff", back: "#c9b5fb" },
};

// [name, eyes open and eyes closed] for each person.
export function people() {
  return Object.entries(PEOPLE).map(([name, looks]) => [name, [person(looks, false), person(looks, true)]]);
}
