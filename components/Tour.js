"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { buildHouse, updateDoors, toggleDoor, openAway, blocked, ft, toFeet } from "../lib/house/build";
import { PLAN } from "../lib/plans/revisedGround";
import { startFlow } from "../lib/track/flow";

// Walk the house on an empty plot, tracked by the BACK CAMERA (no gyroscope / compass):
//  • Android (Chrome): the phone's AR camera tracking. Every real step forward, back or
//    sideways and every turn is copied 1:1 into the house, at real size.
//  • iPhone: the camera picture is analysed. Picture sliding sideways = you turned,
//    picture growing / shrinking = you walk forward / backward.
//  • Doors open by themselves when you walk up to them (tapping also works).

const DEG = Math.PI / 180;
const EYE = 5;          // feet
const STEP_FT = 2.1;
const ENTRANCE = { x: 13.8, z: 34, heading: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const PLACES = [...PLAN.tour.filter((r) => r.label), ...PLAN.spots.map((s) => ({ ...s, label: s.room }))];

export default function Tour() {
  const mountRef = useRef(null);
  const overlayRef = useRef(null);
  const videoRef = useRef(null);
  const mapDot = useRef(null);
  const T = useRef({});
  const S = useRef({ x: 13.8, z: 34, tx: 13.8, tz: 34, yaw: 0, targetYaw: 0, mode: null, started: false, lookPitch: 0, grow: 0 });
  const [busy, setBusy] = useState("Building the house…");
  const [started, setStarted] = useState(false);
  const [mode, setMode] = useState(null);
  const [arOk, setArOk] = useState(false);
  const [place, setPlace] = useState("");
  const [door, setDoor] = useState(null);
  const [msg, setMsg] = useState("");
  const [startSpot, setStartSpot] = useState(null);
  const [moving, setMoving] = useState("");
  const [inWall, setInWall] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("spot");
    setStartSpot(PLAN.spots.find((x) => x.id === id) || null);
    if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported("immersive-ar").then(setArOk).catch(() => {});

    const mount = mountRef.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xbcd7ee);
    scene.fog = new THREE.Fog(0xbcd7ee, 25, 70);
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
    T.current.renderer = renderer;
    // a closed sky all around you: in AR the real camera picture never shows through
    const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 12), new THREE.MeshBasicMaterial({ color: 0xbcd7ee, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -1;
    scene.add(sky);
    const resize = () => {
      if (renderer.xr.isPresenting) return;
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    let house = null;
    const timer = setTimeout(() => {
      house = buildHouse(renderer, PLAN);
      scene.add(house.root);
      const earth = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: 0x8f9a6a }));
      earth.rotation.x = -Math.PI / 2; earth.position.y = ft(-1.4);
      house.root.add(earth);
      T.current.house = house;
      setBusy("");
    }, 30);

    const e2 = new THREE.Euler(0, 0, 0, "YXZ");
    const eye = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3(), loc = new THREE.Vector3();
    let last = performance.now(), n = 0, xrFrames = 0;

    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const s = S.current;
      if (house) updateDoors(house.doors, dt);

      if (s.mode === "ar") {
        // AR tracking moves the camera; we only pin the house so its entrance is where you stood
        if (s.anchor && house && ++xrFrames > 3) {
          camera.getWorldDirection(f);
          const y0 = Math.atan2(-f.x, -f.z), th = y0 + s.anchor.heading * DEG;
          const sx = ft(s.anchor.x), sz = ft(s.anchor.z);
          house.root.rotation.set(0, th, 0);
          house.root.position.set(
            camera.position.x - (sx * Math.cos(th) + sz * Math.sin(th)),
            camera.position.y - ft(EYE),
            camera.position.z - (-sx * Math.sin(th) + sz * Math.cos(th))
          );
          s.anchor = null;
        }
        if (house && !s.anchor) {
          house.root.position.y = camera.position.y - ft(EYE); // floor always under your feet
          loc.copy(camera.position); house.root.worldToLocal(loc);
          s.x = toFeet(loc.x); s.z = toFeet(loc.z);
          camera.getWorldDirection(f);
          s.yaw = Math.atan2(-f.x, -f.z) - house.root.rotation.y;
        }
      } else {
        xrFrames = 0;
        s.yaw = s.yaw + wrap(s.targetYaw - s.yaw) * (1 - Math.exp(-dt * 8));
        s.x += (s.tx - s.x) * (1 - Math.exp(-dt * 6));
        s.z += (s.tz - s.z) * (1 - Math.exp(-dt * 6));
        camera.position.set(ft(s.x), ft(EYE), ft(s.z));
        e2.set(-5 * DEG + s.lookPitch, s.yaw, 0);
        camera.quaternion.setFromEuler(e2);
      }

      if (house && s.started && ++n % 6 === 0) {
        // the door in front of you; walk up to a closed one and it opens
        camera.getWorldPosition(eye);
        T.current.eyePos = eye.clone();
        camera.getWorldDirection(f); f.y = 0; f.normalize();
        let best = null, bd = 2.6;
        for (const d of house.doors) {
          d.center.getWorldPosition(c); c.y = eye.y;
          const v = c.sub(eye), dist = v.length();
          if (dist < bd && v.normalize().dot(f) > Math.cos(50 * DEG)) { best = d; bd = dist; }
        }
        if (best && best.target === 0 && bd < 1.5 && best !== s.closedByUser) {
          openAway(best, eye);
          if (navigator.vibrate) navigator.vibrate(25);
          flash(`${best.name} opened`);
        }
        // a door panel right in front of your eyes is hidden, so it never blocks the whole screen
        for (const d of house.doors) for (const lf of d.leaves) {
          lf.getWorldPosition(c); c.y = eye.y;
          const near = c.distanceTo(eye) < 0.55;
          if (lf.visible === near) { lf.visible = !near; lf.parent.children.forEach((m) => (m.visible = !near)); }
        }
        if (s.closedByUser && s.closedByUser !== best) s.closedByUser = null;
        const st = best ? { name: best.name, open: best.target !== 0 } : null;
        if (best !== s.door || (best && st.open !== s.doorOpen)) setDoor(st);
        s.door = best; s.doorOpen = st && st.open;
        // where you are
        let pl = "", pd = 5;
        for (const p of PLACES) { const dd = Math.hypot(p.x - s.x, p.z - s.z); if (dd < pd) { pd = dd; pl = p.label.split(" · ")[0]; } }
        if (pl && pl !== s.place) { s.place = pl; setPlace(pl); }
      }
      sky.position.copy(camera.position);
      if (house && s.mode === "ar" && !s.anchor && n % 6 === 0) {
        const inWall = blocked(house.colliders, s.x, s.z, 0.15);
        if (inWall !== s.inWall) { s.inWall = inWall; setInWall(inWall); }
      }
      if (mapDot.current) {
        const mp = PLAN.mapPoint(s.x, s.z);
        mapDot.current.style.left = `${mp.px * 100}%`;
        mapDot.current.style.top = `${mp.py * 100}%`;
        mapDot.current.firstChild.style.transform = `rotate(${-s.yaw / DEG}deg)`;
      }
      renderer.render(scene, camera);
    });

    if (location.search.includes("debug")) { window.__tour = S.current; window.__flow = []; }
    return () => {
      clearTimeout(timer);
      if (T.current.stopFlow) T.current.stopFlow();
      if (T.current.stream) T.current.stream.getTracks().forEach((t) => t.stop());
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  function flash(t) {
    setMsg(t);
    clearTimeout(T.current.mt);
    T.current.mt = setTimeout(() => setMsg(""), 1600);
  }
  const spot = () => startSpot || ENTRANCE;

  function placeAtStart() {
    const s = S.current, sp = spot();
    s.x = s.tx = sp.x; s.z = s.tz = sp.z;
    s.yaw = s.targetYaw = -sp.heading * DEG;
    const house = T.current.house;
    if (house) { house.root.position.set(0, 0, 0); house.root.rotation.set(0, 0, 0); }
  }

  // ---------- Android: AR camera tracking ----------
  async function startAR() {
    const renderer = T.current.renderer, s = S.current;
    try {
      const session = await navigator.xr.requestSession("immersive-ar", {
        requiredFeatures: ["local"],
        optionalFeatures: ["dom-overlay"],
        domOverlay: { root: overlayRef.current },
      });
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType("local");
      await renderer.xr.setSession(session);
      placeAtStart();
      s.anchor = { ...spot() };
      s.mode = "ar"; s.started = true;
      setMode("ar"); setStarted(true);
      session.addEventListener("end", () => {
        renderer.xr.enabled = false;
        s.mode = null; s.started = false; setStarted(false); setMode(null);
        placeAtStart();
        window.dispatchEvent(new Event("resize"));
      });
    } catch (e) {
      flash("AR tracking could not start – using the camera instead");
      startCam();
    }
  }

  // ---------- iPhone / others: camera picture analysis ----------
  async function startCam() {
    const s = S.current;
    if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
      try { await DeviceMotionEvent.requestPermission(); } catch (e) { /* steps are optional */ }
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    } catch (e) {
      flash("Camera blocked – allow camera access and try again");
      return;
    }
    T.current.stream = stream;
    const v = videoRef.current;
    v.srcObject = stream;
    v.play().catch(() => {});
    placeAtStart();
    s.mode = "cam"; s.started = true; s.grow = 0;
    setMode("cam"); setStarted(true);

    let lastMove = 0;
    T.current.stopFlow = startFlow(v, ({ turn, grow, dt }) => {
      if (window.__flow) window.__flow.push([+(turn / DEG).toFixed(2), +grow.toFixed(3), +dt.toFixed(3)]);
      if (Math.abs(turn) > 0.2 * DEG) s.targetYaw += turn;          // ignore tiny jitter
      s.grow = s.grow * 0.6 + grow * 0.4;
      // strong steady growth with no step detected (slow, smooth walking) → still move
      const now = performance.now();
      if (Math.abs(s.grow) > 0.25 && now - s.lastStep > 900 && now - lastMove > 450) { lastMove = now; step(Math.sign(s.grow)); }
      setMoving(s.grow > 0.12 ? "forward" : s.grow < -0.12 ? "backward" : "");
    });
    // a step (felt by the phone's movement) moves you; the camera says forward or backward
    let avg = 9.81, armed = true;
    s.lastStep = 0;
    window.addEventListener("devicemotion", (e) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null || S.current.mode !== "cam") return;
      const m = Math.hypot(a.x, a.y, a.z);
      avg = avg * 0.9 + m * 0.1;
      const d = m - avg, t = performance.now();
      if (armed && d > 1.5 && t - s.lastStep > 320) { s.lastStep = t; armed = false; step(s.grow < -0.08 ? -1 : 1); }
      if (d < 0.3) armed = true;
    });
  }

  function start() {
    if (arOk) startAR(); else startCam();
  }

  function step(dir) {
    const s = S.current, house = T.current.house;
    if (!s.started || !house || s.mode === "ar") return;
    const dx = -Math.sin(s.yaw) * STEP_FT * dir, dz = -Math.cos(s.yaw) * STEP_FT * dir;
    const free = (x, z) => !blocked(house.colliders, x, z);
    if (free(s.tx + dx, s.tz + dz)) { s.tx += dx; s.tz += dz; }
    else if (free(s.tx + dx, s.tz)) s.tx += dx;
    else if (free(s.tx, s.tz + dz)) s.tz += dz;
    else { flash("Wall ahead – turn a little"); if (navigator.vibrate) navigator.vibrate(60); }
  }

  function tapDoor() {
    const d = S.current.door;
    if (!d) return;
    const T0 = T.current.renderer;
    let opened;
    if (d.target === 0) { const e = new THREE.Vector3(); (T0.xr.isPresenting ? T0.xr.getCamera() : null)?.getWorldPosition(e); opened = openAway(d, T0.xr.isPresenting ? e : T.current.eyePos || e); }
    else opened = toggleDoor(d);
    S.current.closedByUser = opened ? null : d;
    if (navigator.vibrate) navigator.vibrate(25);
    flash(`${d.name} ${opened ? "opened" : "closed"}`);
    setDoor({ name: d.name, open: opened });
  }
  function restart() {
    const s = S.current;
    placeAtStart();
    if (s.mode === "ar") s.anchor = { ...spot() };
    flash("You're back at the start – face into the house");
  }
  function exit() {
    const r = T.current.renderer;
    if (r.xr.isPresenting) r.xr.getSession().end();
  }

  // laptop: drag to look around, ↑ ↓ walk, ← → turn
  const drag = useRef(null);
  function onDown(e) { drag.current = { x: e.clientX, y: e.clientY, moved: 0 }; }
  function onMove(e) {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current.x = e.clientX; drag.current.y = e.clientY;
    drag.current.moved += Math.abs(dx) + Math.abs(dy);
    if (S.current.mode == null || S.current.mode === "keys") {
      const k = (70 * DEG) / window.innerHeight;
      S.current.targetYaw += dx * k;
      S.current.lookPitch = Math.max(-0.8, Math.min(0.8, S.current.lookPitch + dy * k));
    }
  }
  function onUp() {
    const tap = drag.current && drag.current.moved < 8;
    drag.current = null;
    if (tap) tapDoor();
  }
  useEffect(() => {
    const k = (e) => {
      const s = S.current;
      if (!s.started && T.current.house && e.key.startsWith("Arrow")) { placeAtStart(); s.started = true; s.mode = "keys"; setStarted(true); setMode("keys"); }
      if (e.key === "ArrowUp") step(1);
      if (e.key === "ArrowDown") step(-1);
      if (e.key === "ArrowLeft") s.targetYaw += 30 * DEG;
      if (e.key === "ArrowRight") s.targetYaw -= 30 * DEG;
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  return (
    <div className="stage">
      <div ref={mountRef} className="fill" />
      <div ref={overlayRef} className="fill overlay-root">
        <div className="fill touch" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)} />
        <div className="ui">
          <header className="top">
            {mode === "ar" ? <button className="chip" onClick={exit}>✕</button> : <Link href="/" className="chip">←</Link>}
            <span className="chip grow">{started ? place || PLAN.name : PLAN.name}</span>
            {started && <button className="chip" onClick={restart}>Restart</button>}
          </header>
          {busy && <div className="toast center"><span className="spinner" />{busy}</div>}
          {msg && <div className="toast">{msg}</div>}
          {started && inWall && <div className="wall-warn"><b>You&apos;re inside a wall</b><span>Step back, or tap Restart to start again at the entrance</span></div>}

          {!started && !busy && (
            <div className="sheet-wrap">
              <div className="card">
                <p className="eyebrow">Walk-through · {PLAN.name}</p>
                <h2>{startSpot ? `Start in: ${startSpot.room}` : "Start at the entrance"}</h2>
                <p className="muted">
                  Stand on the open plot, facing the way you&apos;d walk into the house. Hold the phone upright with the back camera free.
                  Then just walk: forward, backward, turn around. The camera follows you. Doors open as you reach them.
                </p>
                <button className="btn primary big" onClick={start}>Start walking</button>
                <p className="muted small">{arOk ? "Your phone supports AR camera tracking – best accuracy." : "Camera tracking. Point the camera at the ground and surroundings, not the sky."}</p>
              </div>
            </div>
          )}

          {started && (
            <>
              <div className="map">
                <img src={PLAN.map} alt="" />
                <span className="dot" ref={mapDot}><span>▲</span></span>
              </div>
              {door && !door.open && <button className="door-btn" onClick={tapDoor}>🚪 Tap to open the {door.name.toLowerCase()}</button>}
              <p className="walk-hint">
                {mode === "ar" && "Camera tracking on · walk, turn, look around"}
                {mode === "cam" && (moving ? `Walking ${moving}` : "Camera tracking on · walk or turn")}
                {mode === "keys" && "↑ ↓ walk · ← → turn · drag to look"}
              </p>
            </>
          )}
        </div>
      </div>
      <video ref={videoRef} className={mode === "cam" ? "cam-peek" : "cam-hidden"} playsInline muted autoPlay />
    </div>
  );
}
