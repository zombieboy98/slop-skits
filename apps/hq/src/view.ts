import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { wallClock } from "./wall-clock";
import { floor } from "./floor";
import type { Employee } from "./staff";
export function mount(
  el: HTMLDivElement,
  select: (person: Employee) => void,
  staff: Employee[],
) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const canvas = renderer.domElement;
  el.prepend(canvas);
  const scene = new T.Scene();
  const { world: office, hands, monitors, heads } = floor(staff);
  const center = (staff.length - 3) * 2.5;
  const clock = wallClock();
  office.add(clock.face);
  const sun = new T.DirectionalLight("#ffe3bf", 2.18);
  sun.position.set(center - 4, 11, 6);
  sun.target.position.x = center;
  scene.add(sun.target);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -11 - center,
    right: 11 + center,
    bottom: -10,
    top: 10,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.018;
  scene.add(office, sun, new T.HemisphereLight("#fff4fc", "#ecb0cb", 1.88));
  const camera = new T.OrthographicCamera(-10, 10, 6, -6, 0.1, 100);
  camera.position.set(3 + center, 15, 21);
  const controls = new OrbitControls(camera, canvas);
  controls.target.x = center;
  controls.target.y = 1.25;
  controls.minZoom = 0.7;
  controls.maxZoom = 4;
  controls.minPolarAngle = 0.23;
  controls.maxPolarAngle = 1.35;
  controls.saveState();
  const labels = el.querySelectorAll("button");
  function draw() {
    renderer.render(scene, camera);
    staff.forEach(({ x }, i) => {
      const pt = new T.Vector3(x, 2.95, -2.16).project(camera);
      const label = labels.item(i);
      label.style.left = (pt.x + 1) * 50 + "%";
      label.style.top = (1 - pt.y) * 50 + "%";
    });
  }
  function resize() {
    const w = el.clientWidth,
      h = el.clientHeight;
    const size = Math.max(9.6 + center, (6.45 * w) / h);
    Object.assign(camera, {
      left: -size,
      right: size,
      top: (size * h) / w,
      bottom: (-size * h) / w,
    });
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(el);
  controls.addEventListener("change", draw);
  controls.update();
  resize();
  let start = new T.Vector2();
  canvas.onpointerdown = (e) => {
    start = new T.Vector2(e.clientX, e.clientY);
  };
  function pick(e: MouseEvent) {
    const b = canvas.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - b.left) / b.width) * 2 - 1,
        1 - ((e.clientY - b.top) / b.height) * 2,
      ),
      camera,
    );
    const hit = ray.intersectObject(office)[0]?.point;
    if (hit && hit.z < 0) {
      const p = staff.find((a) => Math.abs(a.x - hit.x) < 2.5);
      return p;
    }
  }
  canvas.onpointermove = (e) => {
    canvas.style.cursor = pick(e) ? "pointer" : "";
  };
  canvas.onclick = (e) => {
    if (start.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 5) return;
    const person = pick(e);
    if (person) select(person);
  };
  let frame = 0;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  function working(active: Set<string>) {
    cancelAnimationFrame(frame);
    for (const [name, monitor] of monitors)
      monitor.material.color.set(active.has(name) ? "#5dffab" : "#938baf");
    let previous = -100;
    function animate(t: number) {
      if (t - previous > 40) {
        for (const [name, head] of heads) {
          head.rotation.x = active.has(name)
            ? 0.18 + 0.08 * Math.sin(t * 0.006)
            : 0;
          head.rotation.y = active.has(name)
            ? -0.25 + 0.23 * Math.cos(t * 0.003)
            : 0;
        }
        for (const { mesh, side, name } of hands) {
          mesh.rotation.x = active.has(name)
            ? 0.24 + side * 0.113 * Math.sin(t * 0.022)
            : 0.14;
          mesh.rotation.y = active.has(name)
            ? -side * 0.09 + 0.04 * Math.cos(t * 0.012)
            : 0;
        }
        renderer.render(scene, camera);
        previous = t;
      }
      if (active.size && !motion.matches)
        frame = requestAnimationFrame(animate);
    }
    animate(0);
  }
  let currentTime = "--:--";
  const rollover = setInterval(() => {
    if (clock.set(currentTime)) draw();
  }, 30000);
  return {
    working,
    setTime(time: string) {
      currentTime = time;
      clock.set(time);
      canvas.setAttribute("aria-label", time);
      draw();
    },
    reset() {
      controls.reset();
      draw();
    },
    zoom(factor: number) {
      camera.zoom = T.MathUtils.clamp(camera.zoom * factor, 0.7, 4);
      camera.updateProjectionMatrix();
      draw();
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      office.traverse((obj) => {
        if (
          obj instanceof T.Mesh &&
          obj.geometry instanceof T.BufferGeometry &&
          obj.material instanceof T.Material
        ) {
          obj.geometry.dispose();
          if (obj.material instanceof T.MeshBasicMaterial)
            obj.material.map?.dispose();
          obj.material.dispose();
        }
      });
      clearInterval(rollover);
      sun.shadow.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
