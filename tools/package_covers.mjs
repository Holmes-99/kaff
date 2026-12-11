/**
 * Package the signer's signed covers as performances that follow the original songs:
 *   node tools/package_covers.mjs <motion dir> <timing dir> <python>
 *
 * <timing dir> is what tools/time_covers.mjs wrote: summary.json and each
 * song's anchors. Each cover's tracking (from tools/extract_motion.py) is
 * turned back the right way round, since her front camera mirrored it, then
 * packaged by tools/package_performance.py and credited to her.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Her covers go by aliases here. The real video ids stay in art/signer-y/cover-ids.json, outside the repo. */
const IDS = fs.existsSync("art/signer-y/cover-ids.json") ? JSON.parse(fs.readFileSync("art/signer-y/cover-ids.json", "utf8")) : {};
const real = (alias) => IDS[alias] ?? alias;

const [, , motionDir, timingDir, python] = process.argv;

const mirrorAt = ([x, y]) => [-x, y];
const mirror3 = ([x, y, z]) => [-x, y, z];
const swapEnd = (name) => (name.endsWith("L") ? `${name.slice(0, -1)}R` : name.endsWith("R") ? `${name.slice(0, -1)}L` : name);
const swapWord = (name) => (name.includes("Left") ? name.replace("Left", "Right") : name.replace("Right", "Left"));
const mirrorHand = (h) => h && { at: h.at.map(mirrorAt), shape: h.shape.map(mirror3) };
const round = (v) => (Array.isArray(v) ? v.map(round) : typeof v === "number" ? Math.round(v * 1000) / 1000
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round(x)])) : v);

const summary = JSON.parse(fs.readFileSync(path.join(timingDir, "summary.json"), "utf8"));
for (const song of summary) {
  const motion = JSON.parse(fs.readFileSync(path.join(motionDir, `${real(song.cover)}.json`), "utf8"));
  const shapes = motion.faceShapes;
  motion.frames = motion.frames.map((f) => ({
    t: f.t,
    left: mirrorHand(f.right),
    right: mirrorHand(f.left),
    pose: f.pose && Object.fromEntries(Object.entries(f.pose).map(([k, p]) => [swapEnd(k), { ...p, at: mirrorAt(p.at), world: mirror3(p.world) }])),
    head: f.head && [[f.head[0][0], -f.head[0][1], -f.head[0][2]], mirror3(f.head[1]), mirror3(f.head[2])],
    face: f.face && shapes.map((n) => f.face[shapes.indexOf(swapWord(n))]),
  }));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kaff-cover-"));
  fs.writeFileSync(path.join(tmp, "motion.json"), JSON.stringify(motion));
  const out = `public/performances/${song.id}.json`;
  execFileSync(python, ["tools/package_performance.py", path.join(tmp, "motion.json"), path.join(timingDir, `${song.id}.anchors.json`), out], { stdio: "inherit" });
  fs.rmSync(tmp, { recursive: true });
  const perf = JSON.parse(fs.readFileSync(out, "utf8"));
  const credited = { credits: [{ name: "an anonymous signer", url: "" }], ...round(perf) };
  fs.writeFileSync(out, JSON.stringify(credited));
}
