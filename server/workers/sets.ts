import type { Skit } from "../skit.ts";
const repeat = (n: number, paint: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => paint(i)).join("");
const sky = (a: string, b: string) =>
  `<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="360" height="640" fill="url(#sky)"/>`;
const city = (t: number) =>
  repeat(
    10,
    (i) =>
      `<g transform="translate(${((i * 58 + 580 - ((t * 78) % 580)) % 580) - 68} ${135 + (i % 4) * 22})"><rect width="53" height="210" fill="${["#585d88", "#ac7581", "#598395"][i % 3]}"/>${repeat(8, (j) => `<rect x="${7 + (j % 2) * 22}" y="${9 + Math.floor(j / 2) * 22}" width="13" height="12" fill="#ffdf98"/>`)}</g>`,
  );
const sign = (s: string, x: number, y: number, size = 18) =>
  `<text x="${x}" y="${y}" fill="#fff4bd" font-family="Arial" font-size="${size}" font-weight="bold" text-anchor="middle">${s}</text>`;
function item(svg: string, x: number, y: number, s: number, angle = 0) {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">${svg}</g>`;
}
const crab =
  '<path d="M-16 0L-40 -12M16 0L40 -12M-14 3L-26 14M14 3L26 14" stroke="#b9403d" stroke-width="6"/><ellipse rx="24" ry="15" fill="#fa5442"/><path d="M-44 -26L-38 -17L-30 -29Q-21 -3 -47 -11Z M44 -26L38 -17L30 -29Q21 -3 47 -11Z" fill="#ff664c"/><circle cx="-8" cy="-6" r="4"/><circle cx="8" cy="-6" r="4"/>';
const ball =
  '<circle r="23" fill="#fa8634" stroke="#512e40" stroke-width="3"/><path d="M0 -23V23M-23 0H23M-15 -17Q0 0 -15 17M15 -17Q0 0 15 17" fill="none" stroke="#512e40" stroke-width="2"/>';
export function setPieces(
  scene: Skit["scene"],
  t: number,
  elapsed: number,
  prop: string,
  shop: string,
  set?: NonNullable<Skit["performance"]>["set"],
) {
  const after = elapsed >= 0,
    e = Math.max(elapsed, 0),
    bounce = Math.abs(Math.sin(e * 4)) * Math.exp(-e * 0.7);
  let back = shop,
    front = "",
    left = 86,
    right = 274,
    scale = 1,
    lift = 0,
    jump = 0;
  switch (scene) {
    case "location": {
      const name = (set?.name || "SA KANTO")
        .toUpperCase()
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
      const night = set?.time === "night";
      const room = set?.place === "home";
      const counter = set?.place === "counter";
      const view = night
        ? sky("#151640", "#774c89")
        : set?.time === "sunset"
          ? sky("#be5277", "#ffcc78")
          : sky("#52c6e6", "#fce6aa");
      back =
        view +
        `<circle cx="275" cy="212" r="39" fill="#fff0aa"/>` +
        city(0.3) +
        `<path d="M0 325H360V640H0Z" fill="${night ? "#454861" : "#df9573"}"/>` +
        (room || counter
          ? `<path d="M0 0H360V368H0ZM60 173V316H300V173Z" fill="${counter ? "#108882" : "#ce7067"}" fill-rule="evenodd"/>
        <path d="M180 172V320M58 243H301" stroke="#553147" stroke-width="9"/>`
          : "") +
        (room
          ? '<rect x="12" y="303" width="336" height="167" rx="32" fill="#357272"/><rect x="30" y="346" width="300" height="84" rx="23" fill="#78b9a4"/>'
          : "") +
        `<rect x="25" y="110" width="310" height="54" rx="9" fill="#282039" stroke="#ffa75c" stroke-width="4"/>${sign(name, 180, 145, Math.min(22, 370 / (set?.name.length || 10)))}`;
      front = counter
        ? '<path d="M0 392H360V640H0Z" fill="#8c4942"/><path d="M0 397H360" stroke="#ffd282" stroke-width="21"/>'
        : "";
      if (after)
        front += item(
          prop,
          180,
          375,
          0.84 * Math.min(1, e * 6) * (1 + 0.35 * bounce),
          -9 * bounce,
        );
      break;
    }
    case "jeepney": {
      back =
        sky("#f47d68", "#ffe3a8") +
        city(t) +
        `<path d="M0 0H360V140H0ZM0 316H360V640H0Z" fill="#1a6b78"/><path d="M0 148H360M0 308H360M180 145V309" stroke="#ffc94f" stroke-width="14"/><rect y="110" x="83" width="194" height="35" rx="6" fill="#a83239"/>${sign("QUIAPO  •  CUBAO", 180, 134)}<rect y="365" width="360" height="120" fill="#b74142"/><path d="M0 466H360" stroke="#ffe08d" stroke-width="12"/>`;
      lift = 7 * Math.sin(t * 8);
      scale = 1.26;
      front =
        `<rect y="431" width="360" height="220" fill="#194959"/><path d="M0 441H360" stroke="#91c9c7" stroke-width="8"/><circle cx="295" cy="433" r="58" stroke="#292635" stroke-width="13" fill="none"/>` +
        (after
          ? repeat(18, (i) => {
              const p = (e * 0.87 + i * 0.071) % 1;
              return e > i * 0.07
                ? item(
                    prop,
                    330 - 350 * p,
                    410 - 55 * Math.sin(p * 3.14) + (i % 4) * 17,
                    0.27 + (i % 3) * 0.08,
                    p * 350,
                  )
                : "";
            })
          : item(
              '<circle r="13" fill="#ffca43" stroke="#a26439" stroke-width="3"/>',
              112 + (t % 1) * 114,
              357,
              1,
            ));
      break;
    }
    case "court": {
      back =
        sky("#385489", "#ffb672") +
        `<circle cx="74" cy="202" r="52" fill="#ffcd6d"/><path d="M0 309H360V640H0Z" fill="#c95b46"/><path d="M0 342H360M0 493H360M179 342V493" stroke="#ffdfa7" stroke-width="4"/><ellipse cx="179" cy="421" rx="86" ry="52" fill="none" stroke="#ffe9c5" stroke-width="4"/><path d="M262 175V342" stroke="#374267" stroke-width="11"/><rect x="182" y="128" width="143" height="87" rx="6" fill="#fff1c5" stroke="#384566" stroke-width="6"/><path d="M210 199L222 251H262L277 199Z" fill="#ffffff66" stroke="#fff" stroke-width="4"/><path d="M202 199H283" stroke="#ef4233" stroke-width="9"/>`;
      scale = 0.86;
      left = 66;
      right = 305;
      const p = Math.min(1, Math.max(0, 1 + elapsed / 1.25));
      jump = -45 * Math.sin(p * Math.PI);
      front = after
        ? item(
            prop,
            242 - 118 * Math.min(e, 1),
            206 + 209 * Math.min(e, 1) - 90 * bounce,
            0.75,
            Math.min(e, 1) * 360,
          )
        : item(
            ball,
            116 + 126 * p,
            339 -
              140 * p -
              107 * Math.sin(p * Math.PI) +
              Math.abs(Math.sin(t * 5)) * 88 * (1 - p),
            1,
            t * 210,
          );
      break;
    }
    case "karaoke": {
      back =
        sky("#210f42", "#bd3275") +
        repeat(
          3,
          (i) =>
            `<path d="M${60 + 120 * i} 45l${-152 + 65 * Math.sin(t + i)} 475h260Z" fill="#ffc3ec" opacity=".17"/>`,
        ) +
        repeat(
          21,
          (i) =>
            `<rect x="${i * 18}" y="${412 - 100 * Math.sin(i + t * 5) ** 2}" width="13" height="130" fill="#df6eb9"/>`,
        ) +
        `<ellipse cx="180" cy="501" rx="165" ry="44" fill="#622770"/><rect x="114" y="122" width="132" height="69" rx="12" fill="#271731" stroke="#ffbe57" stroke-width="4"/>${sign(after ? "00" : String(90 + (Math.floor(t * 4) % 10)), 180, 175, 49)}`;
      left = 109;
      right = 302;
      jump = 9 * Math.sin(t * 6);
      front =
        '<path d="M188 510V333L165 299" fill="none" stroke="#34203a" stroke-width="7"/><circle cx="165" cy="299" r="12" fill="#ababca" stroke="#362544" stroke-width="4"/>' +
        (after
          ? repeat(15, (i) =>
              item(
                prop,
                (i * 131) % 360,
                ((e * 217 + i * 103) % 740) - 90,
                0.31,
                i + e * 150,
              ),
            )
          : "");
      break;
    }
    case "office": {
      back =
        sky("#181f44", "#726ea3") +
        `<rect x="20" y="110" width="320" height="235" rx="12" fill="#202540"/>${city(0)}<path d="M0 136H360M0 306H360M179 70V320" stroke="#302c55" stroke-width="13"/><rect y="320" width="360" height="320" fill="#687696"/>${sign("NIGHT SHIFT", 180, 128)}`;
      left = 70;
      right = 292;
      scale = 1.13;
      front =
        `<rect y="400" width="360" height="240" fill="#ae705a"/><path d="M0 410H360" stroke="#ffce99" stroke-width="16"/><g transform="translate(${Math.sin(t * 48) * (after ? 4 : 1)} 0)"><rect x="118" y="330" width="124" height="94" rx="11" fill="#d7e0ee"/><rect x="129" y="363" width="101" height="22" rx="4" fill="#212b37"/><circle cx="222" cy="345" r="5" fill="${after ? "#fa5040" : "#18be89"}"/></g>` +
        (after
          ? repeat(12, (i) => {
              const p = Math.min(1, (e - i * 0.19) * 2);
              return p > 0
                ? item(
                    prop,
                    180 + (i % 2 ? 1 : -1) * p * (25 + i * 9),
                    377 + 82 * p - 93 * Math.sin(Math.PI * p),
                    0.42 * p,
                    i * 53 * p,
                  )
                : "";
            })
          : "");
      break;
    }
    case "beach": {
      back =
        sky("#ee727d", "#ffe49d") +
        `<circle cx="179" cy="268" r="73" fill="#ffe5a1"/><rect y="269" width="360" height="160" fill="#2f9fa9"/>${repeat(7, (i) => `<path d="M${((i * 67 + t * 16) % 390) - 45} ${280 + i * 12}h51" stroke="#abefde" stroke-width="4"/>`)}<path d="M0 379Q180 ${378 + 25 * Math.sin(t * 3)} 360 386V640H0Z" fill="#ffe0a0" stroke="#fff6df" stroke-width="13"/><path d="M-10 400Q64 249 21 158" fill="none" stroke="#914f3d" stroke-width="17"/><path d="M20 162Q44 102 121 133Q70 132 20 162Q114 134 119 212Q68 158 20 162Q-10 180 -9 231L-33 110Z" fill="#287061"/>`;
      scale = 0.79;
      left = 68;
      right = 291;
      const x = after
        ? 180 + 121 * Math.sin(e * 1.9)
        : Math.min(180, elapsed * 70 + 180);
      front =
        item(crab, x, 465 + 4 * Math.sin(t * 32), 1.15) +
        item(
          prop,
          after ? x : 180,
          after ? 424 + 6 * Math.cos(e * 15) : 430,
          0.52,
          after ? Math.sin(e * 6) * 16 : 0,
        );
      break;
    }
    default:
      front = after
        ? item(
            prop,
            180,
            397,
            Math.min(1, e * 3) * (1 + 0.6 * Math.min(1, e) + 0.2 * bounce),
          )
        : "";
  }
  return { back, front, left, right, scale, lift, jump };
}
