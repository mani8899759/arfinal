// Decodes QR codes off the main thread so the camera view never stutters while scanning.
import jsQR from "jsqr";

self.onmessage = (e) => {
  const { buffer, width, height } = e.data;
  const code = jsQR(new Uint8ClampedArray(buffer), width, height, { inversionAttempts: "attemptBoth" });
  self.postMessage(code ? code.data : null);
};
