import * as T from "three";

function display(width: number, height: number, w: number, h: number) {
  const panel = document.createElement("canvas");
  panel.width = width;
  panel.height = height;
  const ctx = panel.getContext("2d");
  if (!ctx) throw Error("Office display unavailable");
  const texture = new T.CanvasTexture(panel);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const face = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map: texture }),
  );
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  return { face, texture, ctx };
}

export function deskPlate(name: string, color: string, x: number) {
  const { face, ctx } = display(640, 172, 1.76, 0.47);
  ctx.fillStyle = "#191924";
  ctx.fillRect(0, 0, 640, 172);
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.strokeRect(8, 8, 624, 156);
  ctx.fillStyle = "#fff4dc";
  ctx.font = "bold 136px sans-serif";
  ctx.fillText(name, 320, 92);
  face.position.set(x, 0.88, -0.672);
  face.rotation.x = -0.25;
  return face;
}
const weekday = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  timeZone: "Asia/Manila",
});
export function wallClock() {
  const { face, ctx, texture } = display(512, 512, 1.38, 1.38);
  face.position.set(-6.55, 2.4, -3.813);
  let previous = "";
  const set = (time: string) => {
    const day = weekday.format(new Date()).toUpperCase();
    if (previous === time + day) return false;
    previous = time + day;
    ctx.fillStyle = "#10151c";
    ctx.fillRect(0, 0, 512, 512);
    const [digits, period] = time.split(" ");
    ctx.fillStyle = "#ffe39a";
    ctx.shadowColor = "#ffad42";
    ctx.shadowBlur = 8;
    ctx.font = "bold 68px monospace";
    ctx.fillText(period ?? "", 428, 78);
    ctx.font = "bold 156px monospace";
    ctx.fillText(digits ?? "--:--", 256, 225, 490);
    ctx.fillStyle = "#74603e";
    ctx.fillRect(38, 328, 436, 4);
    ctx.fillStyle = "#ffdda2";
    ctx.font = "bold 74px monospace";
    ctx.fillText(day, 256, 410, 450);
    texture.needsUpdate = true;
    return true;
  };
  set("--:--");
  return { face, set };
}
