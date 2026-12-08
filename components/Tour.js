"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { buildHouse, updateDoors, toggleDoor, openAway, blocked, ft, toFeet } from "../lib/house/build";
import { PLAN } from "../lib/plans/revisedGround";
import { startFlow } from "../lib/track/flow";
import { makeGuide } from "../lib/house/guide";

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
const _zee = new THREE.Vector3(0, 0, 1), _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const _eu = new THREE.Euler();
function deviceQuat(q, alpha, beta, gamma, orientDeg) {
  _eu.set(beta * DEG, alpha * DEG, -gamma * DEG, "YXZ");
  q.setFromEuler(_eu).multiply(_q1).multiply(_q0.setFromAxisAngle(_zee, -orientDeg * DEG));
  return q;
}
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
  const [placing, setPlacing] = useState(false);
  const [floorSeen, setFloorSeen] = useState(false);
  const [size, setSize] = useState("real");
  const [fps, setFps] = useState(0);
  const [roomMode, setRoomMode] = useState(false);
  const [guide, setGuideState] = useState(false);
  function setGuide(on) {
    S.current.guide = on; setGuideState(on);
    const g = T.current.guide; if (!g) return;
    g.setOn(on);
    // on the laptop keep a plain ground so the preview looks like an empty plot
    if (on && S.current.mode !== "ar" && T.current.house) T.current.house.earth.visible = true;
  }

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("spot");
    setStartSpot(PLAN.spots.find((x) => x.id === id) || null);
    setRoomMode(new URLSearchParams(location.search).has("room"));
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
    T.current.camera = camera;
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
      house.earth = earth;
      T.current.guide = makeGuide(house, PLAN);
      T.current.house = house;
      setBusy("");
    }, 30);

    const e2 = new THREE.Euler(0, 0, 0, "YXZ");
    const eye = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3(), loc = new THREE.Vector3();
    let last = performance.now(), n = 0, xrFrames = 0;

    // floor marker shown while you choose where the main door goes
    const reticle = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a1a }));
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a1a }));
    arrow.position.set(0, 0, -0.36);
    reticle.add(ring, arrow); reticle.visible = false; reticle.matrixAutoUpdate = true;
    scene.add(reticle);
    T.current.reticle = reticle;
    T.current.scene = scene; T.current.sky = sky;

    renderer.setAnimationLoop((time, frame) => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const s = S.current;
      if (house) updateDoors(house.doors, dt);
      s.fn = (s.fn || 0) + 1;
      if (!s.ft) s.ft = now;
      if (now - s.ft > 1000) { setFps(Math.round((s.fn * 1000) / (now - s.ft))); s.fn = 0; s.ft = now; }

      if (s.mode === "ar") {
        // REAL AR: the camera picture is visible, the house stands on your real floor
        if (s.placing) {
          if (house) house.root.visible = false;
          const src = T.current.hitSource;
          if (frame && src) {
            const hits = frame.getHitTestResults(src);
            if (hits.length) {
              const pose = hits[0].getPose(renderer.xr.getReferenceSpace());
              const p = pose.transform.position;
              camera.getWorldDirection(f);
              reticle.position.set(p.x, p.y, p.z);
              reticle.rotation.set(0, Math.atan2(-f.x, -f.z), 0);
              reticle.visible = true;
              if (!s.floorSeen) { s.floorSeen = true; setFloorSeen(true); }
            } else reticle.visible = false;
          }
          if (s.roomAuto && house && (s.floorSeen || now - s.placeStart > 3000)) s.placeNow = true;
          if (s.placeNow && house) {
            s.placeNow = false;
            camera.getWorldDirection(f);
            const yaw = Math.atan2(-f.x, -f.z);
            let at = reticle.visible ? reticle.position.clone() : camera.position.clone().setY(camera.position.y - ft(EYE));
            if (s.roomAuto) at = new THREE.Vector3(camera.position.x, reticle.visible ? reticle.position.y : camera.position.y - ft(EYE), camera.position.z);
            const table = s.size === "table", k = table ? 1 / 40 : 1;
            const a = table ? { x: 17, z: 20.5, heading: 0 } : s.anchor;
            const th = yaw + a.heading * DEG, sx = ft(a.x) * k, sz = ft(a.z) * k;
            house.root.scale.setScalar(k);
            house.root.rotation.set(0, th, 0);
            house.root.position.set(at.x - (sx * Math.cos(th) + sz * Math.sin(th)), at.y, at.z - (-sx * Math.sin(th) + sz * Math.cos(th)));
            house.root.visible = true;
            if (table) for (const d of house.doors) if (d.target === 0) toggleDoor(d);
            reticle.visible = false;
            s.placing = false; setPlacing(false);
          }
        } else if (house) {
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
        if (s.mode === "look" && s.devQ) {
          camera.quaternion.slerp(s.devQ, 1 - Math.exp(-dt * 14));   // smooth, follows the phone
          camera.getWorldDirection(f); s.yaw = Math.atan2(-f.x, -f.z);
        } else {
          e2.set(-5 * DEG + s.lookPitch, s.yaw, 0);
          camera.quaternion.setFromEuler(e2);
        }
      }

      if (house && s.started && !s.placing && s.size !== "table" && !s.guide && ++n % 6 === 0) {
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
      if (T.current.guide) T.current.guide.update(camera);
      if (house && s.mode === "ar" && !s.placing && s.size !== "table" && !s.guide && n % 6 === 0) {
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

    const noSelect = (e) => { if (e.target.closest && e.target.closest("button,a")) e.preventDefault(); };
    overlayRef.current.addEventListener("beforexrselect", noSelect);
    if (location.search.includes("debug")) { window.__tour = S.current; window.__flow = []; }
    return () => {
      clearTimeout(timer);
      if (T.current.stopFlow) T.current.stopFlow();
      if (T.current.offOri) T.current.offOri();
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
    if (house) { house.root.position.set(0, 0, 0); house.root.rotation.set(0, 0, 0); house.root.scale.setScalar(1); }
  }

  // ---------- Android: real AR (your plot through the camera, the house standing on it) ----------
  async function startAR(sz = "real", withGuide = false, room = false) {
    const renderer = T.current.renderer, s = S.current, scene = T.current.scene;
    try {
      const session = await navigator.xr.requestSession("immersive-ar", {
        requiredFeatures: ["local"],
        optionalFeatures: ["hit-test", "dom-overlay", "local-floor"],
        domOverlay: { root: overlayRef.current },
      });
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType("local");
      renderer.xr.setFramebufferScaleFactor(0.6);   // lighter = smoother on phones
      T.current.camera.near = sz === "table" ? 0.05 : 0.4; // real size: walls/doors closer than 40 cm are cut away
      T.current.camera.updateProjectionMatrix();
      await renderer.xr.setSession(session);
      try {
        const viewer = await session.requestReferenceSpace("viewer");
        T.current.hitSource = await session.requestHitTestSource({ space: viewer });
      } catch (e) { T.current.hitSource = null; }
      placeAtStart();
      scene.background = null; scene.fog = null; T.current.sky.visible = false;
      if (T.current.house) T.current.house.earth.visible = false;
      s.anchor = { ...spot() };
      s.size = sz; setSize(sz);
      setGuide(withGuide);
      s.placing = true; s.floorSeen = false; setPlacing(true); setFloorSeen(false);
      s.roomAuto = room; s.placeStart = performance.now();
      s.mode = "ar"; s.started = true;
      setMode("ar"); setStarted(true);
      session.addEventListener("select", () => {
        if (S.current.placing) S.current.placeNow = true;
        else if (S.current.size !== "table") tapDoor();
      });
      session.addEventListener("end", () => {
        renderer.xr.enabled = false;
        T.current.hitSource = null;
        T.current.camera.near = 0.05; T.current.camera.updateProjectionMatrix();
        scene.background = new THREE.Color(0xbcd7ee); scene.fog = new THREE.Fog(0xbcd7ee, 25, 70); T.current.sky.visible = true;
        const h = T.current.house;
        if (h) { h.earth.visible = true; h.root.visible = true; h.root.scale.setScalar(1); }
        setGuide(false);
        s.mode = null; s.started = false; s.placing = false; s.size = "real";
        setStarted(false); setMode(null); setPlacing(false);
        placeAtStart();
        window.dispatchEvent(new Event("resize"));
      });
    } catch (e) {
      flash("AR could not start – using the camera instead");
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

  // ROOM VIEW: stand in the room, the finished room appears around you; move the phone to look around
  async function startRoom() {
    if (arOk) return startAR("real", false, true);
    const s = S.current;
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      try { await DeviceOrientationEvent.requestPermission(); } catch (e) { /* drag fallback */ }
    }
    placeAtStart();
    s.mode = "look"; s.started = true; s.devQ = null; s.lookOff = null;
    setMode("look"); setStarted(true);
    const q = new THREE.Quaternion(), fwd = new THREE.Vector3();
    const onOri = (e) => {
      if (e.alpha == null || S.current.mode !== "look") return;
      const o = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
      deviceQuat(q, e.alpha, e.beta, e.gamma, o);
      if (!s.lookOff) {   // first reading: the way you face now = the room's "face this way"
        fwd.set(0, 0, -1).applyQuaternion(q);
        const devYaw = Math.atan2(-fwd.x, -fwd.z);
        s.lookOff = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.targetYaw - devYaw);
      }
      s.devQ = (s.devQ || new THREE.Quaternion()).copy(s.lookOff).multiply(q);
    };
    window.addEventListener("deviceorientation", onOri);
    T.current.offOri = () => window.removeEventListener("deviceorientation", onOri);
  }
  function previewGuide() {
    const s = S.current;
    placeAtStart(); s.started = true; s.mode = "keys"; setStarted(true); setMode("keys");
    setGuide(true);
  }
  function start(sz, withGuide) {
    if (arOk) startAR(sz, withGuide); else startCam();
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
    if (s.mode === "look") { placeAtStart(); s.lookOff = null; flash("Re-centred – face the way shown for this room"); return; }
    placeAtStart();
    if (s.mode === "ar") { s.anchor = { ...spot() }; s.placing = true; setPlacing(true); flash("Point at the floor and tap to place the house again"); return; }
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
    if (S.current.mode == null || S.current.mode === "keys" || (S.current.mode === "look" && !S.current.devQ)) {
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
            {started && mode !== "ar" && <button className="chip" onClick={() => setGuide(!guide)}>{guide ? "Full house" : "Site guide"}</button>}
            {started && <button className="chip" onClick={restart}>Restart</button>}
          </header>
          {busy && <div className="toast center"><span className="spinner" />{busy}</div>}
          {msg && <div className="toast">{msg}</div>}
          {started && placing && S.current.roomAuto && <div className="place-hint"><b>Hold still…</b><span>Point the camera at the floor for a moment</span></div>}
          {started && placing && !S.current.roomAuto && (
            <div className="place-hint">
              {floorSeen ? <><b>Tap to place</b><span>{size === "table" ? "The mini house will stand on the orange ring" : "The orange ring is where the MAIN DOOR goes. The arrow points into the house."}</span></>
                : <><b>Find the floor</b><span>Point the camera at the ground and move the phone slowly</span></>}
            </div>
          )}
          {started && inWall && !placing && size !== "table" && <div className="toast">You&apos;re walking through a wall</div>}

          {!started && !busy && (
            <div className="sheet-wrap">
              <div className="card">
                <p className="eyebrow">Walk-through · {PLAN.name}</p>
                {roomMode && startSpot ? (
                  <>
                    <h2>{startSpot.room}</h2>
                    <p className="muted">Stand in the middle of the {startSpot.room.toLowerCase()} on site and face <b>{startSpot.face}</b>. Tap <b>View</b>: the finished room appears around you. Turn, tilt the phone up and down to look around.</p>
                    <button className="btn primary big" onClick={startRoom}>View</button>
                    <Link className="btn big" href="/rooms" style={{ marginTop: 10 }}>Pick another room</Link>
                  </>
                ) : (<>
                <h2>{startSpot ? `Start in: ${startSpot.room}` : "Start at the entrance"}</h2>
                <p className="muted">
                  Stand on the open plot, facing the way you&apos;d walk into the house. Hold the phone upright with the back camera free.
                  Then just walk: forward, backward, turn around. The camera follows you. Doors open as you reach them.
                </p>
                {arOk ? (
                  <>
                    <button className="btn primary big" onClick={() => start("real", true)}>AR · site guide (what goes where)</button>
                    <button className="btn big" onClick={() => start("real")} style={{ marginTop: 10 }}>AR · full house (real size)</button>
                    <button className="btn big" onClick={() => start("table")} style={{ marginTop: 10 }}>AR · table size (mini model)</button>
                  </>
                ) : (
                  <>
                    <Link className="btn primary big" href="/ar">See it in AR (iPhone / iPad)</Link>
                    <button className="btn big" onClick={() => start()} style={{ marginTop: 10 }}>3D walk-through (camera tracking)</button>
                  </>
                )}
                <button className="btn big" onClick={previewGuide} style={{ marginTop: 10 }}>Preview the site guide here</button>
                </>)}
                <p className="muted small">{arOk ? "You'll see your real plot through the camera with the house standing on it." : "iPhone/iPad: AR opens in Apple's own AR viewer."}</p>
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
                {mode === "ar" && `${fps} fps · `}
                {mode === "ar" && guide && "Walk around the site · each spot shows what goes there"}
                {mode === "ar" && !guide && (size === "table" ? "Walk around the mini house · Restart to place it again" : "Walk, turn, look around · doors open as you reach them")}
                {mode === "cam" && (moving ? `Walking ${moving}` : "Camera tracking on · walk or turn")}
                {mode === "keys" && "↑ ↓ walk · ← → turn · drag to look"}
                {mode === "look" && (S.current.devQ ? "Move the phone to look around · Restart re-centres" : "Drag to look around")}
              </p>
            </>
          )}
        </div>
      </div>
      <video ref={videoRef} className={mode === "cam" ? "cam-peek" : "cam-hidden"} playsInline muted autoPlay />
    </div>
  );
}
