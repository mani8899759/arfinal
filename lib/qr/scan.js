// QR scanning from a <video>: native BarcodeDetector where available, otherwise jsQR in a
// Web Worker on a small centre crop. One frame at a time, so the camera stays smooth.
export function createScanner() {
  let detector = null, worker = null, pending = null;
  if ("BarcodeDetector" in window) {
    try { detector = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { detector = null; }
  }
  if (!detector) {
    try {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      worker.onmessage = (e) => { pending?.(e.data); pending = null; };
    } catch (e) { worker = null; }
  }
  const SIZE = 420;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  async function decode(video) {
    if (detector) {
      try { return (await detector.detect(video))[0]?.rawValue || null; } catch (e) { detector = null; }
    }
    const vw = video.videoWidth, vh = video.videoHeight, side = Math.min(vw, vh) * 0.85;
    ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, SIZE, SIZE);
    const img = ctx.getImageData(0, 0, SIZE, SIZE);
    if (worker) {
      return new Promise((resolve) => {
        pending = resolve;
        worker.postMessage({ buffer: img.data.buffer, width: SIZE, height: SIZE }, [img.data.buffer]);
      });
    }
    const { default: jsQR } = await import("jsqr");
    return jsQR(img.data, SIZE, SIZE, { inversionAttempts: "attemptBoth" })?.data || null;
  }

  // Calls onCode(text) for each code found while active() is true. Returns a stop function.
  function run(video, active, onCode) {
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (active() && video.readyState >= 2 && video.videoWidth) {
        const text = await decode(video);
        if (text && active()) await onCode(text);
      }
      setTimeout(tick, 120);
    };
    tick();
    return () => { stopped = true; };
  }
  return { run };
}

// Sticker payload: SARV2|<plan id>|<spot id>
export const qrText = (planId, spotId) => `SARV2|${planId}|${spotId}`;
export function parseQr(text) {
  const [tag, planId, spotId] = (text || "").split("|");
  return tag === "SARV2" && planId && spotId ? { planId, spotId } : null;
}
