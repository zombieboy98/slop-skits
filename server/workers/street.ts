const colors = {
  mango: "#fcbf41",
  ube: "#a489fc",
  pandan: "#59d5a0",
  coral: "#f57767",
};
export type Wardrobe = {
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
) {
  const cloth = colors[style.palette];
  const lift = react ? 13 : 0;
  const nod = react ? -9 : 3 * Math.sin(t);
  return `<g transform="translate(${x} 370) scale(${flip} 1)" stroke="#372739" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
 <ellipse cy="145" rx="56" ry="8" fill="#9c6355" stroke="none"/>
 <path d="M-20 68V135M19 68V135" stroke="#ac6040" stroke-width="18"/>
 <path d="M-33 141h30M9 141h30" stroke="#365271" stroke-width="13"/>
 <rect x="-36" y="40" width="72" height="51" rx="12" fill="#394567"/>
 <path d="M-29 -41L-46 55H42L27 -41Z" fill="${cloth}"/>
 <path d="M-29 -26L-51 29M27 -25L47 4L63 ${-8 - lift * 2}" fill="none" stroke="#ca8357" stroke-width="15"/>
 ${style.outfit === "jersey" ? '<text x="0" y="28" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="34" stroke="none" fill="#fff">23</text>' : '<path d="M-45 -11L-32 -37H30L46 -11L25 -4H-25Z" fill="' + cloth + '"/><path d="M-28 10H28M-30 25H30" stroke="#fcecca" stroke-width="7"/>'}
 <g transform="translate(0 ${-74 - lift}) rotate(${nod})">
 <rect x="-47" y="-53" width="99" height="104" rx="42" fill="#d99464"/>
 <path d="M-47 -3Q-74 -70 3 -68Q60 -72 55 -31Q25 -12 -15 -34L-31 -1Z" fill="#372739"/>
 <path d="M-6 -11l14 -3M32 -13l10 1"/><circle cx="5" cy="1" r="${react ? 5 : 3}"/><circle cx="37" cy="1" r="${react ? 5 : 3}"/>
 <path d="${react ? "M8 19Q21 43 34 19Z" : "M10 23Q20 27 31 21"}" fill="#fff3da"/>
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
  t: number,
  style: Wardrobe,
  reveal: boolean,
  prop: keyof typeof props,
  elapsed: number,
) {
  return (
    background +
    character(89, t, style, 1, !reveal) +
    character(
      267,
      t + 1,
      {
        palette: style.palette === "coral" ? "pandan" : "coral",
        outfit: style.outfit === "jersey" ? "pambahay" : "jersey",
      },
      -1,
      reveal,
    ) +
    (reveal
      ? `<g transform="translate(180 387) scale(${Math.min(1, elapsed * 4) * (1 + 0.06 * Math.sin(t * 4))})">${props[prop]}</g>`
      : "")
  );
}
