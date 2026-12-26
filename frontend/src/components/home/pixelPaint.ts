// Makes 3D shapes look like our pixel pictures: a few colours from dark to bright, a dot
// pattern between them, and light from the top left. The same rules as in art/pixels.mjs.
import { Color, DoubleSide, LinearSRGBColorSpace, ShaderMaterial } from "three";

export const PICTURE_SIZE = 104; // the dish is drawn this small, and then shown bigger
const OUTLINE = [58, 22, 38]; // dark brown

// How the light falls: on a ball, on the side of a bowl, or on a dosa with its dark rings.
const LIGHTS = { ball: 0, bowl: 1, dosa: 2 };

const VERTEX = `
  varying vec3 direction; // where the surface looks, seen from the camera
  varying vec3 place;
  void main() {
    vec4 point = vec4(position, 1.0);
    vec3 side = normal;
    #ifdef USE_INSTANCING
      point = instanceMatrix * point;
      side = mat3(instanceMatrix) * side;
    #endif
    place = point.xyz;
    direction = normalMatrix * side;
    gl_Position = projectionMatrix * modelViewMatrix * point;
  }
`;

const FRAGMENT = `
  uniform vec3 colors[5];
  uniform float count;
  uniform int light;
  uniform bool shiny;
  varying vec3 direction;
  varying vec3 place;
  const float DOTS[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);

  void main() {
    vec3 d = normalize(gl_FrontFacing ? direction : -direction);
    float bright = 0.28 + 0.72 * dot(d, vec3(-0.45, 0.6, 0.55));
    if (light == 1) bright = 0.95 - abs(d.x + 0.4) * 0.75 + min(d.y, 0.0) * 0.4;
    if (light == 2) {
      bright = 0.86 - abs(d.y - 0.45) * 0.55;
      if (sin(place.x * 0.42 + atan(place.y, place.z)) > 0.72) bright -= 0.28;
    }

    // Pick a colour. Between two colours, a pattern of dots mixes them.
    float level = clamp(bright, 0.0, 1.0) * (count - 1.0);
    ivec2 dot4 = ivec2(gl_FragCoord.xy) % 4;
    float limit = 0.25 + 0.5 * (DOTS[dot4.y * 4 + dot4.x] + 0.5) / 16.0;
    int index = int(floor(level)) + (fract(level) > limit ? 1 : 0);
    gl_FragColor = vec4(colors[min(index, int(count) - 1)], 1.0);

    if (shiny && dot(d, normalize(vec3(-0.45, 0.55, 0.7))) > 0.965)
      gl_FragColor = vec4(1.0, 0.9, 0.76, 1.0);
  }
`;

// One colour, or a list from dark to bright.
export function paint(colors: string | string[], light: keyof typeof LIGHTS = "ball", shiny = false) {
  const list = [colors].flat();
  const five = Array.from({ length: 5 }, (_, i) => list[Math.min(i, list.length - 1)]);
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: DoubleSide,
    uniforms: {
      colors: { value: five.map((color) => new Color().setStyle(color, LinearSRGBColorSpace)) },
      count: { value: list.length },
      light: { value: LIGHTS[light] },
      shiny: { value: shiny },
    },
  });
}

// Every empty pixel next to a filled one becomes dark, like in the drawings.
export function drawOutline(paper: CanvasRenderingContext2D) {
  const image = paper.getImageData(0, 0, PICTURE_SIZE, PICTURE_SIZE);
  const before = image.data.slice(); // red, green, blue, alpha, red...
  const isFilled = (x: number, y: number) =>
    x >= 0 && x < PICTURE_SIZE && before[(y * PICTURE_SIZE + x) * 4 + 3] > 0; // outside: undefined
  for (let y = 0; y < PICTURE_SIZE; y++)
    for (let x = 0; x < PICTURE_SIZE; x++) {
      const touches =
        isFilled(x - 1, y) || isFilled(x + 1, y) || isFilled(x, y - 1) || isFilled(x, y + 1);
      if (!isFilled(x, y) && touches) image.data.set([...OUTLINE, 255], (y * PICTURE_SIZE + x) * 4);
    }
  paper.putImageData(image, 0, 0);
}
