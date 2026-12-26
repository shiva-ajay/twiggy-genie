// Draws every picture and saves it as a PNG file in public/art.
// Run it after changing a drawing:  npm run art
import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

import { FOOD } from "./food.mjs";
import { genie } from "./genie.mjs";
import { genieShow } from "./genieShow.mjs";
import { people } from "./people.mjs";
import { Pixels } from "./pixels.mjs";
import { scooter, steam, street } from "./scene.mjs";
import { skyline, sun } from "./skyline.mjs";

const FOLDER = new URL("../public/art/", import.meta.url);

// Puts the frames of an animation next to each other. CSS then shows one at a time.
function strip(frames) {
  const { width, height } = frames[0];
  const all = new Pixels(width * frames.length, height);
  frames.forEach((frame, index) => all.stamp(frame, index * width, 0));
  return all;
}

// ---------- The PNG format: a signature, then blocks with a name and a checksum ----------

function block(name, data) {
  const body = Buffer.concat([Buffer.from(name), data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, check]);
}

function toPng(p) {
  const rows = Buffer.alloc(p.height * (1 + p.width * 4)); // each row starts with a 0
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++) {
      const color = p.get(x, y);
      if (!color) continue; // stays see-through
      const at = y * (1 + p.width * 4) + 1 + x * 4;
      rows.writeUInt32BE(((parseInt(color.slice(1), 16) << 8) | 255) >>> 0, at);
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(p.width, 0);
  header.writeUInt32BE(p.height, 4);
  header.set([8, 6], 8); // 8 bits per colour, with transparency
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    block("IHDR", header),
    block("IDAT", deflateSync(rows, { level: 9 })),
    block("IEND", Buffer.alloc(0)),
  ]);
}

function save(name, picture) {
  writeFileSync(new URL(`${name}.png`, FOLDER), toPng(picture));
}

// Only Genie's head, for the logo and the browser tab.
function head() {
  const all = genie("idle");
  const p = new Pixels(56);
  for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) if (all.get(x + 20, y)) p.set(x, y, all.get(x + 20, y));
  return p;
}

// ---------- All pictures ----------

mkdirSync(FOLDER, { recursive: true });
for (const [name, draw] of Object.entries(FOOD)) save(name, draw());

const sway = Array.from({ length: 12 }, (_, i) => genie("idle", (i / 12) * Math.PI * 2));
save("genie", strip([...sway, ...sway.slice(0, 11), genie("blink", -0.5)]));
save("genie-happy", genie("happy", 1));
save("genie-show", genieShow("chicken"));
save("genie-show-veg", genieShow("mango"));
save("icon", head());
save("steam", strip(Array.from({ length: 10 }, (_, i) => steam(i))));
save("scooter", strip([0, 1, 2, 3].map((i) => scooter((i * Math.PI) / 12, i % 2))));
save("street", street());
save("skyline", skyline());
save("sun", sun());
const faces = people();
for (const [name, frames] of faces) save(name, strip(frames));

console.log(`Saved ${Object.keys(FOOD).length + faces.length + 10} pictures.`);
