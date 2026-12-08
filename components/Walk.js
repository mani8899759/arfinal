"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { buildHouse, updateDoors, toggleDoor, blocked, ft, toFeet } from "../lib/house/build";
import { createScanner, parseQr } from "../lib/qr/scan";
import { PLAN } from "../lib/plans/revisedGround";

const DEG = Math.PI / 180;
const EYE = 1.5;   // metres: phone held at eye level
const STEP = 0.65; // metres per detected step

// device orientation → camera quaternion (W3C convention)
const zee = new THREE.Vector3(0, 0, 1);
const eul = new THREE.Euler();
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
function orientationToQuaternion(q, alpha, beta, gamma, orient) {
  eul.set(beta, alpha, -gamma, "YXZ");
  q.setFromEuler(eul);
  q.multiply(q1);
  q.multiply(q0.setFromAxisAngle(zee, -orient));
}

// Phases: start → scan → face → walk
// Modes:  "xr"   Android Chrome (WebXR): the phone tracks your real walking
//         "step" iPhone / others: gyroscope turns the view, your steps move you forward
export default function Walk() {
  const videoRef = useRef(null);
  const mountRef = useRef(null);
  const overlayRef = useRef(null);
  const mapDot = useRef(null);
  const T = useRef({});
  const S = useRef({ orientation: null, gyro: false, phase: "start", mode: "step", spot: null, yawFix: 0, lon: 0, lat: 0,
    pos: new THREE.Vector3(), target: new THREE.Vector3(), steps: 0, hideHouse: false, alignXR: false, mapYaw: 0 });

  const [phase, setPhaseState] = useState("start");
  const [mode, setMode] = useState("step");
  const [spot, setSpot] = useState(null);
  const [busy, setBusy] = useState("Building the house…");
  const [msg, setMsg] = useState("");
  const [near, setNear] = useState("");
  const [opacity, setOpacity] = useState(100);
  const [steps, setSteps] = useState(0);
  const [xrOK, setXrOK] = useState(false);
  const setPhase = (p) => { S.current.phase = p; setPhaseState(p); };
  const [linked, setLinked] = useState(null); // opened from a sticker link (?spot=…)
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("spot");
    setLinked(PLAN.spots.find((x) => x.id === id) || null);
  }, []);

  // ---------- 3D ----------
  useEffect(() => {
    const mount = mountRef.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.xr.enabled = true;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(65, 1, 0.05, 300);
    const rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);
    const world = new THREE.Group();
    scene.add(world);

    const resize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    let house = null;
    const t = setTimeout(() => {
      house = buildHouse(renderer, PLAN);
      world.add(house.root);
      T.current.house = house;
      setBusy("");
    }, 30);

    const target = new THREE.Quaternion();
    const yawE = new THREE.Euler(), look = new THREE.Euler(0, 0, 0, "YXZ");
    const fwd = new THREE.Vector3(), eye = new THREE.Vector3(), c = new THREE.Vector3();
    let last = performance.now();

    renderer.setAnimationLoop((time, frame) => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = S.current;
      if (house) updateDoors(house.doors, dt);
      world.visible = !s.hideHouse && s.phase === "walk";

      if (frame && renderer.xr.isPresenting) {
        // ---- WebXR: real walking. Line the house up once, at the spot, facing the arrow. ----
        const xc = renderer.xr.getCamera();
        xc.getWorldDirection(fwd);
        if (s.alignXR && s.spot) {
          const theta = Math.atan2(-fwd.x, -fwd.z) + s.spot.heading * DEG;
          world.rotation.set(0, theta, 0);
          const sp = new THREE.Vector3(ft(s.spot.x), 0, ft(s.spot.z)).applyAxisAngle(new THREE.Vector3(0, 1, 0), theta);
          eye.setFromMatrixPosition(xc.matrixWorld);
          world.position.set(eye.x - sp.x, 0, eye.z - sp.z);
          s.alignXR = false;
        }
        eye.setFromMatrixPosition(xc.matrixWorld);
        s.pos.copy(world.worldToLocal(eye.clone()));
        s.mapYaw = Math.atan2(-fwd.x, -fwd.z) - world.rotation.y;
      } else {
        // ---- gyroscope turning (drag on a laptop); steps move the rig ----
        if (s.gyro && s.orientation) {
          const { alpha, beta, gamma } = s.orientation;
          const orient = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) * DEG;
          orientationToQuaternion(target, alpha * DEG, beta * DEG, gamma * DEG, orient);
          const gap = camera.quaternion.angleTo(target);
          camera.quaternion.slerp(target, 1 - Math.exp(-dt * (gap > 3 * DEG ? 45 : gap > 0.8 * DEG ? 24 : 12)));
          yawE.setFromQuaternion(camera.quaternion, "YXZ");
          s.camYaw = yawE.y;
        } else {
          look.set(s.lat, s.lon, 0);
          target.setFromEuler(look);
          camera.quaternion.slerp(target, 1 - Math.exp(-dt * 20));
        }
        rig.rotation.y = s.yawFix;
        rig.position.lerp(s.target, 1 - Math.exp(-dt * 6));
        s.pos.copy(rig.position);
        camera.getWorldDirection(fwd);
        s.mapYaw = Math.atan2(-fwd.x, -fwd.z);
      }

      if (house && s.phase === "walk") {
        // the door you're facing (hint + forgiving taps)
        if ((s.frameN = (s.frameN || 0) + 1) % 10 === 0) {
          const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
          eye.setFromMatrixPosition(cam.matrixWorld);
          cam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
          let best = null, bestD = 2.4;
          for (const d of house.doors) {
            d.center.getWorldPosition(c); c.y = eye.y;
            const v = c.sub(eye), dist = v.length();
            if (dist < bestD && v.normalize().dot(fwd) > Math.cos(40 * DEG)) { best = d; bestD = dist; }
          }
          if (best !== s.nearDoor) s.nearDoor = best;
          const label = best ? `${best.name} · tap to ${best.target === 0 ? "open" : "close"}` : "";
          if (label !== s.nearLabel) { s.nearLabel = label; setNear(label); }
        }
        if (mapDot.current) {
          const pp = PLAN.mapPoint(toFeet(s.pos.x), toFeet(s.pos.z));
          mapDot.current.style.left = `${pp.px * 100}%`;
          mapDot.current.style.top = `${pp.py * 100}%`;
          mapDot.current.firstChild.style.transform = `rotate(${-s.mapYaw / DEG}deg)`;
        }
      }
      renderer.render(scene, camera);
    });

    // door taps (WebXR: a screen tap arrives as "select" with a ray)
    const ray = new THREE.Raycaster();
    const tryDoor = (origin, dir) => {
      if (!house) return false;
      ray.set(origin, dir);
      ray.far = 5;
      const hit = ray.intersectObjects(house.doors.flatMap((d) => d.leaves), false)[0];
      const door = hit?.object.userData.ref || S.current.nearDoor;
      if (!door) return false;
      const opened = toggleDoor(door);
      if (navigator.vibrate) navigator.vibrate(20);
      flash(`${door.name} ${opened ? "opened" : "closed"}`);
      S.current.nearLabel = null;
      return true;
    };
    const ctrl = renderer.xr.getController(0);
    ctrl.addEventListener("select", () => {
      const o = new THREE.Vector3().setFromMatrixPosition(ctrl.matrixWorld);
      const d = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(ctrl.matrixWorld));
      tryDoor(o, d);
    });
    scene.add(ctrl);

    T.current = { ...T.current, renderer, camera, rig, world, tryDoor };
    if (location.search.includes("debug")) window.__walk = S.current;
    navigator.xr?.isSessionSupported?.("immersive-ar").then((ok) => setXrOK(!!ok)).catch(() => {});

    return () => {
      clearTimeout(t);
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function flash(text) {
    setMsg(text);
    clearTimeout(T.current.msgTimer);
    T.current.msgTimer = setTimeout(() => setMsg(""), 1800);
  }

  // ---------- start: permissions, camera, scanning ----------
  async function start() {
    for (const E of [typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent, typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent]) {
      if (E && typeof E.requestPermission === "function") { try { await E.requestPermission(); } catch (e) { /* fallback */ } }
    }
    window.addEventListener("deviceorientation", (e) => {
      if (e.alpha == null) return;
      S.current.orientation = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
      S.current.gyro = true;
    });
    listenForSteps();
    setPhase("scan");
    await startCamera();
    const direct = new URLSearchParams(location.search).get("spot");
    const ds = direct && PLAN.spots.find((x) => x.id === direct);
    if (ds) openSpot(ds);
    const scanner = createScanner();
    T.current.stopScan = scanner.run(videoRef.current, () => S.current.phase === "scan", async (text) => {
      const q = parseQr(text);
      const s = q && q.planId === PLAN.id && PLAN.spots.find((x) => x.id === q.spotId);
      if (s) openSpot(s); else flash("This isn't a sticker for this house.");
    });
  }

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } },
        audio: false,
      });
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
      T.current.stream = stream;
    } catch (e) { /* no camera (laptop): direct links still work */ }
  }
  function stopCamera() {
    T.current.stream?.getTracks().forEach((t) => t.stop());
    T.current.stream = null;
  }
  function openSpot(s) {
    if (navigator.vibrate) navigator.vibrate(30);
    S.current.spot = s;
    setSpot(s);
    setPhase("face");
  }

  // ---------- enter the house at the spot ----------
  async function enter() {
    const s = S.current, sp = s.spot;
    if (xrOK) {
      try {
        stopCamera(); // WebXR uses the camera itself
        const session = await navigator.xr.requestSession("immersive-ar", {
          requiredFeatures: ["local-floor"],
          optionalFeatures: ["dom-overlay"],
          domOverlay: { root: overlayRef.current },
        });
        const { renderer } = T.current;
        renderer.xr.setReferenceSpaceType("local-floor");
        await renderer.xr.setSession(session);
        s.mode = "xr"; setMode("xr");
        s.alignXR = true;
        session.addEventListener("end", () => { s.mode = "step"; setMode("step"); setPhase("scan"); startCamera(); });
        setPhase("walk");
        return;
      } catch (e) {
        await startCamera();
        flash("Real walking isn't available here – using step mode");
      }
    }
    s.mode = "step"; setMode("step");
    const p = new THREE.Vector3(ft(sp.x), EYE, ft(sp.z));
    s.target.copy(p);
    T.current.rig.position.copy(p);
    const facing = -sp.heading * DEG;
    if (s.gyro) s.yawFix = facing - (s.camYaw || 0); else { s.yawFix = 0; s.lon = facing; s.lat = 0; }
    s.steps = 0; setSteps(0);
    setPhase("walk");
  }

  // ---------- walking by steps (accelerometer peaks) ----------
  function listenForSteps() {
    let avg = 9.81, lastStep = 0, armed = true;
    window.addEventListener("devicemotion", (e) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      const m = Math.hypot(a.x, a.y, a.z);
      avg = avg * 0.9 + m * 0.1;
      const d = m - avg, now = performance.now();
      if (armed && d > 1.6 && now - lastStep > 330) { lastStep = now; armed = false; stepForward(); }
      if (d < 0.3) armed = true;
    });
  }
  function stepForward(dist = STEP) {
    const s = S.current;
    if (s.phase !== "walk" || s.mode !== "step") return;
    const { camera, house } = T.current;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 1e-4) return;
    dir.normalize();
    const next = s.target.clone().addScaledVector(dir, dist);
    const free = (v) => !blocked(house.colliders, toFeet(v.x), toFeet(v.z));
    if (!free(next)) {
      const nx = s.target.clone(); nx.x = next.x;
      const nz = s.target.clone(); nz.z = next.z;
      if (free(nx)) s.target.copy(nx); else if (free(nz)) s.target.copy(nz);
      else { flash("Wall ahead – open the door or turn"); return; }
    } else s.target.copy(next);
    s.steps++; setSteps(s.steps);
  }
  useEffect(() => { // laptop testing: ↑ / ↓
    const k = (e) => { if (e.key === "ArrowUp") stepForward(); if (e.key === "ArrowDown") stepForward(-STEP); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- touch: tap a door; drag to look (laptop) or fine-tune (phone) ----------
  const drag = useRef(null);
  function onDown(e) { drag.current = { x: e.clientX, y: e.clientY, moved: 0 }; }
  function onMove(e) {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current.x = e.clientX; drag.current.y = e.clientY;
    drag.current.moved += Math.abs(dx) + Math.abs(dy);
    const s = S.current;
    if (!s.gyro) {
      const k = (65 * DEG) / window.innerHeight;
      s.lon += dx * k;
      s.lat = Math.max(-1.3, Math.min(1.3, s.lat + dy * k));
    } else if (s.phase === "walk") s.yawFix += dx * 0.0015;
  }
  function onUp(e) {
    const tap = drag.current && drag.current.moved < 8;
    drag.current = null;
    if (!tap || S.current.phase !== "walk" || S.current.mode !== "step") return;
    const { camera, renderer } = T.current;
    const r = renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    T.current.tryDoor(ray.ray.origin, ray.ray.direction);
  }

  const exitXR = () => T.current.renderer.xr.getSession()?.end();
  const pp = spot ? PLAN.mapPoint(spot.x, spot.z) : null;

  return (
    <div className="stage">
      <video ref={videoRef} className="fill video" playsInline muted autoPlay />
      <div ref={mountRef} className="fill" style={{ opacity: phase === "walk" && mode === "step" ? opacity / 100 : 1 }} />
      <div className="fill touch" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)} />

      <div ref={overlayRef} className="ui">
        <header className="top">
          {mode === "xr" ? <button className="chip" onClick={exitXR}>✕ Exit</button> : <Link href="/" className="chip">←</Link>}
          <span className="chip grow">{spot ? spot.room : PLAN.name}</span>
        </header>

        {busy && <div className="toast center"><span className="spinner" />{busy}</div>}
        {msg && <div className="toast">{msg}</div>}
        {!msg && near && phase === "walk" && <div className="toast door">🚪 {near}</div>}

        {phase === "start" && !busy && (
          <div className="sheet-wrap">
            <div className="card">
              <p className="eyebrow">Walk-through · {PLAN.name}</p>
              <h2>{linked ? `You're at: ${linked.room}` : "Scan a sticker, then walk"}</h2>
              <p className="muted">Stand on a sticker, face its arrow, and the finished home appears around you. Walk to move. Tap a door to open it.</p>
              <button className="btn primary big" onClick={start}>Start</button>
              <p className="muted small">{xrOK ? "This phone supports real walking." : "On this phone, walking is detected from your steps."}</p>
            </div>
          </div>
        )}

        {phase === "scan" && (
          <>
            <div className="finder"><span /></div>
            <p className="scan-text">Point at a sticker on the floor</p>
          </>
        )}

        {phase === "face" && spot && (
          <div className="bottom card face">
            <div className="face-row">
              <div className="mini">
                <img src={PLAN.map} alt="" />
                <span className="dot" style={{ left: `${pp.px * 100}%`, top: `${pp.py * 100}%` }}><span style={{ transform: `rotate(${spot.heading}deg)` }}>▲</span></span>
              </div>
              <div>
                <p className="eyebrow">You are here</p>
                <b>{spot.room}</b>
                <p className="muted">Stand on the sticker and face where its arrow points.</p>
              </div>
            </div>
            <div className="row">
              <button className="btn" onClick={() => setPhase("scan")}>Rescan</button>
              <button className="btn primary grow" onClick={enter}>I&apos;m facing the arrow</button>
            </div>
          </div>
        )}

        {phase === "walk" && (
          <>
            <div className="map">
              <img src={PLAN.map} alt="" />
              <span className="dot" ref={mapDot}><span>▲</span></span>
            </div>
            <div className="bottom dock">
              <p className="tip">{mode === "xr" ? "Walk normally – the home moves with you. Tap a door to open it." : `Walk to move · ${steps} steps · tap a door to open it`}</p>
              <div className="row">
                <button className="btn" onClick={() => (mode === "xr" ? exitXR() : setPhase("scan"))}>Scan another</button>
                <button className="btn" onPointerDown={() => (S.current.hideHouse = true)} onPointerUp={() => (S.current.hideHouse = false)} onPointerLeave={() => (S.current.hideHouse = false)}>Hold: real</button>
                {mode === "step" && <button className="btn" onClick={enter}>Realign</button>}
              </div>
              {mode === "step" && (
                <label className="slider"><span>Now</span><input type="range" min="0" max="100" value={opacity} onChange={(e) => setOpacity(+e.target.value)} /><span>Finished</span></label>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
