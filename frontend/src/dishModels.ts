// The 3D dishes on the home page. They have the same parts, sizes and colours as the
// drawings in art/food.mjs, so they look the same, but you can walk around them.
// One unit is one pixel. x goes right, y goes up, z comes towards you.
import {
  BoxGeometry,
  type BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  Object3D,
  type ShaderMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";

import { paint } from "./pixelPaint";

// From dark to bright.
const STEEL = ["#5d6b80", "#a9b6c6", "#d3dce6", "#f7fbff"];
const TEAL_CLAY = ["#0c4a52", "#12707a", "#1c9ca3", "#4fcdc8", "#b2f5e6"];
const COPPER = ["#5e2413", "#8f3d1b", "#c4622a", "#e98f45", "#ffc37d"];
const BLUE_CLAY = ["#1c2f6b", "#29479a", "#3d6bcb", "#6d9cf0", "#b6d2ff"];
const GREEN_GLASS = ["#1c5c33", "#2f8b3e", "#58b64e", "#a5e36f", "#e3ffb8"];
const FRIED = ["#8a3f0e", "#bd6413", "#e39122", "#f8bd45", "#ffe58d"];
const CHICKEN = ["#7a2410", "#a83c15", "#d5641f", "#f29a44", "#ffcf86"];
const JAMUN = ["#3f1206", "#6b230c", "#983d14", "#c9682a", "#f2a866"];
const CRISP = ["#93470e", "#c57419", "#eca233", "#ffcb5c", "#ffeaa6"];
const NOODLE = ["#8f4710", "#d58a1f", "#f3b233", "#ffd566", "#ffe99a"];
const POTATO = ["#d99a16", "#ffcf3f", "#fff0a0"];
const LEAF = ["#1e6b34", "#3fa34d", "#8ed46b"];
const RED = ["#a81f16", "#f0543c"];
const GREEN = ["#1e6b34", "#57bd55"];
const ORANGE = ["#b34a00", "#ff9a30"];
const BONE = ["#cdb68c", "#f3e3c3", "#fffaf0"];

type Place = [x: number, y: number, z: number];

// `middle` is the height that goes to the middle of the picture. `angle` says how far from
// above you look, in degrees. Both are different for a flat plate and a deep bowl.
type Model = { build: (dish: Dish) => void; middle: number; angle: number };

export const DISH_MODELS: Record<string, Model> = {
  "Pani Puri": {
    middle: 9,
    angle: 36,
    build(dish) {
      dish.plate(46, BLUE_CLAY);
      dish.bowl([0, 2, 0], 18.5, 21, GREEN_GLASS, ["#e6fff0", "#ffffff"], "#63b530");
      dish.leaf([-6, 21, 2]);
      dish.leaf([5, 21, -3]);
      dish.leaf([3, 21, 6]);
      dish.ball([0, 21, -2], 1.3, "#ffd22e");
      circle(7, 31.5).forEach(({ x, z, angle }, index) => {
        dish.flat([x + 1.5, 2.3, z + 1.5], 10.5, BLUE_CLAY[1]); // its shadow
        dish.ball([x, 11, z], 10.2, FRIED);
        if (index === 0) return; // one is still closed
        const puri = dish.part([x, 19, z], angle);
        puri.ball([0, 0, 0], 7.6, FRIED[0], [1, 0.25, 1]); // the hole in the top
        puri.ball([0, 0.5, 0], 6.3, ["#3f6d12", "#5c8f1d", "#7db32e"], [1, 0.3, 1]);
        puri.ball([-2, 1.6, 0], 3, ["#b98519", "#f0c640", "#fff0a0"]);
        puri.ball([2.8, 1.5, 1], 2.4, ["#7a3b16", "#b9672a", "#eaa35a"]);
        puri.ball([0, 2, 3.4], 1.1, "#d62f22");
        puri.ball([0.5, 2, -3.4], 1.1, "#c9f07f");
      });
    },
  },

  "Masala Dosa": {
    middle: 14,
    angle: 32,
    build(dish) {
      dish.bananaLeaf();
      // The roll: thin at one end, wide at the other. Seen from both ends, it is filled.
      const roll = dish.part([0, 2, -8], 0);
      roll.dosa(-42, 42, 9, 14);
      const chutneys: [number, string, string][] = [
        [-26, "#f7f6ea", "#3fa34d"],
        [0, "#d63a22", "#ff8a5c"],
        [26, "#c9741a", "#ffc05c"],
      ];
      for (const [x, color, bits] of chutneys) {
        dish.flat([x + 1, 2.4, 20], 10, "#1b6a3a");
        dish.bowl([x, 2, 19], 11, 10, STEEL, [STEEL[1], STEEL[3]], color);
        for (const spot of circle(4, 4)) dish.ball([x + spot.x, 11, 19 + spot.z], 0.9, bits);
      }
      dish.leaf([24, 11, 18]);
    },
  },

  "Hyderabadi Chicken Biryani": {
    middle: 23,
    angle: 22,
    build(dish) {
      dish.bowl([0, -4, 0], 36, 34, COPPER, [COPPER[1], COPPER[4]], COPPER[0]);
      dish.stripe(-4, 36, 34, 21, 2, COPPER[1]);
      for (const { x, z, angle } of circle(22, bowlRadius(36, 34, 16) - 0.4))
        dish.box([x, 12, z], [1.4, 2, 2], COPPER[4], angle);
      for (const side of [-1, 1]) dish.handle([side * 38, 23, 0]);
      dish.rice([0, 27, 0], 31, 24);
      dish.chickenLeg([-9, 47, 10], 3.7); // the bones look out of the rice
      dish.chickenLeg([6, 48, -12], 1.1);
      dish.ball([18, 44, 9], 8, CHICKEN, [1, 0.85, 1]);
      dish.halfEgg([7, 50, 2]);
      for (const { x, z } of circle(7, 23)) dish.leaf([x, 44, z]);
      for (const { x, z, angle } of circle(9, 19)) // fried onion
        dish.box([x, 46.6, z], [5, 1.2, 1.2], "#7c3513", angle + 1);
    },
  },

  "Veg Hakka Noodles": {
    middle: 38,
    angle: 24,
    build(dish) {
      dish.bowl([0, -5, 0], 38, 37, BLUE_CLAY, [BLUE_CLAY[1], "#ffffff"], "#6b3010");
      dish.wave(-5, 38, 37, 18);
      dish.noodles();
      dish.strip([-20, 42, 8], RED, 0.6);
      dish.strip([16, 45, 10], GREEN, 2.4);
      dish.strip([-3, 43, 21], ORANGE, 0.1);
      dish.strip([-14, 45, -14], GREEN, 1.2);
      dish.strip([18, 44, -14], RED, 2);
      dish.strip([-25, 41, -4], ORANGE, 1.6);
      dish.leaf([2, 47, 12]);
      dish.leaf([-10, 48, -3]);
      // The noodles hang between the two sticks.
      for (const z of [-3.5, 3.5]) dish.stick([1, stickHeight(1), z], [42, stickHeight(42), z * 1.6]);
    },
  },

  "Gulab Jamun": {
    middle: 25,
    angle: 22,
    build(dish) {
      dish.bowl([0, -6, 0], 38, 35, TEAL_CLAY, ["#12707a", "#e4fbf6"], "#e58a1c");
      dish.stripe(-6, 38, 35, 19, 2, "#ffd166");
      for (const { x, z } of circle(24, 30)) dish.ball([x, 26, z], 1.1, "#ffc354"); // syrup
      const jamuns: Place[] = circle(4, 17.5).map(({ x, z }) => [x, 32, z]);
      for (const [x, y, z] of [...jamuns, [0, 48, 0] as Place]) {
        if (y < 40) dish.flat([x, 26.2, z], 13.5, "#a8480c"); // it sits in the syrup
        dish.ball([x, y, z], 13.5, JAMUN, [1, 0.92, 1], true);
        const top = y + 12;
        for (const [dx, dz] of [[-3, 1], [3, 3], [1, -4]]) // pistachios
          dish.ball([x + dx, top - 0.4, z + dz], 1.5, ["#6fae2e", "#c9f07f"], [1.3, 0.7, 1]);
      }
      for (const { x, z, angle } of circle(4, 17.5)) // silver leaf
        dish.box([x * 1.25, 43, z * 1.25], [4, 0.8, 1.6], "#f4f7ff", angle);
    },
  },
};

// The same distance from each other, on a circle.
function circle(count: number, radius: number) {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + 0.4;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, angle: -angle };
  });
}

// "Random" numbers that are the same every time, so a dish always looks the same.
function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

// A dish is a group of shapes. Every function adds one part.
export class Dish extends Group {
  // A smaller group inside, for things that belong together.
  part(place: Place, turn: number) {
    const part = new Dish();
    part.position.set(...place);
    part.rotation.y = turn;
    this.add(part);
    return part;
  }

  shape(geometry: BufferGeometry, material: ShaderMaterial, place: Place = [0, 0, 0]) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...place);
    this.add(mesh);
    return mesh;
  }

  ball(place: Place, radius: number, colors: string | string[], stretch: Place = [1, 1, 1], shiny = false) {
    const material = paint(colors, "ball", shiny);
    this.shape(new SphereGeometry(radius, 24, 16), material, place).scale.set(...stretch);
  }

  box(place: Place, size: Place, colors: string | string[], turn = 0) {
    this.shape(new BoxGeometry(...size), paint(colors), place).rotation.y = turn;
  }

  // A flat circle that looks up.
  flat(place: Place, radius: number, color: string) {
    this.shape(new CircleGeometry(radius, 48), paint(color), place).rotation.x = -Math.PI / 2;
  }

  // Turns a line around the middle, like a potter's wheel. The points are [radius, height].
  round(points: [number, number][], material: ShaderMaterial, place: Place = [0, 0, 0]) {
    const line = points.map(([radius, height]) => new Vector2(radius, height));
    this.shape(new LatheGeometry(line, 64), material, place);
  }

  plate(radius: number, colors: string[]) {
    this.round([[0, -5], [radius * 0.9, -5], [radius, 1]], paint(colors[0]));
    this.round([[radius, 0.6], [radius, 2.5], [radius - 2, 3], [radius * 0.82, 2]], paint(colors[3]));
    this.round([[radius * 0.82, 2], [radius * 0.78, 1.8]], paint(colors[1]));
    this.flat([0, 1.9, 0], radius * 0.79, colors[2]);
  }

  bowl(place: Place, radius: number, height: number, colors: string[], rim: string[], inside: string) {
    const side: [number, number][] = [];
    for (let i = 0; i <= 24; i++) {
      const far = Math.sin((i / 24) * (Math.PI / 2)); // more points near the edge
      side.push([far * radius, bowlHeight(far, height)]);
    }
    this.round(side, paint(colors, "bowl"), place);
    this.round([[radius, height - 1], [radius + 0.4, height + 0.8]], paint(rim[0]), place);
    this.round([[radius + 0.4, height + 0.8], [radius - 2.8, height + 0.8]], paint(rim[1]), place);
    this.round([[radius - 2.8, height + 0.8], [radius - 3.2, height - 4]], paint(rim[0]), place);
    this.flat([place[0], place[1] + height - 3, place[2]], radius - 3, inside);
  }

  // A painted line around a bowl. `y` counts from the bottom of the bowl.
  stripe(bottom: number, radius: number, height: number, y: number, width: number, color: string) {
    const low = bowlRadius(radius, height, y) + 0.3;
    const high = bowlRadius(radius, height, y + width) + 0.3;
    this.round([[low, y], [high, y + width]], paint(color), [0, bottom, 0]);
  }

  // The white zigzag on the noodle bowl.
  wave(bottom: number, radius: number, height: number, y: number) {
    const points = [];
    for (let i = 0; i <= 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      const up = y + (i % 2) * 4;
      const far = bowlRadius(radius, height, up);
      points.push(new Vector3(Math.cos(angle) * far, bottom + up, Math.sin(angle) * far));
    }
    this.tube(points, 0.6, "#ffffff", 300);
  }

  handle(place: Place) {
    this.shape(new TorusGeometry(4.6, 1.9, 10, 24), paint(COPPER), place);
  }

  tube(points: Vector3[], thickness: number, colors: string | string[], steps = 40) {
    this.shape(new TubeGeometry(new CatmullRomCurve3(points), steps, thickness, 6), paint(colors));
  }

  leaf(place: Place) {
    this.ball(place, 2.6, LEAF, [1, 0.5, 0.7]);
    this.ball([place[0] + 2, place[1], place[2] + 2], 1.8, LEAF, [0.8, 0.5, 1]);
  }

  // A cut vegetable.
  strip(place: Place, colors: string[], turn: number) {
    this.box(place, [11, 2.6, 2.8], colors, turn);
  }

  stick(from: Place, to: Place) {
    const start = new Vector3(...from);
    const end = new Vector3(...to);
    const mesh = this.shape(
      new CylinderGeometry(1.7, 1.3, start.distanceTo(end), 8),
      paint(["#7a2b16", "#c9572c", "#e07a45"]),
    );
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.sub(start).normalize());
  }

  chickenLeg(place: Place, turn: number) {
    const leg = this.part(place, turn);
    leg.ball([0, 0, 0], 10, CHICKEN, [1.1, 0.8, 0.85]);
    leg.ball([8, 2.5, 0], 6.5, CHICKEN, [1.1, 0.85, 0.85]);
    leg.box([15, 5, 0], [9, 2.6, 2.6], BONE);
    leg.ball([20, 6, 1.6], 2.3, BONE);
    leg.ball([20, 6, -1.6], 2.3, BONE);
    for (const [x, z] of [[-4, 4], [1, -4], [4, 3], [-2, 0]]) leg.ball([x, 7.2, z], 0.9, CHICKEN[0]);
  }

  halfEgg(place: Place) {
    const egg = this.part(place, 0.5);
    egg.rotation.x = 0.35;
    egg.ball([0, 0, 0], 7, ["#c9b9a4", "#e9dfcf", "#fffdf6"], [1.15, 0.7, 1]);
    egg.ball([0, 3.6, 0], 3.6, ["#e88a12", "#ffc02e", "#fff0a8"], [1, 0.55, 1]);
  }

  // A round heap with many small grains on it.
  rice(place: Place, radius: number, height: number) {
    this.ball(place, radius, "#b8701f", [1, height / radius, 1]);
    const GRAINS = 150; // of every colour
    const next = random(11);
    const colors = ["#f0a62e", "#f0a62e", "#ffd977", "#ffd977", "#ffd977", "#fff6d8", "#fff6d8", "#f58a1f"];
    const helper = new Object3D();
    for (const color of colors) {
      const grains = new InstancedMesh(new BoxGeometry(3.6, 1.3, 1.3), paint(color), GRAINS);
      for (let i = 0; i < GRAINS; i++) {
        const angle = next() * Math.PI * 2;
        const up = next(); // 0 = at the edge, 1 = on the top
        const far = Math.sqrt(1 - up * up);
        helper.position.set(
          place[0] + Math.cos(angle) * far * radius,
          place[1] + up * height + 0.4,
          place[2] + Math.sin(angle) * far * radius,
        );
        helper.rotation.set(next() - 0.5, next() * 6, next() - 0.5);
        helper.updateMatrix();
        grains.setMatrixAt(i, helper.matrix);
      }
      this.add(grains);
    }
  }

  noodles() {
    const radius = 33;
    const heapHeight = (x: number, z: number) =>
      32 + 13 * Math.sqrt(Math.max(0, 1 - (x * x + z * z) / (radius * radius)));
    this.ball([0, 30.5, 0], radius, "#a45412", [1, 13 / radius, 1]);

    // Loops that lie on the heap.
    const next = random(4);
    for (let i = 0; i < 60; i++) {
      const size = 7 + next() * 9;
      const angle = i * 2.4; // spreads them evenly, like the seeds of a sunflower
      const far = next() ** 0.35 * (radius - size + 1); // more of them near the edge
      const from = next() * 6;
      const points = [];
      for (let step = 0; step <= 12; step++) {
        const turn = from + (step / 12) * 4.8;
        const x = Math.cos(angle) * far + Math.cos(turn) * size;
        const z = Math.sin(angle) * far + Math.sin(turn) * size;
        points.push(new Vector3(x, heapHeight(x, z) + (i % 4) * 0.8, z));
      }
      this.tube(points, 1.35, NOODLE);
    }

    // Noodles that hang from the chopsticks.
    for (let i = 0; i < 12; i++) {
      const x = 5 + (i % 6) * 2.9;
      const z = i < 6 ? -2.6 : 2.6;
      const points = [0, 1, 2, 3, 4].map((step) => {
        const wave = Math.sin(step * 1.4 + i) * 1.1;
        const y = 42 + ((stickHeight(x) - 42) * step) / 4;
        return new Vector3(x + wave - (4 - step) * 0.9, y, z * (2 - step * 0.1));
      });
      this.tube(points, 1.2, NOODLE);
    }
    for (let i = 0; i < 6; i++) { // over the sticks
      const x = 5 + i * 2.9;
      const top = stickHeight(x) + 2.4;
      this.tube(
        [new Vector3(x, top - 3, -5), new Vector3(x, top, -2.6), new Vector3(x, top, 2.6), new Vector3(x, top - 3, 5)],
        1.2,
        NOODLE,
        12,
      );
    }
  }

  bananaLeaf() {
    const corners = [[-45, 2], [-38, -20], [-10, -29], [28, -26], [44, -8], [38, 22], [4, 32], [-32, 26]];
    const shape = new Shape(corners.map(([x, y]) => new Vector2(x, y)));
    const leaf = new ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false });
    this.shape(leaf, paint("#2c8a46")).rotation.x = Math.PI / 2;
    this.children.at(-1)!.position.y = 1.6;
    for (let x = -36; x <= 36; x += 6) // the lines of the leaf
      this.box([x, 1.7, 2], [1, 0.4, 40], "#4dae57", 0.25);
    this.box([0, 1.9, 5], [78, 0.8, 1.4], "#b6ea8b");
  }

  dosa(from: number, to: number, thin: number, wide: number) {
    const length = to - from;
    const y = wide; // it lies on the leaf
    const roll = this.shape(new CylinderGeometry(wide, thin, length, 48, 1, true), paint(CRISP, "dosa"));
    // The dark rings need a roll that already lies on its side.
    roll.geometry.rotateZ(-Math.PI / 2);
    roll.position.y = y;
    roll.rotation.z = (wide - thin) / length; // the thin end lies lower
    this.box([0, 3.2, 10.5], [length - 8, 0.9, 0.9], CRISP[1], 0.04); // the folded edge
    for (const [x, size] of [[from, thin], [to, wide]]) {
      const side = Math.sign(x);
      const end = this.part([x, y + (side * (wide - thin)) / 2, 0], 0);
      const ring = (radius: number, out: number, color: string) => {
        const mesh = end.shape(new CircleGeometry(radius, 32), paint(color), [side * out, 0, 0]);
        mesh.rotation.y = Math.PI / 2;
      };
      ring(size, 0, CRISP[0]);
      ring(size - 1.2, 0.2, CRISP[3]);
      ring(size - 2.6, 0.4, "#c98a14");
      for (const spot of [...circle(6, size * 0.52), { x: 0, z: 0 }])
        end.ball([side * 0.6, spot.x, spot.z], size * 0.24, POTATO);
      end.ball([side * 3, size * 0.3, size * 0.2], 1.2, "#3fa34d");
      end.ball([side * 3, -size * 0.35, -size * 0.3], 1.2, "#3fa34d");
    }
  }
}

// The chopsticks go up to the right.
function stickHeight(x: number) {
  return 60 + x * 0.29;
}

// The side of a bowl: `far` goes from 0 in the middle to 1 at the edge.
function bowlHeight(far: number, height: number) {
  return height * (1 - (1 - far * far) ** 0.42);
}

// The other way round: how wide is the bowl at this height?
function bowlRadius(radius: number, height: number, y: number) {
  return radius * Math.sqrt(1 - (1 - y / height) ** (1 / 0.42));
}
