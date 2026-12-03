// Development only: draws each sign at five evenly spaced moments, so it can be
// checked against the same moments in the source video.
// Options: ?view=front|side|mine  &signs=mom,dad
import { SignStage, type ViewName } from "../src/player/SignStage";
import type { SignData, SignInfo } from "../src/player/types";

const W = 200;
const H = 240;
const COLUMNS = 5;
const query = new URLSearchParams(location.search);
const view = (query.get("view") ?? "front") as ViewName;
const status = document.querySelector<HTMLParagraphElement>("#status")!;

async function json<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json() as Promise<T>;
}

async function run() {
  const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;
  const stage = new SignStage(canvas);
  await stage.load("/signers/signer-a.glb");
  stage.renderer.setPixelRatio(1);
  stage.resize(W, H);

  const wanted = query.get("signs")?.split(",");
  const index = (await json<SignInfo[]>("/signs/index.json"))
    .filter((s) => !wanted || wanted.includes(s.id));
  const sheet = document.createElement("canvas");
  sheet.width = W * COLUMNS;
  sheet.height = H * index.length;
  const ctx = sheet.getContext("2d")!;
  ctx.fillStyle = "#2f7d72";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = "#fff";
  ctx.font = "13px system-ui";

  for (const [row, info] of index.entries()) {
    const sign = await json<SignData>(`/signs/${info.id}.json`);
    stage.setSign(sign);
    stage.setView(view, false);
    for (let c = 0; c < COLUMNS; c++) {
      const t = sign.tracked[0] + ((sign.tracked[1] - sign.tracked[0]) * (c + 0.5)) / COLUMNS;
      stage.show(0, t);
      stage.render();
      ctx.drawImage(canvas, c * W, row * H);
    }
    ctx.fillText(info.label, 8, row * H + 18);
  }
  document.querySelector<HTMLImageElement>("#sheet")!.src = sheet.toDataURL("image/png");
  status.textContent = `Done: ${index.length} signs, ${view} view`;
}

run().catch((error: unknown) => {
  status.textContent = `Failed: ${String(error)}`;
  console.error(error);
});
