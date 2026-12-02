import { useEffect, useRef } from "react";
import { advance, burst, createScene, place, pointAt, toWorld, uniforms } from "./molecules/scene";
import { createRenderer } from "./molecules/shader";

// The wavy lines behind the molecules, as on the sheet's bands.
const LINES = Array.from({ length: 46 }, (_, line) => {
  const y0 = line * 16 - 20;
  let d = `M-10 ${y0}`;
  for (let x = 0; x <= 1010; x += 20) {
    const y = y0 + 9 * Math.sin(x / 70 + line * 0.35) + 5 * Math.sin(x / 23 - line * 0.9);
    d += `L${x} ${y.toFixed(1)}`;
  }
  return d;
});

// The backdrop of the first two steps: gold molecules that flee the pointer
// and melt into each other, then into the Zcash shield.
//
// `stage` is the box they gather in. `progress` is the mix, 0 to 1.
// `forming` turns them into the shield; `onFormed` is called once it is
// made. `onDrawing` says whether the molecules are drawn at all: without
// WebGL, or once the canvas is lost, the page shows the shield as a
// picture instead, and a shield asked for is made at once.
//
// The molecules only follow the pointer. Nothing of the wallet's
// randomness goes into the drawing.
function Molecules({ stage, progress, forming, onFormed, onDrawing }) {
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const loopRef = useRef({ wake: () => {}, drawing: false });
  const formedRef = useRef(onFormed);
  const drawingRef = useRef(onDrawing);
  useEffect(() => {
    formedRef.current = onFormed;
    drawingRef.current = onDrawing;
  }, [onFormed, onDrawing]);

  if (!sceneRef.current) sceneRef.current = createScene();

  useEffect(() => {
    const canvas = canvasRef.current;
    const scene = sceneRef.current;
    const renderer = canvas ? createRenderer(canvas) : null;
    const loop = loopRef.current;
    loop.drawing = Boolean(renderer);
    if (drawingRef.current) drawingRef.current(loop.drawing);
    // A canvas that draws nothing leaves the page: a lost one can be
    // painted white by the browser, over the whole background.
    const off = () => {
      if (canvas) canvas.classList.add("is-off");
    };
    if (!renderer) {
      off();
      return undefined;
    }

    const reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const still = () => Boolean(reduce && reduce.matches);
    const dpr = window.devicePixelRatio || 1;
    const maxScale = Math.min(dpr, 1.5);
    const minScale = 0.35;
    let scale = maxScale;
    // Still too slow at the lowest resolution: draw only when something moves.
    let calm = false;
    let width = 0;
    let height = 0;
    let running = false;
    let last = 0;
    let frames = 0;
    let spent = 0;
    let frameId = 0;

    const box = () => canvas.getBoundingClientRect();
    const fit = () => {
      const area = box();
      const w = Math.max(1, Math.round(area.width * scale));
      const h = Math.max(1, Math.round(area.height * scale));
      if (w !== width || h !== height) {
        width = w;
        height = h;
        canvas.width = w;
        canvas.height = h;
      }
      const target = stage && stage.current;
      if (target) {
        const r = target.getBoundingClientRect();
        const centre = toWorld(r.left + r.width / 2, r.top + r.height / 2, area);
        const edge = toWorld(r.left + r.width, r.top + r.height / 2, area);
        place(scene, centre, (edge[0] - centre[0]) * 0.84);
      }
    };

    const stop = () => {
      running = false;
      cancelAnimationFrame(frameId);
    };
    const lose = () => {
      stop();
      off();
      loop.drawing = false;
      if (drawingRef.current) drawingRef.current(false);
      if (scene.forming && formedRef.current) formedRef.current();
    };

    const frame = (now) => {
      if (document.hidden) {
        running = false;
        return;
      }
      if (renderer.lost()) {
        lose();
        return;
      }
      // A slow machine draws at most 15 frames a second, so that the page
      // around stays quick to answer.
      if (calm && now - last < 66) {
        frameId = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(calm ? 1 / 10 : 1 / 30, (now - last) / 1000);
      last = now;
      const time = now / 1000;
      fit();
      const { moving, formedNow } = advance(scene, dt, time, still(), calm);
      renderer.draw(width, height, time, uniforms(scene));
      if (formedNow && formedRef.current) formedRef.current();
      // The resolution follows the machine: down when frames are slow, up
      // when there is room. A software renderer can be slow even at the
      // lowest: then the molecules stop floating on their own.
      spent += dt;
      frames += 1;
      if (frames === 12) {
        const ms = (spent / frames) * 1000;
        if (ms > 24 && scale > minScale) scale = Math.max(minScale, scale * 0.7);
        else if (ms > 30) calm = true;
        else if (ms < 14 && scale < maxScale) scale = Math.min(maxScale, scale * 1.1);
        spent = 0;
        frames = 0;
      }
      if (moving) frameId = requestAnimationFrame(frame);
      else running = false;
    };
    const wake = () => {
      if (running || document.hidden || !loop.drawing) return;
      running = true;
      last = performance.now();
      frameId = requestAnimationFrame(frame);
    };
    loop.wake = wake;

    const onMove = (event) => {
      pointAt(scene, ...toWorld(event.clientX, event.clientY, box()), performance.now() / 1000);
      wake();
    };
    const onDown = (event) => {
      onMove(event);
      burst(scene);
    };
    const onLeave = () => {
      scene.pointer.on = false;
    };
    const onVisible = () => {
      if (!document.hidden) wake();
    };
    const onLost = (event) => {
      event.preventDefault();
      lose();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("resize", wake);
    window.addEventListener("scroll", wake, { passive: true });
    canvas.addEventListener("webglcontextlost", onLost);
    if (reduce && reduce.addEventListener) reduce.addEventListener("change", wake);
    fit();
    wake();

    return () => {
      stop();
      loop.wake = () => {};
      loop.drawing = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("resize", wake);
      window.removeEventListener("scroll", wake);
      canvas.removeEventListener("webglcontextlost", onLost);
      if (reduce && reduce.removeEventListener) reduce.removeEventListener("change", wake);
      renderer.destroy();
    };
  }, [stage]);

  useEffect(() => {
    sceneRef.current.progress = progress;
    loopRef.current.wake();
  }, [progress]);

  useEffect(() => {
    if (!forming) return;
    const scene = sceneRef.current;
    if (!loopRef.current.drawing) {
      // Nothing drawn, nothing to wait for.
      scene.morph = 1;
      if (formedRef.current) formedRef.current();
      return;
    }
    scene.forming = true;
    loopRef.current.wake();
  }, [forming]);

  return (
    <div className="molecules" aria-hidden="true">
      <svg className="guilloche" viewBox="0 0 1000 700" preserveAspectRatio="none">
        {LINES.map((d, index) => (
          <path key={index} d={d} />
        ))}
      </svg>
      <canvas ref={canvasRef} />
    </div>
  );
}

export default Molecules;