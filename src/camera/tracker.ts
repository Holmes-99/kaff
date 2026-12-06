import type { FaceDetector, HandLandmarker } from "@mediapipe/tasks-vision";
import type { TrackedHand, Vec2, Vec3 } from "../player/types";

/**
 * Hand and face tracking in the browser, on the learner's own device. The
 * models and runtime are served from Kaff (public/mediapipe), and no picture
 * leaves the page.
 */
export interface Tracker {
  /** The learner's most visible hand, in the same form as Kaff's recordings, or null. */
  read(video: HTMLVideoElement, ms: number): { hand: TrackedHand | null; face: boolean; joints: Vec2[] | null };
  close(): void;
}

const base = `${import.meta.env.BASE_URL}mediapipe/`;

let loading: Promise<{ hands: HandLandmarker; faces: FaceDetector }> | null = null;

function load() {
  loading ??= (async () => {
    const { FilesetResolver, HandLandmarker, FaceDetector } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(`${base}wasm`);
    // The GPU is faster, but some phones can't run the models on it; then the CPU does.
    const make = (delegate: "GPU" | "CPU") => Promise.all([
      HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: `${base}hand_landmarker.task`, delegate },
        runningMode: "VIDEO",
        numHands: 1,
      }),
      FaceDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: `${base}face_detector.tflite`, delegate },
        runningMode: "VIDEO",
      }),
    ]);
    const [hands, faces] = await make("GPU").catch(() => make("CPU"));
    return { hands, faces };
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

/** The face detector's box is a little taller than forehead to chin, which the recordings use. */
const BOX_TO_FACE = 0.85;

export async function startTracker(): Promise<Tracker> {
  const { hands, faces } = await load();
  let face: { x: number; y: number; h: number } | null = null;
  let lastFace = -Infinity;
  return {
    read(video, ms) {
      const w = video.videoWidth, h = video.videoHeight;
      // The face moves slowly, so it is found a few times a second.
      if (ms - lastFace > 250) {
        lastFace = ms;
        const box = faces.detectForVideo(video, ms).detections[0]?.boundingBox;
        if (box) face = { x: box.originX + box.width / 2, y: box.originY + box.height / 2, h: box.height * BOX_TO_FACE };
      }
      const r = hands.detectForVideo(video, ms);
      const image = r.landmarks[0];
      const world = r.worldLandmarks[0];
      if (!image || !world) return { hand: null, face: !!face, joints: null };
      const joints = image.map((p) => [p.x, p.y] as Vec2);
      if (!face) return { hand: null, face: false, joints };
      // Same axes as the recordings: x to the viewer's right, y up, z towards the camera.
      const at = image.map((p) => [(p.x * w - face!.x) / face!.h, -(p.y * h - face!.y) / face!.h] as Vec2);
      const shape = world.map((p) => [p.x - world[0].x, -(p.y - world[0].y), -(p.z - world[0].z)] as Vec3);
      return { hand: { at, shape }, face: true, joints };
    },
    close() { /* the models stay loaded for the next try */ },
  };
}
