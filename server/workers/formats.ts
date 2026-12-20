const label = (x: number, y: number, size: number, text: string) =>
  `<text x="${x}" y="${y}" font-family="Arial" font-weight="bold" font-size="${size}" fill="white">${text}</text>`;

export function videoCall(
  t: number,
  e: number,
  speaker: number,
  prop: string,
  actor: (side: number) => string,
) {
  const p = Math.max(0, Math.min(1, e / 0.66));
  const bounce = Math.max(0, e - 0.66);
  const hit = Math.sin(bounce * 12) * Math.exp(-bounce * 4);
  const y = 173 + 166 * p * p - 65 * Math.abs(hit);
  function panel(side: number) {
    const top = side ? 298 : 0;
    const active = side === speaker;
    const x = side ? 145 : 217;
    const face = side ? 412 + 18 * hit : 208;
    return `<svg y="${top}" width="360" height="${side ? 342 : 298}" overflow="hidden">
    <rect width="360" height="350" fill="${side ? "#493964" : "#f4ab77"}"/>
    <g transform="${side ? "translate(360 0) scale(-1 1)" : "translate(0 82)"}">
    <rect x="17" y="21" width="123" height="163" rx="8" fill="${side ? "#191c48" : "#87e1eb"}" stroke="${side ? "#786698" : "#fff3bf"}" stroke-width="9"/>
    <circle cx="72" cy="75" r="29" fill="#fff2a4"/>
    ${side ? '<circle cx="84" cy="66" r="27" fill="#191c48"/>' : '<path d="M21 156Q64 91 136 135V180H21Z" fill="#3caa88"/>'}
    <path d="M22 112H136M90 22V180" stroke="${side ? "#786698" : "#fff3bf"}" stroke-width="6"/></g>
    ${side ? '<rect y="156" width="360" height="190" rx="45" fill="#8575b5"/><path d="M0 205Q94 140 360 207V350H0Z" fill="#585492"/>' : ""}
    <g transform="translate(${x} ${face - top}) scale(${active ? 1.32 : 1.17}) translate(0 -296)">${actor(side)}</g>
    ${active ? `<path d="M0 ${side ? 4 : 294}H360" stroke="#59ffc8" stroke-width="8"/>` : ""}
    </svg>`;
  }
  return (
    panel(0) +
    panel(1) +
    `<path d="M0 298H360" stroke="#171a35" stroke-width="4"/>
  <rect x="15" y="270" width="77" height="24" rx="12" fill="#191632"/><circle cx="29" cy="282" r="4" fill="#56efbb"/>${label(40, 286, 12, "00:" + String(Math.floor(t)).padStart(2, "0"))}
  <g transform="translate(${103 + 48 * p} ${y}) rotate(${p * 360 + 12 * hit}) scale(.52)">${prop}</g>`
  );
}

function cat(t: number, dark: boolean, mouth: number, shocked: boolean) {
  const fur = dark ? "#38324e" : "#ffac48";
  const ink = "#17152e";
  const blink = t % 3.25 < 0.11;
  return `<g stroke="${ink}" stroke-width="4" stroke-linejoin="round">
  <path d="M-85 148Q-82 54 0 52Q82 54 85 148Z" fill="${dark ? "#d44a55" : "#23468d"}"/>
  <path d="M-39 66L0 140L39 66" fill="white"/><path d="M0 76L-12 116L0 139L12 116Z" fill="#eb3649"/>
  <g transform="translate(0 ${Math.sin(t * 4) * 3}) rotate(${shocked ? -8 : Math.sin(t * 3) * 3})">
  <path d="M-74 -18L-69 -91L-28 -61Q0 -69 28 -61L69 -91L74 -18Q99 73 0 73Q-99 73 -74 -18Z" fill="${fur}"/>
  <path d="M-61 -52L-60 -73L-41 -58M61 -52L60 -73L41 -58" fill="#ff938e" stroke="none"/>
  <path d="M-24 -60L-17 -41M0 -62V-36M24 -60L17 -41" stroke="${dark ? "#736687" : "#d86930"}" stroke-width="8"/>
  <ellipse cy="32" rx="47" ry="34" fill="#fff0d3" stroke="none"/>
  ${[-1, 1].map((d) => `<g transform="scale(${d} 1)"><ellipse cx="32" cy="-4" rx="${shocked ? 21 : 16}" ry="${blink ? 1 : shocked ? 23 : 17}" fill="white"/>${blink ? "" : '<circle cx="30" cy="-4" r="8" fill="#17152e"/><circle cx="27" cy="-8" r="3" fill="white" stroke="none"/>'}<path d="M54 23L94 15M55 32L95 38"/></g>`).join("")}
  <path d="M-8 15H8L0 22Z" fill="#ee7184"/>
  ${mouth > 0 ? `<ellipse cy="39" rx="14" ry="${3 + mouth * 12}" fill="#b13454"/>` : '<path d="M-18 31Q-10 42 0 30Q10 42 18 31" fill="none"/>'}
  </g></g>`;
}

export function broadcast(
  t: number,
  e: number,
  speaker: number,
  mouth: number,
  prop: string,
) {
  const cut = e >= 0;
  const zoom = cut ? Math.min(1, e * 4) : 0;
  return `<rect width="360" height="640" fill="#101636"/>
  <path d="M0 0H360L0 370Z" fill="#2244a1"/><path d="M0 313L360 125V420H0Z" fill="#1861b9"/>
  <g transform="translate(${249 - 69 * zoom} ${220 + 28 * zoom}) scale(${1 + 0.79 * zoom})">
  <rect x="-93" y="-92" width="186" height="184" rx="8" fill="#0a2559" stroke="#90edff" stroke-width="4"/>
  ${cut ? `<g transform="rotate(${t * 45})">${Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30})" d="M-3 -55L-9 -82H9L3 -55" fill="#4175de"/>`).join("")}</g><g transform="translate(0 19) rotate(${12 * Math.sin(e * 4)}) scale(.88)">${prop}</g>` : ""}
  </g>
  <g transform="translate(${249 + 37 * zoom} ${202 + 147 * zoom}) scale(.71)">${cat(t + 1, true, speaker === 1 ? mouth : 0, cut)}</g>
  <g transform="translate(99 ${301 + 51 * zoom}) scale(${1.05 - 0.23 * zoom})">${cat(t, false, speaker === 0 ? mouth : 0, cut)}</g>
  <path d="M0 421H360V640H0Z" fill="#132146"/><path d="M0 421H360" stroke="#9ce0ff" stroke-width="7"/>
  <rect x="10" y="127" width="71" height="29" fill="#e32e48"/>${label(21, 148, 18, "LIVE")}
  <path d="M0 432H360V472H0Z" fill="#da253c"/>${label(16, 460, 23, cut ? "BREAKING MEWS" : "BALITANG PUSA")}`;
}
