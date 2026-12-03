/**
 * Copy MediaPipe's WebAssembly runtime into public/mediapipe/wasm, so the camera
 * runs from Kaff's own files and visitors' browsers never fetch it elsewhere.
 * Runs before `npm run dev` and `npm run build`.
 */
import fs from "node:fs";

const from = "node_modules/@mediapipe/tasks-vision/wasm";
const to = "public/mediapipe/wasm";
fs.mkdirSync(to, { recursive: true });
for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  fs.copyFileSync(`${from}/${file}`, `${to}/${file}`);
}
