// A small pixel-art kit. Whole pixels only: no smooth paths, no see-through colours.
// A "ramp" is a list of colours from dark to bright. Shapes are lit from the top left.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16);

export function random(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

export class Pixels {
  constructor(width, height = width) {
    this.width = width;
    this.height = height;
    this.data = new Array(width * height).fill(null);
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    return this.data[y * this.width + x];
  }
  set(x, y, color) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data[y * this.width + x] = color;
  }
  rect(x, y, w, h, color) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color);
  }
  // Picks a colour from a ramp. Dithers between two neighbours.
  shade(x, y, ramp, light) {
    const level = Math.max(0, Math.min(ramp.length - 1, light * (ramp.length - 1)));
    const low = Math.floor(level);
    const up = level - low > 0.25 + 0.5 * BAYER[(y & 3) * 4 + (x & 3)] ? 1 : 0;
    this.set(x, y, ramp[Math.min(low + up, ramp.length - 1)]);
  }
  each(cx, cy, rx, ry, visit) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny < 0.985) visit(x, y, nx, ny);
      }
  }
  disc(cx, cy, rx, ry, color) {
    this.each(cx, cy, rx, ry, (x, y) => this.set(x, y, color));
  }
  ball(cx, cy, rx, ry, ramp) {
    this.each(cx, cy, rx, ry, (x, y, nx, ny) => {
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      this.shade(x, y, ramp, 0.28 + 0.85 * (-0.45 * nx - 0.6 * ny + 0.55 * nz) * 0.85);
    });
  }
  // An upright bowl or pot: an oval opening with a rounded body below it.
  bowl(cx, cy, rx, ry, depth, body, rim, inside) {
    for (let x = Math.ceil(cx - rx); x <= cx + rx; x++) {
      const n = (x - cx) / rx;
      const bottom = cy + (ry + depth) * Math.pow(1 - n * n, 0.42);
      for (let y = Math.round(cy); y <= bottom; y++) {
        const down = (y - cy) / (depth + ry);
        this.shade(x, y, body, 0.95 - Math.abs(n + 0.4) * 0.75 - down * 0.35);
      }
    }
    this.disc(cx, cy, rx, ry, rim[0]);
    this.disc(cx, cy - 1, rx - 1, ry - 1, rim[1]);
    this.disc(cx, cy, rx - 3, ry - 2, inside);
  }
  plate(cx, cy, rx, ry, ramp) {
    this.disc(cx, cy + 3, rx, ry, ramp[0]);
    this.disc(cx, cy, rx, ry, ramp[2]);
    this.disc(cx - 1, cy - 1, rx - 2, ry - 1.5, ramp[3]);
    this.disc(cx, cy, rx * 0.8, ry * 0.76, ramp[1]);
    this.disc(cx, cy + 1, rx * 0.78, ry * 0.74, ramp[2]);
  }
  line(x0, y0, x1, y1, color, size = 1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / steps);
      const y = Math.round(y0 + ((y1 - y0) * i) / steps);
      this.rect(x, y, size, size, color);
    }
  }
  // Draws through points on a curve, such as a noodle: dark edge below, light on top.
  strand(point, colors, size = 2, steps = 90) {
    for (const [offset, color] of [[1, colors[0]], [0, colors[1]]])
      for (let i = 0; i <= steps; i++) {
        const [x, y] = point(i / steps);
        this.rect(Math.round(x), Math.round(y) + offset, size, size, color);
      }
    for (let i = 0; i <= steps; i++) {
      const [x, y] = point(i / steps);
      this.set(Math.round(x), Math.round(y), colors[2]);
    }
  }
  poly(points, paint) {
    const ys = points.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      const cuts = [];
      points.forEach(([x0, y0], i) => {
        const [x1, y1] = points[(i + 1) % points.length];
        if (y0 <= y !== y1 <= y) cuts.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      });
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2)
        for (let x = Math.round(cuts[i]); x <= cuts[i + 1]; x++)
          typeof paint === "function" ? paint(x, y) : this.set(x, y, paint);
    }
  }
  box(x, y, w, h, top, ramp) {
    // A cut piece of food: a bright top face and two darker sides.
    this.rect(x, y, w, h, ramp[2]);
    this.rect(x, y, w, 1, ramp[3]);
    this.rect(x, y, 1, h, ramp[3]);
    this.rect(x, y + h, w, top, ramp[1]);
    this.rect(x + w - 1, y + 1, 1, h + top - 1, ramp[0]);
  }
  leaf(x, y, colors = ["#1e6b34", "#3fa34d", "#8ed46b"]) {
    this.rect(x, y + 1, 5, 2, colors[0]);
    this.rect(x + 1, y, 3, 2, colors[1]);
    this.set(x + 1, y, colors[2]);
    this.set(x + 2, y + 3, colors[0]);
    this.set(x + 4, y, colors[1]);
  }
  outline(color) {
    const before = this.data.slice();
    const filled = (x, y) =>
      x >= 0 && y >= 0 && x < this.width && y < this.height && before[y * this.width + x];
    for (let y = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++)
        if (!filled(x, y) && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)))
          this.set(x, y, color);
    return this;
  }
  stamp(other, dx, dy) {
    for (let y = 0; y < other.height; y++)
      for (let x = 0; x < other.width; x++) {
        const color = other.get(x, y);
        if (color) this.set(x + dx, y + dy, color);
      }
  }
}
