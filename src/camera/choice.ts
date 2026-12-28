// Whether the learner signs to their camera in lessons. Like "can't speak now"
// in spoken-language apps, they can put it off for a while.

const KEY = "kaff.camera";
/** How long "Can't use the camera now" lasts. */
const LATER = 60 * 60 * 1000;

export type CameraChoice = "ask" | "on" | "later";

export function cameraChoice(): CameraChoice {
  let value: string | null = null;
  try { value = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (value === "on") return "on";
  if (value?.startsWith("later:") && Date.now() < Number(value.slice(6))) return "later";
  return "ask";
}

export function chooseCamera(choice: "on" | "later") {
  try {
    localStorage.setItem(KEY, choice === "on" ? "on" : `later:${Date.now() + LATER}`);
  } catch { /* storage blocked */ }
}
