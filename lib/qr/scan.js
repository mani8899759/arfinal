import jsQR from "jsqr";

// QR scanning from a <video>: the browser's built-in BarcodeDetector where it exists
// (Android Chrome), otherwise jsQR on a small centre crop (iPhone Safari and others).
export function createScanner() {
  let detector = null;
  if ("BarcodeDetector" in window) {
    try { detector = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { detector = null; }
  }
  const SIZE = 400;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let flip = false;

  async function decode(video) {
    if (detector) {
      try {
        const found = await detector.detect(video);
        if (found[0]) return found[0].rawValue;
      } catch (e) { detector = null; }
    }
    // alternate between a tight centre crop (far / small codes) and the whole frame (close codes)
    const vw = video.videoWidth, vh = video.videoHeight;
    const side = Math.min(vw, vh) * (flip ? 1 : 0.6);
    flip = !flip;
    ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, SIZE, SIZE);
    const img = ctx.getImageData(0, 0, SIZE, SIZE);
    return jsQR(img.data, SIZE, SIZE, { inversionAttempts: "dontInvert" })?.data || null;
  }

  // Calls onCode(text) for each code found while active() is true. Returns a stop function.
  function run(video, active, onCode) {
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      try {
        if (active() && video.readyState >= 2 && video.videoWidth) {
          const text = await decode(video);
          if (text && active()) await onCode(text);
        }
      } catch (e) { /* keep scanning */ }
      setTimeout(tick, 150);
    };
    tick();
    return () => { stopped = true; };
  }
  return { run };
}

// Sticker payload: a normal web link, so ANY phone camera (or Google Lens) opens the
// walk-through straight at that spot. The in-app scanner reads the same link.
export const SITE = "https://site-ar-viewer.vercel.app";
export const qrText = (planId, spotId) => `${SITE}/walk?spot=${spotId}`;
export function parseQr(text) {
  if (!text) return null;
  try {
    const u = new URL(text);
    const spotId = u.searchParams.get("spot");
    if (u.pathname.startsWith("/walk") && spotId) return { planId: "rgf", spotId };
  } catch (e) { /* not a link */ }
  const [tag, planId, spotId] = text.split("|");
  return tag === "SARV2" && planId && spotId ? { planId, spotId } : null;
}
