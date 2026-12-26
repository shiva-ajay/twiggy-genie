import { useEffect, useRef } from "react";
import { MathUtils, Mesh, OrthographicCamera, Scene, WebGLRenderer } from "three";

import { Dish, DISH_MODELS } from "../dishModels";
import { drawOutline, PICTURE_SIZE } from "../pixelPaint";

// The wished dish in 3D (three.js). It turns round and round.
// The shapes are in dishModels.ts, and the pixel look is in pixelPaint.ts.
const TURN_SECONDS = 6; // for one full turn
const START_ANGLE = -0.45; // the same side as in the drawings
const GROW_SECONDS = 0.35; // a new dish pops up
const FRAMES_PER_SECOND = 24;

type Props = {
  dish: string;
  onFail: () => void; // this browser can't show 3D
};

export default function MagicDish({ dish, onFail }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = useRef<ReturnType<typeof startShow>>(null);

  useEffect(() => {
    try {
      show.current = startShow(canvas.current!);
    } catch {
      onFail();
    }
    return () => show.current?.stop();
  }, []);

  useEffect(() => {
    show.current?.change(dish);
  }, [dish]);

  return <canvas ref={canvas} width={PICTURE_SIZE} height={PICTURE_SIZE} aria-hidden="true" />;
}

function startShow(canvas: HTMLCanvasElement) {
  // three.js draws on its own small canvas. We copy that picture and add the dark outline.
  const paper = canvas.getContext("2d", { willReadFrequently: true })!;
  const renderer = new WebGLRenderer({ alpha: true });
  renderer.setSize(PICTURE_SIZE, PICTURE_SIZE, false);

  const scene = new Scene();
  const half = PICTURE_SIZE / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 1, 1000);
  let dish = new Dish();
  let startTime = 0;
  let lastTime = 0;

  function change(name: string) {
    const model = DISH_MODELS[name];
    scene.remove(dish);
    throwAway(dish);
    dish = new Dish();
    model.build(dish);
    scene.add(dish);

    const angle = MathUtils.degToRad(model.angle);
    camera.position.set(0, model.middle + Math.sin(angle) * 300, Math.cos(angle) * 300);
    camera.lookAt(0, model.middle, 0);
    startTime = performance.now();
  }

  function draw(time: number) {
    if (time - lastTime < 1000 / FRAMES_PER_SECOND - 2) return;
    lastTime = time;
    const seconds = Math.max(time - startTime, 0) / 1000;
    dish.rotation.y = START_ANGLE + (seconds / TURN_SECONDS) * Math.PI * 2;
    dish.scale.setScalar(Math.min(0.3 + (0.7 * seconds) / GROW_SECONDS, 1));
    renderer.render(scene, camera);
    paper.clearRect(0, 0, PICTURE_SIZE, PICTURE_SIZE);
    paper.drawImage(renderer.domElement, 0, 0);
    drawOutline(paper);
  }

  // Draw only while the dish is on the screen, to save battery.
  const screenWatcher = new IntersectionObserver(([entry]) => {
    renderer.setAnimationLoop(entry.isIntersecting ? draw : null);
  });
  screenWatcher.observe(canvas);

  function stop() {
    screenWatcher.disconnect();
    renderer.setAnimationLoop(null);
    throwAway(dish);
    renderer.dispose();
  }

  return { change, stop };
}

// Frees the memory of a dish that is no longer shown.
function throwAway(dish: Dish) {
  dish.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.geometry.dispose();
    part.material.dispose();
  });
}
