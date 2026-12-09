"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as tus from "tus-js-client";
import { unzipSync } from "fflate";
import FullModelViewer from "./FullModelViewer";
import { bakeDemoRoom } from "../lib/demoRoom";
import { bakeSpot, pickDoor, toggleDoorAt, stepDoors } from "../lib/houseBake";
import { PLAN } from "../lib/plans/revisedGround";
import { FIRST_FLOOR, preloadFirstFloorAssets } from "../lib/plans/revisedFirst";

const DEG = Math.PI / 180;

// Device orientation (alpha/beta/gamma) -> camera quaternion (W3C convention)
const zee = new THREE.Vector3(0, 0, 1);
const euler = new THREE.Euler();
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
function orientationToQuaternion(q, alpha, beta, gamma, orient) {
  euler.set(beta, alpha, -gamma, "YXZ");
  q.setFromEuler(euler);
  q.multiply(q1);
  q.multiply(q0.setFromAxisAngle(zee, -orient));
}

function screenOrientationAngle() {
  // WebKit's legacy angle is still the most reliable source on iPad Safari.
  // Prefer it when present; newer screen.orientation angles can be relative to
  // an iPad's landscape natural orientation and disagree with the sensor frame.
  if (typeof window.orientation === "number") return window.orientation;
  const angle = window.screen?.orientation?.angle;
  return Number.isFinite(angle) ? angle : 0;
}

// Each design source says where its "front" is, so Lock and the hint line up.
// Demo cube: front is -Z (no offset). Equirect image: its centre column is +X, so +90°.
const BASE_YAW = { demo: 0, pano: Math.PI / 2, house: 0, model: 0 };

export default function RoomLens() {
  const videoRef = useRef(null);
  const video360Ref = useRef(null);
  const video360UrlRef = useRef(null);
  const video360TextureRef = useRef(null);
  const mountRef = useRef(null);
  const three = useRef({});
  const input = useRef({ orientation: null, gyro: false, locked: false, yawOffset: 0, lon: 0, lat: 0, base: 0 });

  const [started, setStarted] = useState(false);
  const [locked, setLocked] = useState(false);
  const [gyro, setGyro] = useState(false);
  const [camError, setCamError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [opacity, setOpacity] = useState(100);
  const [split, setSplit] = useState(false);
  const [splitPos, setSplitPos] = useState(50);
  const [fov, setFov] = useState(60);
  const [source, setSource] = useState("Demo living room");
  const [panel, setPanel] = useState(false);
  const [busy, setBusy] = useState("Preparing the room…");
  const [picker, setPicker] = useState(false);
  const [floorPlan, setFloorPlan] = useState(null);
  const [planPoint, setPlanPoint] = useState(null);
  const [planRotation, setPlanRotation] = useState(0);
  const [planPicker, setPlanPicker] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [video360, setVideo360] = useState(false);
  const [video360Playing, setVideo360Playing] = useState(false);
  const modelFileRef = useRef(null);
  const [spot, setSpot] = useState(null);
  const [doorMsg, setDoorMsg] = useState("");
  const [real, setReal] = useState(null); // { before, after, loading, error, show }
  const [conversionError, setConversionError] = useState("");
  const [fullModelOpen, setFullModelOpen] = useState(false);
  const [activeFloor, setActiveFloor] = useState("ground");
  const doorAnim = useRef(false);
  const plan = activeFloor === "first" ? FIRST_FLOOR : PLAN;

  useEffect(() => () => {
    if (floorPlan?.url) URL.revokeObjectURL(floorPlan.url);
  }, [floorPlan]);

  useEffect(() => () => {
    video360Ref.current?.pause();
    video360Ref.current?.removeAttribute("src");
    video360Ref.current?.load();
    if (video360UrlRef.current) URL.revokeObjectURL(video360UrlRef.current);
    video360TextureRef.current?.dispose();
  }, []);

  function clear360Video() {
    const element = video360Ref.current;
    if (element) {
      element.pause();
      element.removeAttribute("src");
      element.load();
    }
    if (video360UrlRef.current) URL.revokeObjectURL(video360UrlRef.current);
    if (video360TextureRef.current) video360TextureRef.current.dispose();
    video360Ref.current = null;
    video360UrlRef.current = null;
    video360TextureRef.current = null;
    setVideo360(false);
    setVideo360Playing(false);
  }

  // ---- Three.js setup ----
  useEffect(() => {
    const mount = mountRef.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 1000);

    const resize = () => {
      const { width, height } = mount.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    let resizeFrame = 0;
    const resizeAfterViewportChange = () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(resize);
    };
    const resizeObserver = new ResizeObserver(resizeAfterViewportChange);
    resizeObserver.observe(mount);
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resizeAfterViewportChange);
    window.visualViewport?.addEventListener("resize", resizeAfterViewportChange);
    window.screen.orientation?.addEventListener?.("change", resizeAfterViewportChange);

    const target = new THREE.Quaternion();
    const yawEuler = new THREE.Euler();
    let last = performance.now();

    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = input.current;
      if (s.gyro && s.orientation) {
        const { alpha, beta, gamma } = s.orientation;
        const orient = screenOrientationAngle() * DEG;
        orientationToQuaternion(target, alpha * DEG, beta * DEG, gamma * DEG, orient);
        // Smooth out sensor jitter (frame-rate independent)
        camera.quaternion.slerp(target, 1 - Math.exp(-dt * 18));
        if (!s.locked) {
          yawEuler.setFromQuaternion(camera.quaternion, "YXZ");
          s.yawOffset = yawEuler.y;
        }
      } else {
        target.setFromEuler(new THREE.Euler(s.lat, s.lon, 0, "YXZ"));
        camera.quaternion.slerp(target, 1 - Math.exp(-dt * 14));
      }
      scene.backgroundRotation.set(0, s.base + s.yawOffset, 0);
      renderer.render(scene, camera);
    });

    three.current = { renderer, scene, camera };
    if (location.search.includes("debug")) window.__lens = input.current;

    // Bake the demo room after first paint so the page appears instantly.
    const t = setTimeout(() => {
      const tex = bakeDemoRoom(renderer);
      setDesign(tex, "demo");
      setBusy("");
    }, 50);

    return () => {
      clearTimeout(t);
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resizeAfterViewportChange);
      window.visualViewport?.removeEventListener("resize", resizeAfterViewportChange);
      window.screen.orientation?.removeEventListener?.("change", resizeAfterViewportChange);
      cancelAnimationFrame(resizeFrame);
      resizeObserver.disconnect();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const { camera } = three.current;
    if (!camera) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }, [fov]);

  function setDesign(texture, kind, baseYaw = BASE_YAW[kind]) {
    const { scene, renderer } = three.current;
    const old = scene.background;
    scene.background = texture;
    input.current.base = baseYaw;
    // Photos are shown exactly as rendered; 3D rooms get filmic tone mapping.
    renderer.toneMapping = kind === "pano" ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = kind === "pano" ? 1 : kind === "house" ? 0.85 : 1.05;
    if (old && old !== texture) {
      if (old.userData?.renderTarget) old.userData.renderTarget.dispose();
      else old.dispose();
    }
  }

  // ---- Start: camera + motion permission (must run from a tap on iOS) ----
  async function start() {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      try { await DeviceOrientationEvent.requestPermission(); } catch (e) { /* denied: drag mode */ }
    }
    window.addEventListener("deviceorientation", (e) => {
      if (e.alpha == null) return;
      input.current.orientation = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
      if (!input.current.gyro) { input.current.gyro = true; setGyro(true); }
    });

    setStarted(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    } catch (e) {
      setCamError("Camera not available. Open this page over HTTPS and allow camera access.");
    }
  }

  // ---- Alignment ----
  function toggleLock() {
    const s = input.current;
    s.locked = !s.locked;
    setLocked(s.locked);
  }
  function nudge(deg) {
    const s = input.current;
    if (s.gyro && !s.locked) { s.locked = true; setLocked(true); }
    s.yawOffset += deg * DEG;
  }

  // Drag: fine-tune yaw (gyro mode), look around (no gyro), or move the split line
  const drag = useRef(null);
  const activePointers = useRef(new Map());
  const pinchDistance = useRef(null);
  function onPointerDown(e) {
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.current.size >= 2) {
      const points = [...activePointers.current.values()];
      pinchDistance.current = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      drag.current = null;
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
  }
  function onPointerMove(e) {
    if (activePointers.current.has(e.pointerId)) {
      activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointers.current.size >= 2) {
      const points = [...activePointers.current.values()];
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      if (pinchDistance.current != null) {
        const change = distance - pinchDistance.current;
        setFov((current) => Math.max(20, Math.min(85, current - change * 0.08)));
      }
      pinchDistance.current = distance;
      drag.current = null;
      return;
    }
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current.x = e.clientX; drag.current.y = e.clientY;
    if (Math.hypot(e.clientX - drag.current.sx, e.clientY - drag.current.sy) > 10) drag.current.moved = true;
    const s = input.current;
    if (split) { setSplitPos((p) => Math.min(100, Math.max(0, p + (dx / window.innerWidth) * 100))); return; }
    if (s.gyro) {
      if (s.locked) s.yawOffset += dx * 0.0015;
    } else {
      s.lon += dx * 0.004;
      s.lat = Math.max(-1.4, Math.min(1.4, s.lat + dy * 0.004));
    }
  }
  function onPointerUp(e) {
    const d = drag.current;
    activePointers.current.delete(e.pointerId);
    if (activePointers.current.size < 2) pinchDistance.current = null;
    drag.current = null;
    if (d && !d.moved && e.type === "pointerup" && spot && !split) tapDoor(e.clientX, e.clientY);
  }

  // ---- Tap a door to open / close it ----
  function tapDoor(cx, cy) {
    if (doorAnim.current) return;
    const { renderer, camera } = three.current;
    const r = mountRef.current.getBoundingClientRect();
    const ndc = new THREE.Vector3(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1, 0.5);
    const dir = ndc.unproject(camera).sub(camera.position).normalize();
    // undo the background rotation to get the direction inside the house model
    const s = input.current;
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), -(s.base + s.yawOffset));
    const door = pickDoor(renderer, plan, spot, dir);
    if (!door) { flash("Tap on a door to open it"); return; }
    const opening = toggleDoorAt(plan, spot, door);
    setDoorMsg(`${door.name} · ${opening ? "opening" : "closing"}`);
    doorAnim.current = true;
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.25, (now - last) / 1000); // time-based: same speed on slow and fast phones
      last = now;
      const moving = stepDoors(dt);
      if (moving) {
        setDesign(bakeSpot(renderer, plan, spot, { size: 512, shadows: false }), "house", s.base);
        requestAnimationFrame(frame);
      } else {
        stepDoors(10); // settle exactly open / closed
        setDesign(bakeSpot(renderer, plan, spot), "house", s.base);
        doorAnim.current = false;
        setDoorMsg(`${door.name} · ${opening ? "open" : "closed"}`);
        setTimeout(() => setDoorMsg(""), 1500);
      }
    };
    requestAnimationFrame(frame);
  }
  // ---- "Real photo": Gemini redraws the current view photo-realistically ----
  async function makeReal() {
    const { renderer, scene, camera } = three.current;
    renderer.render(scene, camera); // draw now so the canvas can be read
    const src = renderer.domElement;
    const scale = Math.min(1, 1536 / Math.max(src.width, src.height));
    const c = document.createElement("canvas");
    c.width = Math.round(src.width * scale); c.height = Math.round(src.height * scale);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    const before = c.toDataURL("image/jpeg", 0.88);
    setReal({ before, after: null, loading: true, error: "", show: "after" });
    try {
      const res = await fetch("/api/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: before, room: spot ? spot.room : source }),
      });
      const data = await res.json();
      if (!res.ok || !data.image) throw new Error(data.error || "Could not create the photo");
      setReal((r) => r && { ...r, after: data.image, loading: false });
    } catch (e) {
      setReal((r) => r && { ...r, loading: false, error: e.message });
    }
  }

  const flashT = useRef(0);
  function flash(msg) {
    setDoorMsg(msg);
    clearTimeout(flashT.current);
    flashT.current = setTimeout(() => setDoorMsg(""), 1400);
  }

  // ---- Load a full-resolution 360° render from the device ----
  async function loadPano(file) {
    if (!file) return;
    clear360Video();
    setSpot(null);
    setPanel(false);
    setBusy("Loading render in full quality…");
    try {
      const { renderer } = three.current;
      const max = Math.min(renderer.capabilities.maxTextureSize, 16384);
      let bmp = await createImageBitmap(file, { imageOrientation: "flipY" });
      if (bmp.width > max) {
        // Keep as much detail as this device's GPU allows
        const w = max, h = Math.round((bmp.height * max) / bmp.width);
        bmp = await createImageBitmap(file, { imageOrientation: "flipY", resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
      }
      const tex = new THREE.Texture(bmp);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      tex.needsUpdate = true;
      setDesign(tex, "pano");
      setSource(`${file.name} · ${bmp.width}×${bmp.height}`);
    } catch (e) {
      setCamError("Could not open that image. Use a 2:1 equirectangular JPG or PNG.");
    }
    setBusy("");
  }

  function load360Video(file) {
    if (!file) return;
    clear360Video();
    setUploadError("");
    setConversionError("");
    setSpot(null);
    setPanel(false);
    setBusy("Loading 360° video…");
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.src = url;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video360Ref.current = video;
    video360UrlRef.current = url;
    video.addEventListener("play", () => setVideo360Playing(true));
    video.addEventListener("pause", () => setVideo360Playing(false));

    video.addEventListener("loadedmetadata", async () => {
      const ratio = video.videoWidth / video.videoHeight;
      if (!Number.isFinite(ratio) || Math.abs(ratio - 2) > 0.08) {
        setConversionError("This video is not 2:1 equirectangular 360° footage. Use the convert-to-3D option for a regular walkthrough video.");
        setBusy("");
        clear360Video();
        return;
      }
      const tex = new THREE.VideoTexture(video);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      video360TextureRef.current = tex;
      setDesign(tex, "pano");
      setSource(`${file.name} · 360 video`);
      setVideo360(true);
      setBusy("");
      try { await video.play(); } catch { setConversionError("Tap Play 360° to start the video."); }
    }, { once: true });

    video.addEventListener("error", () => {
      setConversionError("Could not decode this MP4. Use an H.264 MP4 with 2:1 equirectangular video for 360° playback.");
      setBusy("");
      clear360Video();
    }, { once: true });
    video.load();
  }

  async function reconstructVideo(file) {
    if (!file) return;
    setConversionError("");
    setUploadError("");
    setPanel(false);
    if (file.type !== "video/mp4") {
      setConversionError("Choose an MP4 video for 3D reconstruction.");
      return;
    }
    if (file.size > 120 * 1024 * 1024) {
      setConversionError("This MP4 is larger than 120 MB. Export a smaller file and try again.");
      return;
    }

    const tempUrl = URL.createObjectURL(file);
    const metadata = document.createElement("video");
    try {
      await new Promise((resolve, reject) => {
        metadata.onloadedmetadata = resolve;
        metadata.onerror = () => reject(new Error("This MP4 could not be decoded in the browser."));
        metadata.src = tempUrl;
      });
      if (metadata.videoWidth > 1920 || metadata.videoHeight > 1080 || metadata.duration > 180) {
        throw new Error("KIRI Engine accepts video up to 1920×1080 and 3 minutes long. Export a shorter 1080p MP4.");
      }
    } catch (e) {
      URL.revokeObjectURL(tempUrl);
      setConversionError(e.message);
      return;
    }
    metadata.removeAttribute("src");
    metadata.load();
    URL.revokeObjectURL(tempUrl);

    try {
      setBusy("Preparing resumable Supabase upload…");
      const resumeKey = `arfinal:walkthrough:${file.name}:${file.size}:${file.lastModified}`;
      let uploadId = window.localStorage.getItem(resumeKey);
      if (!uploadId) {
        uploadId = crypto.randomUUID();
        window.localStorage.setItem(resumeKey, uploadId);
      }
      const prepared = await fetch("/api/reconstruct/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId, fileName: file.name, fileSize: file.size }),
      });
      const uploadInfo = await prepared.json();
      if (!prepared.ok || !uploadInfo.token) throw new Error(uploadInfo.error || "Could not prepare the Supabase upload.");

      await new Promise((resolve, reject) => {
        const uploader = new tus.Upload(file, {
          endpoint: uploadInfo.endpoint,
          chunkSize: 6 * 1024 * 1024,
          removeFingerprintOnSuccess: true,
          retryDelays: [0, 1000, 3000, 5000, 10000],
          headers: { "x-signature": uploadInfo.token, "x-upsert": "true" },
          metadata: {
            bucketName: uploadInfo.bucket,
            objectName: uploadInfo.path,
            contentType: "video/mp4",
            cacheControl: "3600",
          },
          onError: reject,
          onProgress: (sent, total) => setBusy(`Uploading video to Supabase… ${Math.round((sent / total) * 100)}%`),
          onSuccess: resolve,
        });
        uploader.findPreviousUploads().then((previous) => {
          if (previous.length) uploader.resumeFromPreviousUpload(previous[0]);
          uploader.start();
        }).catch(reject);
      });

      setBusy("Sending video to the 3D reconstruction service…");
      const started = await fetch("/api/reconstruct/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pathname: uploadInfo.path }),
      });
      const startData = await started.json();
      if (!started.ok || !startData.serialize) throw new Error(startData.error || "Could not start 3D reconstruction.");

      let modelUrl = "";
      for (let attempt = 0; attempt < 360; attempt += 1) {
        setBusy(`Reconstructing 3D model… ${Math.floor((attempt * 5) / 60)} min`);
        await new Promise((resolve) => setTimeout(resolve, 5000));
        const response = await fetch(`/api/reconstruct/status?serialize=${encodeURIComponent(startData.serialize)}`);
        const status = await response.json();
        if (!response.ok) throw new Error(status.error || "Could not read reconstruction status.");
        if (status.status === 1 || status.status === 4) throw new Error(status.error || "The video could not be reconstructed. Try a slower walkthrough with clear detail and steady movement.");
        if (status.status === 2) { modelUrl = status.modelUrl; break; }
      }
      if (!modelUrl) throw new Error("This reconstruction is taking longer than expected. Retry from the same MP4 later.");

      setBusy("Downloading reconstructed model…");
      const modelResponse = await fetch(modelUrl);
      if (!modelResponse.ok) throw new Error("The reconstruction finished, but its model download failed.");
      const archive = unzipSync(new Uint8Array(await modelResponse.arrayBuffer()));
      const glbPath = Object.keys(archive).find((path) => path.toLowerCase().endsWith(".glb"));
      if (!glbPath) throw new Error("The reconstruction did not include a GLB model.");
      const modelFile = new File([archive[glbPath]], `${file.name.replace(/\.mp4$/i, "")}-reconstruction.glb`, { type: "model/gltf-binary" });
      setBusy("Rendering reconstructed model in AR…");
      await loadModel(modelFile);
      window.localStorage.removeItem(resumeKey);
    } catch (e) {
      setBusy("");
      setConversionError(e.message || "Video-to-3D conversion failed.");
    }
  }

  function loadFloorPlan(file) {
    if (!file) return;
    if (!new Set(["image/png", "image/jpeg"]).has(file.type)) {
      setUploadError("Choose a floor plan image in PNG or JPG format.");
      return;
    }
    setUploadError("");
    setPlanPoint(null);
    setFloorPlan({ file, url: URL.createObjectURL(file) });
    setPanel(false);
    if (modelReady) setPlanPicker(true);
  }

  // Render a self-contained glTF model to a 360° cubemap from the selected
  // plan position, or from the model center when no plan point is selected.
  async function loadModel(file, selectedPoint = null) {
    if (!file) return;
    clear360Video();
    modelFileRef.current = file;
    setUploadError("");
    setModelReady(false);
    setSpot(null);
    setPanel(false);
    setPlanPicker(false);
    setBusy(selectedPoint ? "Matching plan position to the model…" : "Rendering 3D model for AR…");
    try {
      const { renderer } = three.current;
      const loader = new GLTFLoader();
      const gltf = await loader.parseAsync(await file.arrayBuffer(), "");
      const model = gltf.scene;
      model.updateMatrixWorld(true);

      const bounds = new THREE.Box3().setFromObject(model);
      if (bounds.isEmpty()) throw new Error("This model has no visible geometry.");
      const size = bounds.getSize(new THREE.Vector3());
      if (!Number.isFinite(size.x + size.y + size.z) || Math.max(size.x, size.y, size.z) <= 0) {
        throw new Error("This model has invalid dimensions.");
      }
      const center = bounds.getCenter(new THREE.Vector3());
      // Use a typical eye height for room-sized models, and the vertical
      // center for smaller objects.
      center.y = size.y > 1.8 ? bounds.min.y + 1.6 : bounds.min.y + size.y * 0.5;
      if (selectedPoint) {
        const u = selectedPoint.x;
        const v = selectedPoint.y;
        if (planRotation === 90) {
          center.x = bounds.min.x + (1 - v) * size.x;
          center.z = bounds.min.z + u * size.z;
        } else if (planRotation === 180) {
          center.x = bounds.max.x - u * size.x;
          center.z = bounds.min.z + v * size.z;
        } else if (planRotation === 270) {
          center.x = bounds.min.x + v * size.x;
          center.z = bounds.max.z - u * size.z;
        } else {
          center.x = bounds.min.x + u * size.x;
          center.z = bounds.max.z - v * size.z;
        }
      }

      const captureScene = new THREE.Scene();
      captureScene.background = new THREE.Color(0x242321);
      captureScene.add(new THREE.HemisphereLight(0xffffff, 0x756b5d, 2.1));
      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(4, 8, 5);
      captureScene.add(key);
      captureScene.add(model);

      const target = new THREE.WebGLCubeRenderTarget(1024, {
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        colorSpace: THREE.SRGBColorSpace,
      });
      const cubeCamera = new THREE.CubeCamera(0.05, Math.max(size.length() * 4, 100), target);
      cubeCamera.position.copy(center);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      cubeCamera.update(renderer, captureScene);

      model.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!material) continue;
          for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
          material.dispose();
        }
      });

      // Keep the render target alive with its texture until another design is loaded.
      const tex = target.texture;
      tex.userData.renderTarget = target;
      setDesign(tex, "model");
      setSource(selectedPoint ? `${file.name} · plan position` : `${file.name} · 3D room view`);
      setModelReady(true);
      if (floorPlan && !selectedPoint) setPlanPicker(true);
    } catch (e) {
      setUploadError(e.message || "Could not render this model. Try a self-contained .glb file.");
    }
    setBusy("");
  }

  // ---- Floor plans: stand in a room, see it finished ----
  function chooseSpot(sp, selectedPlan = plan) {
    clear360Video();
    setPicker(false);
    setPanel(false);
    setBusy(`Preparing ${sp.room}…`);
    setTimeout(async () => {
      try {
        if (selectedPlan === FIRST_FLOOR) await preloadFirstFloorAssets();
        const tex = bakeSpot(three.current.renderer, selectedPlan, sp);
        // the direction the spot faces becomes "straight ahead" until you Lock
        setDesign(tex, "house", (sp.heading || 0) * DEG);
        setSpot(sp);
        setSource(`${selectedPlan.name} · ${sp.room}`);
        input.current.locked = false;
        setLocked(false);
      } catch (error) {
        setUploadError(error.message || "Could not load the first-floor artwork.");
      } finally {
        setBusy("");
      }
    }, 30);
  }

  function showDemo() {
    clear360Video();
    setSpot(null);
    setPanel(false);
    setBusy("Preparing the room…");
    setTimeout(() => {
      setDesign(bakeDemoRoom(three.current.renderer), "demo");
      setSource("Demo living room");
      setBusy("");
    }, 30);
  }

  const canvasStyle = split
    ? { opacity: 1, clipPath: `inset(0 0 0 ${splitPos}%)` }
    : { opacity: opacity / 100 };

  return (
    <div className="lens">
      <video ref={videoRef} className="lens-video" playsInline muted autoPlay />
      <div ref={mountRef} className="lens-canvas" style={canvasStyle} />
      {split && (
        <div className="split-line" style={{ left: `${splitPos}%` }}>
          <span>Now ◂ ▸ Finished</span>
        </div>
      )}

      <div
        className="lens-touch"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />

      <header className="lens-top">
        <Link href="/" className="chip" aria-label="Back">←</Link>
        <span className="chip title">{source}</span>
        <button className="chip" onClick={() => setPanel((p) => !p)}>Design ▾</button>
      </header>

      {panel && (
        <div className="sheet">
          <label className="btn">
            1 · Upload floor plan (PNG / JPG)
            <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => loadFloorPlan(e.target.files[0])} />
          </label>
          <label className="btn">
            2 · Upload 3D model (GLB)
            <input type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" hidden onChange={(e) => loadModel(e.target.files[0])} />
          </label>
          <label className="btn">
            Or load a 360° render (JPG / PNG)
            <input type="file" accept="image/*" hidden onChange={(e) => loadPano(e.target.files[0])} />
          </label>
          <label className="btn">
            Play a 360° MP4
            <input type="file" accept="video/mp4,.mp4" hidden onChange={(e) => load360Video(e.target.files[0])} />
          </label>
          <label className="btn">
            Convert walkthrough MP4 to 3D model
            <input type="file" accept="video/mp4,.mp4" hidden onChange={(e) => reconstructVideo(e.target.files[0])} />
          </label>
          <button className="btn primary" onClick={() => { setPanel(false); setPicker(true); }}>Explore a floor · pick room</button>
          <button className="btn" onClick={showDemo}>Demo living room</button>
          {floorPlan && <p className="muted">Floor plan loaded: {floorPlan.file.name}</p>}
          <p className="muted">Upload the plan first, then the GLB. Tap your standing point on the plan. For video conversion, use a steady walkthrough MP4 up to 3 minutes and 1080p; it is processed by KIRI Engine and needs its API key configured. For 360° playback, use a 2:1 equirectangular MP4.</p>
        </div>
      )}

      {planPicker && floorPlan && (
        <div className="overlay picker">
          <div className="card wide">
            <div className="picker-head">
              <div>
                <p className="eyebrow">Project alignment</p>
                <h2>Choose your standing point</h2>
              </div>
              <button className="chip" onClick={() => setPlanPicker(false)}>✕</button>
            </div>
            <div className="plan selectable">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={floorPlan.url} alt="Uploaded floor plan" />
              <button className="plan-select-layer" aria-label="Choose standing point on floor plan"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setPlanPoint({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
                }} />
              {planPoint && <span className="plan-marker" style={{ left: `${planPoint.x * 100}%`, top: `${planPoint.y * 100}%` }} aria-hidden="true" />}
            </div>
            <div className="row plan-actions">
              <span className="muted">Plan rotation</span>
              {[0, 90, 180, 270].map((degrees) => (
                <button key={degrees} className={`btn ${planRotation === degrees ? "primary" : ""}`} onClick={() => setPlanRotation(degrees)}>{degrees}°</button>
              ))}
            </div>
            <p className="muted">The plan image is mapped across the model’s footprint. Use a tightly cropped plan with the same orientation as the model for the closest match.</p>
            <button className="btn primary big" disabled={!planPoint || !modelFileRef.current}
              onClick={() => loadModel(modelFileRef.current, planPoint)}>Render AR from this point</button>
          </div>
        </div>
      )}

      {picker && (
        <div className="overlay picker">
          <div className="card wide">
            <div className="picker-head">
              <div>
                <p className="eyebrow">{plan.name}</p>
                <h2>Which room are you in?</h2>
              </div>
              <button className="chip" onClick={() => setPicker(false)}>✕</button>
            </div>
            <div className="row floor-tabs" role="tablist" aria-label="Choose floor">
              <button className={`btn ${activeFloor === "ground" ? "primary" : ""}`} role="tab" aria-selected={activeFloor === "ground"}
                onClick={() => { setActiveFloor("ground"); setSpot(null); }}>Ground floor</button>
              <button className={`btn ${activeFloor === "first" ? "primary" : ""}`} role="tab" aria-selected={activeFloor === "first"}
                onClick={() => { setActiveFloor("first"); setSpot(null); }}>First floor</button>
            </div>
            <div className="plan">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={plan.map} alt={`${plan.name} map`} />
              {plan.spots.map((sp, i) => {
                const m = plan.mapPoint(sp.x, sp.z);
                return (
                  <button key={sp.id} className={`pin ${spot?.id === sp.id ? "on" : ""}`}
                    style={{ left: `${m.px * 100}%`, top: `${m.py * 100}%` }}
                    onClick={() => chooseSpot(sp)} aria-label={sp.room}>{i + 1}</button>
                );
              })}
            </div>
            <div className="room-list">
              {plan.spots.map((sp, i) => (
                <button key={sp.id} className={`btn ${spot?.id === sp.id ? "primary" : ""}`} onClick={() => chooseSpot(sp)}>
                  <span className="num">{i + 1}</span>{sp.room}
                </button>
              ))}
            </div>
            <p className="muted">Stand at the numbered spot in that room, face the direction shown, then tap Lock.</p>
          </div>
        </div>
      )}

      {real && (
        <div className="overlay real">
          <div className="real-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={real.show === "after" && real.after ? real.after : real.before} alt="Room view" />
            {real.loading && <div className="busy"><div className="spinner" />Creating a real photo of this view… (10–30 s)</div>}
            {real.error && <div className="hint warn" style={{ position: "absolute", bottom: 16, top: "auto" }}>{real.error}</div>}
          </div>
          <div className="row">
            {real.after && (
              <button className="btn" onClick={() => setReal((r) => ({ ...r, show: r.show === "after" ? "before" : "after" }))}>
                {real.show === "after" ? "Show 3D view" : "Show real photo"}
              </button>
            )}
            {real.after && <a className="btn" href={real.after} download={`${(spot?.room || "room").replace(/[^a-z0-9]+/gi, "-")}-real.png`}>Save</a>}
            {!real.loading && <button className="btn" onClick={makeReal}>Try again</button>}
            <button className="btn primary" onClick={() => setReal(null)}>Close</button>
          </div>
        </div>
      )}

      {fullModelOpen && modelFileRef.current && (
        <FullModelViewer file={modelFileRef.current} onClose={() => setFullModelOpen(false)} />
      )}

      {busy && <div className="busy"><div className="spinner" />{busy}</div>}

      {!started && (
        <div className="overlay">
          <div className="card">
            <p className="eyebrow">Room Lens</p>
            <h2>Stand on the spot, then tap Start</h2>
            <p className="muted">Allow camera and motion access when asked.</p>
            <button className="btn primary big" onClick={start}>Start</button>
          </div>
        </div>
      )}

      {started && gyro && !locked && !busy && (
        <div className="hint">Face {spot ? spot.face : "the reference wall (demo: TV wall)"}, then tap <b>Lock</b></div>
      )}
      {started && !gyro && !busy && !spot && <div className="hint">No motion sensor: drag to look around</div>}
      {started && spot && (locked || !gyro) && !busy && !doorMsg && <div className="hint">Tap any door to open or close it</div>}
      {doorMsg && <div className="hint door">{doorMsg}</div>}
      {camError && <div className="hint warn">{camError}</div>}
      {uploadError && <div className="hint warn" role="alert">{uploadError}</div>}
      {conversionError && <div className="hint warn" role="alert">{conversionError}</div>}

      {started && (
        <footer className="lens-bottom">
          <div className="dock">
            <div className="row">
              {gyro && (
                <button className={`btn ${locked ? "" : "primary"}`} onClick={toggleLock}>
                  {locked ? "Unlock" : "Lock"}
                </button>
              )}
              <button className="btn icon" onClick={() => nudge(-2)} aria-label="Rotate left">⟲</button>
              <button className="btn icon" onClick={() => nudge(2)} aria-label="Rotate right">⟳</button>
              <button className={`btn ${split ? "primary" : ""}`} onClick={() => setSplit((s) => !s)}>Split</button>
              <button className="btn" onClick={() => setPicker(true)}>Rooms</button>
              {floorPlan && modelReady && <button className="btn" onClick={() => { setPlanPicker(true); setPanel(false); }}>Plan spot</button>}
              {modelReady && modelFileRef.current && <button className="btn" onClick={() => setFullModelOpen(true)}>Full 3D + markers</button>}
              {video360 && <button className="btn" onClick={() => {
                const media = video360Ref.current;
                if (!media) return;
                if (media.paused) media.play().catch(() => setConversionError("Tap Play 360° to start the video."));
                else media.pause();
              }}>{video360Playing ? "Pause 360°" : "Play 360°"}</button>}
              <button className="btn primary" onClick={makeReal} disabled={!!busy || real?.loading}>✨ Real photo</button>
            </div>
            {!split && (
              <label className="slider">
                <span>Now</span>
                <input type="range" min="0" max="100" value={opacity} onChange={(e) => setOpacity(+e.target.value)} />
                <span>Finished</span>
              </label>
            )}
            <label className="slider">
              <span>View angle</span>
              <input type="range" min="20" max="85" value={fov} aria-label="View angle; pinch with two fingers to zoom" onChange={(e) => setFov(+e.target.value)} />
              <span>{fov}° · pinch</span>
            </label>
          </div>
        </footer>
      )}
    </div>
  );
}
