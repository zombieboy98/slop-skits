import { broadcast, videoCall } from "./formats.ts";
import { setPieces } from "./sets.ts";
import type { Skit } from "../skit.ts";
const colors = {
  mango: "#fcbf41",
  ube: "#a489fc",
  pandan: "#59d5a0",
  coral: "#f57767",
};
export type Wardrobe = {
  performance?: Skit["performance"];
  palette: keyof typeof colors;
  outfit: "jersey" | "pambahay";
};
function shop() {
  const packets = Array.from(
    { length: 18 },
    (_, i) =>
      '<rect x="' +
      (10 + (i % 9) * 40) +
      '" y="' +
      (179 + Math.floor(i / 9) * 37) +
      '" width="29" height="34" rx="4" fill="' +
      ["#eb7863", "#eeb540", "#7faed7"][i % 3] +
      '"/><circle cx="' +
      (24 + (i % 9) * 40) +
      '" cy="' +
      (196 + Math.floor(i / 9) * 37) +
      '" r="8" fill="#fff4cd"/>',
  ).join("");
  return `<rect width="360" height="640" fill="#633f49"/><rect width="360" height="142" fill="#1c3442"/>
 <path d="M0 155H360M0 268H360" stroke="#f5bb83" stroke-width="17"/>${packets}
 <rect y="305" width="360" height="335" fill="#67b6b2"/>
 <path d="M0 480H360V640H0Z" fill="#f2a779"/>
 <rect y="117" width="360" height="42" fill="#d14f51"/><text x="180" y="145" font-family="Arial" font-weight="bold" font-size="20" text-anchor="middle" fill="#fff3ca">TINDAHAN NI ALING JO</text>`;
}
const background = shop();
function character(
  x: number,
  t: number,
  style: Wardrobe,
  flip: number,
  react: boolean,
  mouth: number,
  speaking: boolean,
  look: number,
) {
  const cloth = colors[style.palette];
  const lift = react ? 10 + 3 * Math.sin(t * 6) : 3 * Math.sin(t * 3);
  const nod = (react ? -8 : 0) + 4 * Math.sin(t * 3);
  const hair = ["#372739", "#482338", "#33243b", "#55342b"][look % 4];
  const cut = look % 4;
  const skin = ["#d99464", "#b86e4d", "#efa777"][look % 3];
  return `<g transform="translate(${x} 370) scale(${flip} 1)" stroke="#372739" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
 <ellipse cy="145" rx="56" ry="8" fill="#9c6355" stroke="none"/>
 <path d="M-20 68V135M19 68V135" stroke="#ac6040" stroke-width="18"/>
 <path d="M-33 141h30M9 141h30" stroke="#365271" stroke-width="13"/>
 <rect x="-36" y="40" width="72" height="51" rx="12" fill="#394567"/>
 <path d="M-29 -41L-46 55H42L27 -41Z" fill="${cloth}"/>
 <path d="M-29 -26L-51 29M27 -25L47 4L63 ${-8 - lift * 2}" fill="none" stroke="${skin}" stroke-width="15"/>
 ${style.outfit === "jersey" ? '<text transform="scale(' + flip + ' 1)" x="0" y="28" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="34" stroke="none" fill="#fff">23</text>' : '<path d="M-45 -11L-32 -37H30L46 -11L25 -4H-25Z" fill="' + cloth + '"/><path d="M-28 10H28M-30 25H30" stroke="#fcecca" stroke-width="7"/>'}
 <g transform="translate(0 ${-74 - lift}) rotate(${nod})">
 ${cut === 1 ? `<rect x="-58" y="-54" width="115" height="123" rx="38" fill="${hair}"/>` : ""}
 <rect x="-47" y="-53" width="99" height="104" rx="${cut === 3 ? 24 : 42}" fill="${skin}"/>
 ${look % 4 === 1 ? '<circle cx="-42" cy="-52" r="29" fill="#482338"/>' : ""}
 <path d="${[
   "M-47 -3Q-74 -70 3 -68Q60 -72 55 -31Q25 -12 -15 -34L-31 -1Z",
   "M-47 6Q-74 -73 0 -69Q55 -70 55 -18Q26 -21 14 -48Q3 -20 -47 6Z",
   "M-47 -1L-53 -44Q3 -81 52 -42L47 -27H-26L-34 -1Z",
   "M-48 0L-56 -49L-38 -44L-41 -66L-16 -55L-5 -73L12 -59L38 -65L56 -34L-26 -29L-33 0Z",
 ].at(cut)}" fill="${hair}"/>
 ${look % 4 === 2 ? '<path d="M-54 -40Q-40 -100 30 -64L54 -34Z" fill="#de464c"/><path d="M10 -35H69" stroke="#f84947" stroke-width="9"/>' : ""}
 ${look % 4 === 3 ? '<g fill="none" stroke-width="3"><circle cx="5" cy="0" r="14"/><circle cx="37" cy="0" r="13"/><path d="M19 0H24"/></g>' : ""}
 ${speaking ? '<path d="M-11 -101H13L1 -85Z" fill="#ffdd55" stroke-width="3"/>' : ""}
 <path d="${react ? "M-7 -18l14 -6M32 -24l12 6" : "M-6 -11l14 -3M32 -13l10 1"}"/><circle cx="5" cy="1" r="${react ? 5 : 3}"/><circle cx="37" cy="1" r="${react ? 5 : 3}"/>
 ${mouth > 0 ? `<ellipse cx="20" cy="23" rx="${8 + mouth * 4}" ry="${2 + mouth * 10}" fill="#70253d"/>` : react ? '<ellipse cx="20" cy="26" rx="7" ry="9" fill="#70253d"/>' : '<path d="M10 23Q20 27 31 21" fill="none"/>'}
 </g></g>`;
}
const props = {
  receipt:
    '<rect x="-29" y="-112" width="58" height="156" fill="#fffcdf"/>' +
    Array.from(
      { length: 14 },
      (_, i) =>
        '<path stroke="#4a3146" stroke-width="3" d="M-20 ' +
        (-103 + 9 * i) +
        "h" +
        (i % 2 ? 30 : 40) +
        '"/>',
    ).join(""),
  rice: '<ellipse cy="-20" rx="60" ry="73" fill="#fffced"/><path fill="#d33c3d" d="M-68 -15H68Q62 49 0 49Q-62 49 -68 -15"/>',
  fishball:
    '<path d="M0 -107V65" stroke="#ffdda7" stroke-width="7"/>' +
    [-74, -33, 8]
      .map(
        (y) =>
          '<circle cy="' +
          y +
          '" r="22" fill="#eeaa49" stroke="#843c2e" stroke-width="3"/>',
      )
      .join(""),
  phone:
    '<rect x="-34" y="-97" width="68" height="128" rx="10" fill="#283448"/><rect x="-30" y="-86" width="60" height="99" fill="#c3f7ac"/><text x="0" y="-25" text-anchor="middle" font-size="38">₱</text>',
  none: "",
};
export function street(
  scene: Skit["scene"],
  seconds: number,
  style: Wardrobe,
  prop: keyof typeof props,
  elapsed: number,
  speaker: number,
  mouth: number,
  shot = -1,
) {
  if (scene === "news")
    return broadcast(seconds, elapsed, speaker, mouth, props[prop]);
  if (scene === "call")
    return videoCall(seconds, elapsed, speaker, props[prop], (side) =>
      character(
        0,
        seconds + side,
        side
          ? {
              palette: style.palette === "ube" ? "mango" : "ube",
              outfit: "pambahay",
            }
          : style,
        side ? -1 : 1,
        elapsed >= 0 && side === 1,
        side === speaker ? mouth : 0,
        side === speaker,
        style.performance?.looks[side] ?? (side ? 3 : 1),
      ),
    );
  const { back, front, left, right, scale, lift, jump } = setPieces(
    scene,
    seconds,
    elapsed,
    props[prop],
    background,
    style.performance?.set,
  );
  const cut = elapsed >= 0;
  const variant = [
    "jeepney",
    "beach",
    "office",
    "karaoke",
    "court",
    "store",
  ].indexOf(scene);
  function actor(side: number) {
    const x = side ? right : left;
    const talking = side === speaker;
    const shrug =
      cut && !talking
        ? Math.sin(elapsed * 12) * Math.exp(-elapsed * 1.6) * 16
        : 0;
    const y = lift + (side ? 0 : jump) + shrug;
    const pose =
      scene === "karaoke"
        ? side
          ? 0.72
          : 1.18
        : scene === "office"
          ? side
            ? 0.83
            : 1.1
          : 1;
    const lean =
      scene === "karaoke" && !side
        ? 6 * Math.sin(seconds * 5)
        : scene === "jeepney"
          ? 3 * Math.cos(seconds * 6)
          : cut && !talking
            ? (side ? 8 : -8) * Math.exp(-elapsed * 1.5)
            : 0;
    const look =
      style.performance?.looks[side] ??
      (variant +
        side * 3 +
        Object.keys(colors).indexOf(style.palette) +
        (style.outfit === "jersey" ? 2 : 0)) %
        4;
    const outfit: Wardrobe = side
      ? {
          palette: style.palette === "coral" ? "pandan" : "coral",
          outfit: style.outfit === "jersey" ? "pambahay" : "jersey",
        }
      : style;
    return `<g transform="translate(${x} ${370 + y}) rotate(${lean}) scale(${scale * pose * (talking ? 1.045 : 1)}) translate(${-x} -370)">${character(x, seconds + side, outfit, side ? -1 : 1, cut && !talking, talking ? mouth : 0, talking, look)}</g>`;
  }
  const talking = speaker >= 0;
  const close =
    talking &&
    (style.performance
      ? shot > 0 && shot % 3 !== 0 && elapsed < 0
      : scene === "office" || scene === "karaoke") &&
    Math.abs(elapsed) > 0.95;
  const chase = scene === "beach" && cut && !talking;
  const camera = chase
    ? 1.65
    : close
      ? style.performance
        ? 1.86
        : 1.52
      : seconds < 0.7
        ? 1.12 - (0.12 * seconds) / 0.7
        : cut
          ? 1 + 0.09 * Math.exp(-elapsed * 2)
          : talking
            ? 1.055
            : 1;
  const focus = chase
    ? 180 + 121 * Math.sin(elapsed * 1.9)
    : speaker === 0
      ? left
      : speaker === 1
        ? right
        : 180;
  const dx = Math.max(
    360 * (1 - camera),
    Math.min(0, (close || chase ? 180 : focus) - focus * camera),
  );
  const dy = chase
    ? 320 - 440 * camera
    : close
      ? 300 - 290 * camera
      : 324 * (1 - camera);
  return `<g transform="translate(${dx} ${dy}) scale(${camera})">${back + actor(0) + actor(1) + front}</g>`;
}
