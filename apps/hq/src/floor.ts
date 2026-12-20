import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { deskPlate } from "./wall-clock";
import type { Employee } from "./staff";
export function floor(staff: Employee[]) {
  const world = new T.Group();
  const heads = new Map<string, T.Mesh>();
  const hands: { mesh: T.Mesh; side: number; name: string }[] = [];
  const monitors = new Map<
    string,
    T.Mesh<T.BoxGeometry, T.MeshBasicMaterial>
  >();
  const parts: T.BufferGeometry[] = [];
  const ink = "#292337",
    wood = "#a66444",
    paper = "#fff0ca",
    oak = "#eaa969",
    plum = "#57445c";
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    angle = 0,
  ) {
    const g = new T.BoxGeometry(w, h, d);
    g.rotateY(angle);
    g.translate(x, y, z);
    const c = new T.Color(color);
    const colors = new T.BufferAttribute(new Float32Array(72), 3);
    for (let i = 0; i < 24; i++) colors.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute("color", colors);
    parts.push(g);
  }
  function plant(x: number, z: number, y = 0, s = 1) {
    box(x, y + 0.27 * s, z, 0.59 * s, 0.54 * s, 0.59 * s, "#d17450");
    box(x, y + 0.5 * s, z, 0.68 * s, 0.12 * s, 0.68 * s, "#ffb576");
    for (let i = 0; i < 7; i++)
      box(
        x + Math.sin(i * 2) * 0.25 * s,
        y + 0.77 * s,
        z + Math.cos(i * 2) * 0.22 * s,
        0.21 * s,
        (0.51 + (i % 3) * 0.32) * s,
        0.23 * s,
        i % 2 ? "#45996c" : "#89c867",
        i,
      );
  }
  function table(x: number, z: number, w: number, d: number, h = 0.92) {
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        box(
          x + a * (w / 2 - 0.16),
          h / 2,
          z + b * (d / 2 - 0.14),
          0.12,
          h,
          0.12,
          ink,
        );
    box(x, h, z, w, 0.14, d, oak);
  }
  const extra = staff.length - 3,
    center = extra * 2.5,
    width = 15.6 + extra * 5;
  box(center, -0.32, 0, width, 0.62, 8.8, ink);
  box(center, -0.17, 0, width - 0.05, 0.18, 8.76, wood);
  const boards = 5 + extra * 2,
    plank = (width - 0.2) / boards;
  for (let j = 0; j < 22; j++)
    for (let i = 0; i < boards; i++)
      box(
        -7.7 + (i + 0.5) * plank,
        0,
        -4.095 + j * 0.39,
        plank - 0.013,
        0.08,
        0.381,
        ["#ca8d65", "#d99c70", "#dfaa7d", "#ce966c"][(i * 7 + j * 3) % 4] ??
          oak,
      );
  box(center, 1.74, -4.24, width, 3.5, 0.22, plum);
  box(center, 3.51, -4.24, width + 0.05, 0.13, 0.3, ink);
  for (const x of [
    -7.67,
    ...staff.slice(1).map((p) => p.x - 2.5),
    7.67 + extra * 5,
  ]) {
    box(x, 1.5, -2.14, 0.16, 3, 4.19, plum);
    box(x, 3, -2.14, 0.23, 0.12, 4.22, ink);
    box(x, 1.52, -0.05, 0.2, 3, 0.19, wood);
    box(x, 1.5, 0.055, 0.08, 2.79, 0.03, paper);
  }
  for (const { x, color, name } of staff) {
    box(x, 0.061, -1.79, 4.25, 0.04, 3.42, ink);
    box(
      x,
      0.085,
      -1.79,
      4.06,
      0.012,
      3.24,
      x > 5 ? "#4c5d96" : x === 0 ? "#935275" : x < 0 ? "#c68943" : "#3d7f83",
    );
    box(
      x,
      1.72,
      -4.09,
      4.84,
      3.35,
      0.08,
      x > 5 ? "#465283" : x === 0 ? "#985574" : x < 0 ? "#bc7752" : "#376477",
    );
    box(x, 3.25, -3.99, 4.65, 0.06, 0.11, color);
    if (x >= 0) {
      box(x, 1.99, -3.95, 2.85, 1.81, 0.11, ink);
      box(x, 1.99, -3.88, 2.67, 1.65, 0.05, "#1b2035");
    }
    if (x < 0) {
      box(-6.55, 2.4, -3.94, 1.56, 1.56, 0.23, ink);
      box(-6.55, 2.4, -3.823, 1.45, 1.45, 0.014, "#996849");
      box(-3.74, 2.36, -3.95, 1.52, 1.57, 0.11, ink);
      box(-3.74, 2.36, -3.88, 1.4, 1.45, 0.05, paper);
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 2; i++)
          box(
            -4.04 + i * 0.6,
            2.81 - j * 0.45,
            -3.83,
            0.43,
            0.3,
            0.04,
            i === 1 ? "#fa8893" : j === 1 ? "#54c8bd" : "#ffb431",
          );
    } else if (x === 0) {
      for (let i = 0; i < 15; i++)
        box(
          x - 1.12 + i * 0.16,
          2,
          -3.82,
          0.092,
          0.17 + 0.94 * Math.sin(i * 5) ** 2,
          0.05,
          i % 3 ? color : paper,
        );
    } else if (x > 5) {
      // Research board and reading nook
      for (let i = 0; i < 7; i++) {
        const height = 0.24 + ((i * 5) % 7) * 0.16;
        box(
          x - 1 + i * 0.33,
          1.38 + height / 2,
          -3.82,
          0.21,
          height,
          0.06,
          i === 5 ? "#ffd077" : color,
        );
      }
      box(x, 0.08, 2.15, 4, 0.05, 3.3, "#454174");
      box(x, 0.11, 2.15, 3.78, 0.04, 3.08, "#7772ae");
      table(x + 0.67, 2.18, 1.7, 1.24, 0.66);
      for (let i = 0; i < 3; i++) {
        box(
          x + 0.35,
          0.79 + i * 0.14,
          2.22,
          0.68,
          0.13,
          0.49,
          i === 1 ? paper : color,
          i * 0.17,
        );
      }
      plant(x + 1.16, 2.1, 0.73, 0.52);
      box(x - 1, 0.45, 2.16, 1.24, 0.67, 1.14, "#4277a6");
      box(x - 1, 0.85, 1.66, 1.24, 0.97, 0.29, color);
      for (const a of [-1, 1])
        box(x - 1 + a * 0.57, 0.71, 2.23, 0.2, 0.51, 1, color);
    } else {
      for (let i = 0; i < 8; i++)
        box(
          x - 0.59 + (i % 3) * 0.21,
          2.59 - i * 0.17,
          -3.82,
          0.75 + (i % 4) * 0.23,
          0.069,
          0.05,
          i % 3 ? color : paper,
        );
    }
    plant(x - 1.88, -3.39);
    box(x + 1.9, 0.8, -3.52, 0.74, 1.6, 0.81, wood);
    for (let j = 0; j < 3; j++) {
      box(x + 1.9, 0.34 + j * 0.49, -3.1, 0.68, 0.43, 0.05, oak);
      box(x + 1.9, 0.36 + j * 0.49, -3.05, 0.22, 0.06, 0.04, ink);
    }
    plant(x + 1.9, -3.52, 1.6, 0.58);
    table(x, -1.33, 3.45, 1.13, 1);
    world.add(deskPlate(name, color, x));
    box(x, 0.75, -2.38, 0.87, 1.28, 0.46, ink);
    // Block-built studio robots
    box(x, 1.29, -2.18, 0.65, 0.69, 0.48, color);
    const begin = parts.length;
    box(x, 1.95, -2.16, 1, 0.84, 0.8, color);
    box(x, 1.95, -1.74, 0.84, 0.51, 0.05, ink);
    for (const a of [-1, 1]) {
      box(x + a * 0.18, 1.97, -1.698, 0.09, 0.21, 0.04, paper);
      box(x + a * 0.53, 1.96, -2.16, 0.11, 0.39, 0.36, color);
      const arm = new T.Mesh(
        new T.BoxGeometry(0.22, 0.2, 0.94).translate(0, 0, 0.43),
        new T.MeshStandardMaterial({ color }),
      );
      arm.position.set(x + a * 0.32, 1.41, -2.06);
      arm.rotation.x = 0.14;
      world.add(arm);
      hands.push({ mesh: arm, side: a, name });
    }
    box(x, 2.49, -2.16, 0.06, 0.26, 0.06, ink);
    box(x, 2.65, -2.16, 0.18, 0.17, 0.18, color);
    const head = new T.Mesh(
      mergeGeometries(parts.splice(begin)).translate(-x, -1.6, 2.16),
      new T.MeshStandardMaterial({ vertexColors: true }),
    );
    head.position.set(x, 1.6, -2.16);
    head.castShadow = true;
    heads.set(name, head);
    world.add(head);
    box(x, 1.1, -1.22, 0.93, 0.055, 0.35, ink);
    // Local -Z faces the seated bot. Rotate the left-hand monitor toward the keyboard.
    const monitor = new T.Group();
    monitor.position.set(x - 0.96, 1.63, -1.3);
    monitor.rotation.y = -0.62;
    const block = (
      w: number,
      h: number,
      d: number,
      y: number,
      z: number,
      tint: string,
    ) => {
      const part = new T.Mesh(
        new T.BoxGeometry(w, h, d),
        new T.MeshStandardMaterial({ color: tint }),
      );
      part.position.set(0, y, z);
      monitor.add(part);
      return part;
    };
    block(1.18, 0.76, 0.115, 0, 0, ink);
    block(1.06, 0.64, 0.02, 0, -0.065, "#568ba6");
    block(0.8, 0.43, 0.07, 0, 0.085, "#433c54");
    block(0.12, 0.6, 0.12, -0.25, 0.15, "#645970");
    block(0.64, 0.055, 0.36, -0.53, 0.09, ink);
    const lightBar = new T.Mesh(
      new T.BoxGeometry(0.25, 0.055, 0.02),
      new T.MeshBasicMaterial({ color: "#938baf" }),
    );
    lightBar.position.set(0, 0.115, 0.13);
    monitors.set(name, lightBar);
    monitor.add(lightBar);
    world.add(monitor);
    for (let r = 0; r < 3; r++)
      for (let k = 0; k < 8; k++)
        box(
          x - 0.39 + k * 0.11,
          1.14,
          -1.33 + r * 0.11,
          0.08,
          0.025,
          0.075,
          plum,
        );
    box(x + 1.25, 1.24, -1.13, 0.26, 0.34, 0.26, paper);
    box(x + 0.77, 1.12, -1.38, 0.39, 0.08, 0.57, color, 0.24);
    const light = new T.PointLight(color, 5, 5);
    light.position.set(x, 2.9, -2.5);
    world.add(light);
  }
  // Lounge, editing library and coffee counter
  box(-4.42, 0.07, 2.19, 4.58, 0.05, 3.25, "#813f52");
  box(-4.42, 0.1, 2.19, 4.24, 0.03, 2.94, "#b95860");
  box(-4.53, 0.44, 1.08, 3.6, 0.7, 1.1, "#b85332");
  box(-4.53, 0.83, 0.66, 3.6, 0.9, 0.34, "#ff9955");
  for (let j = 0; j < 3; j++)
    box(-5.61 + j * 1.08, 0.76, 1.23, 1.04, 0.28, 0.86, "#ffad60");
  for (const x of [-6.25, -2.81])
    box(x, 0.7, 1.08, 0.34, 0.71, 1.26, "#f38749");
  table(-4.5, 2.73, 2.44, 1, 0.55);
  box(-4.92, 0.68, 2.7, 0.72, 0.09, 0.48, paper, 0.21);
  plant(-3.77, 2.71, 0.62, 0.42);
  plant(-7, 3.38, 0, 1.28);
  plant(7, 3.38, 0, 1.28);
  box(0, 0.09, 2.15, 3.25, 0.08, 3.21, "#533c61");
  table(0, 2.12, 2.67, 1.37, 0.82);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      box(a * 0.76, 0.44, 2.12 + b * 1.05, 0.59, 0.65, 0.6, ink);
      box(a * 0.76, 0.83, 2.12 + b * 1.31, 0.64, 0.75, 0.14, "#9174b9");
      box(a * 0.76, 0.97, 2.12 + b * 0.36, 0.49, 0.06, 0.37, paper, a * 0.12);
    }
  plant(0, 2.1, 0.91, 0.54);
  box(4.85, 0.57, 1.07, 4.18, 1.14, 1.16, wood);
  box(4.85, 1.18, 1.07, 4.31, 0.15, 1.28, paper);
  for (let i = 0; i < 5; i++) {
    box(3.23 + i * 0.81, 0.6, 1.66, 0.77, 0.98, 0.04, oak);
    box(3.23 + i * 0.81, 0.91, 1.7, 0.28, 0.06, 0.04, ink);
  }
  box(6.45, 1.76, 1, 0.94, 1, 0.84, ink);
  box(6.45, 1.76, 1.43, 0.71, 0.56, 0.06, plum);
  box(6.45, 1.57, 1.52, 0.26, 0.21, 0.2, paper);
  plant(3.26, 1, 1.27, 0.67);
  for (let i = 0; i < 3; i++) {
    box(3.62 + i * 1.13, 0.42, 2.53, 0.15, 0.79, 0.15, ink);
    box(3.62 + i * 1.13, 0.83, 2.53, 0.68, 0.18, 0.68, "#61c4b4");
    box(3.62 + i * 1.13, 0.13, 2.53, 0.52, 0.1, 0.52, ink);
  }
  const mesh = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshStandardMaterial({ vertexColors: true }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  world.add(mesh);
  return { world, hands, monitors, heads };
}
