"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { buildHouse, updateDoors, toggleDoor, blocked, ft } from "../lib/house/build";
import { PLAN } from "../lib/plans/revisedGround";

// Walk through the home with your body, nothing else:
//  • a step you take       → you move forward ~2 ft in the direction you face
//  • turning your body      → the view turns the same amount (only left/right is used;
//                             tilting or shaking the phone is ignored, small wobbles are filtered out)
//  • tap                    → opens the door in front of you
// No buttons to hold, no tracking of the camera image, no GPS (GPS is 5–20 m off indoors).

const DEG = Math.PI / 180;
const EYE = 5;         // feet
const STEP_FT = 2.1;   // one step
const DEAD_ZONE = 2.5 * DEG;

const zee = new THREE.Vector3(0, 0, 1);
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const eul = new THREE.Euler();
const fwdV = new THREE.Vector3();
// Which way the back of the phone points, left/right only (radians, three.js yaw)
function phoneYaw(alpha, beta, gamma, orient) {
  eul.set(beta * DEG, alpha * DEG, -gamma * DEG, "YXZ");
  const q = new THREE.Quaternion().setFromEuler(eul).multiply(q1).multiply(q0.setFromAxisAngle(zee, -orient));
  fwdV.set(0, 0, -1).applyQuaternion(q);
  if (Math.hypot(fwdV.x, fwdV.z) < 0.2) { fwdV.set(0, 1, 0).applyQuaternion(q); fwdV.negate(); } // phone held flat: use its top edge
  return Math.atan2(-fwdV.x, -fwdV.z);
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const PLACES = [...PLAN.tour.filter((r) => r.label), ...PLAN.spots.map((s) => ({ ...s, label: s.room }))];

export default function Tour() {
  const mountRef = useRef(null);
  const mapDot = useRef(null);
  const T = useRef({});
  const S = useRef({ x: 13.8, z: 34, tx: 13.8, tz: 34, yaw: 0, targetYaw: 0, sensorYaw: null, offset: 0, started: false, lookPitch: 0, dragYaw: 0 });
  const [busy, setBusy] = useState("Building the house…");
  const [started, setStarted] = useState(false);
  const [place, setPlace] = useState("");
  const [door, setDoor] = useState(null);
  const [msg, setMsg] = useState("");
  const [steps, setSteps] = useState(0);
  const [startSpot, setStartSpot] = useState(null);
  const [noSensor, setNoSensor] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("spot");
    const sp = PLAN.spots.find((x) => x.id === id) || null;
    setStartSpot(sp);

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
    const resize = () => {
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
      T.current.house = house;
      setBusy("");
    }, 30);

    const e2 = new THREE.Euler(0, 0, 0, "YXZ");
    const eye = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3();
    let last = performance.now(), n = 0;
    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const s = S.current;
      if (house) updateDoors(house.doors, dt);

      // turning: follow the body, calmly
      if (s.sensorYaw != null) {
        const want = wrap(s.sensorYaw + s.offset);
        if (Math.abs(wrap(want - s.targetYaw)) > DEAD_ZONE) s.targetYaw = want;
      }
      s.yaw = s.yaw + wrap(s.targetYaw - s.yaw) * (1 - Math.exp(-dt * 5));
      // moving: glide to where the last step put you
      s.x += (s.tx - s.x) * (1 - Math.exp(-dt * 6));
      s.z += (s.tz - s.z) * (1 - Math.exp(-dt * 6));

      camera.position.set(ft(s.x), ft(EYE), ft(s.z));
      e2.set(-5 * DEG + s.lookPitch, s.yaw + s.dragYaw, 0);
      camera.quaternion.setFromEuler(e2);

      if (house && s.started && ++n % 8 === 0) {
        // door in front of you
        eye.copy(camera.position);
        camera.getWorldDirection(f); f.y = 0; f.normalize();
        let best = null, bd = 2.6;
        for (const d of house.doors) {
          d.center.getWorldPosition(c); c.y = eye.y;
          const v = c.sub(eye), dist = v.length();
          if (dist < bd && v.normalize().dot(f) > Math.cos(45 * DEG)) { best = d; bd = dist; }
        }
        if (best !== s.door) { s.door = best; setDoor(best ? { name: best.name, open: best.target !== 0 } : null); }
        else if (best && (best.target !== 0) !== s.doorOpen) setDoor({ name: best.name, open: best.target !== 0 });
        s.doorOpen = best ? best.target !== 0 : null;
        // where you are
        let pl = "", pd = 5;
        for (const p of PLACES) { const dd = Math.hypot(p.x - s.x, p.z - s.z); if (dd < pd) { pd = dd; pl = p.label.split(" · ")[0]; } }
        if (pl && pl !== s.place) { s.place = pl; setPlace(pl); }
      }
      if (mapDot.current) {
        const mp = PLAN.mapPoint(s.x, s.z);
        mapDot.current.style.left = `${mp.px * 100}%`;
        mapDot.current.style.top = `${mp.py * 100}%`;
        mapDot.current.firstChild.style.transform = `rotate(${-(s.yaw + s.dragYaw) / DEG}deg)`;
      }
      renderer.render(scene, camera);
    });

    if (location.search.includes("debug")) window.__tour = S.current;
    return () => {
      clearTimeout(timer);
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

  // ---------- start: you are at the entrance (or the sticker's room), facing into the house ----------
  async function start() {
    for (const E of [typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent, typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent]) {
      if (E && typeof E.requestPermission === "function") { try { await E.requestPermission(); } catch (e) { /* ignore */ } }
    }
    const s = S.current;
    const sp = startSpot || { x: 13.8, z: 34, heading: 0 };
    s.x = s.tx = sp.x; s.z = s.tz = sp.z;
    s.yaw = s.targetYaw = -sp.heading * DEG;
    s.calibrate = true;

    // turning: compass-based on Android (no drift), motion-sensor heading on iPhone
    const onOrient = (e) => {
      if (e.alpha == null) return;
      const orient = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
      const y = phoneYaw(e.alpha, e.beta, e.gamma, orient);
      if (s.calibrate) { s.offset = wrap(s.targetYaw - y); s.calibrate = false; }
      s.sensorYaw = y;
    };
    if ("ondeviceorientationabsolute" in window) window.addEventListener("deviceorientationabsolute", onOrient);
    else window.addEventListener("deviceorientation", onOrient);
    setTimeout(() => { if (s.sensorYaw == null) setNoSensor(true); }, 1500);

    // steps: a clear bounce in the phone's movement = one step
    let avg = 9.81, lastStep = 0, armed = true;
    window.addEventListener("devicemotion", (e) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      const m = Math.hypot(a.x, a.y, a.z);
      avg = avg * 0.9 + m * 0.1;
      const d = m - avg, t = performance.now();
      if (armed && d > 1.5 && t - lastStep > 320) { lastStep = t; armed = false; step(1); }
      if (d < 0.3) armed = true;
    });
    s.started = true;
    setStarted(true);
  }

  function step(dir) {
    const s = S.current, house = T.current.house;
    if (!s.started || !house) return;
    const yaw = s.yaw + s.dragYaw;
    const dx = -Math.sin(yaw) * STEP_FT * dir, dz = -Math.cos(yaw) * STEP_FT * dir;
    const free = (x, z) => !blocked(house.colliders, x, z);
    if (free(s.tx + dx, s.tz + dz)) { s.tx += dx; s.tz += dz; }
    else if (free(s.tx + dx, s.tz)) s.tx += dx;
    else if (free(s.tx, s.tz + dz)) s.tz += dz;
    else { flash(s.door && s.door.target === 0 ? "Door is closed – tap to open it" : "Wall ahead – turn a little"); if (navigator.vibrate) navigator.vibrate(60); return; }
    setSteps((k) => k + 1);
  }

  function openDoor() {
    const d = S.current.door;
    if (!d) return;
    const opened = toggleDoor(d);
    if (navigator.vibrate) navigator.vibrate(25);
    flash(`${d.name} ${opened ? "opened" : "closed"}`);
    setDoor({ name: d.name, open: opened });
  }
  function restart() {
    const s = S.current, sp = startSpot || { x: 13.8, z: 34, heading: 0 };
    s.x = s.tx = sp.x; s.z = s.tz = sp.z;
    s.targetYaw = s.yaw = -sp.heading * DEG;
    s.calibrate = true; s.dragYaw = 0;
  }

  // tap anywhere = open the door in front of you. Without a motion sensor (laptop), drag to turn.
  const drag = useRef(null);
  function onDown(e) { drag.current = { x: e.clientX, y: e.clientY, moved: 0 }; }
  function onMove(e) {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current.x = e.clientX; drag.current.y = e.clientY;
    drag.current.moved += Math.abs(dx) + Math.abs(dy);
    if (S.current.sensorYaw == null) {
      const k = (70 * DEG) / window.innerHeight;
      S.current.dragYaw += dx * k;
      S.current.lookPitch = Math.max(-0.8, Math.min(0.8, S.current.lookPitch + dy * k));
    }
  }
  function onUp() {
    const tap = drag.current && drag.current.moved < 8;
    drag.current = null;
    if (tap) openDoor();
  }
  // laptop: ↑ step, ↓ back, ← → turn
  useEffect(() => {
    const k = (e) => {
      if (e.key === "ArrowUp") step(1);
      if (e.key === "ArrowDown") step(-1);
      if (e.key === "ArrowLeft") S.current.targetYaw += 30 * DEG;
      if (e.key === "ArrowRight") S.current.targetYaw -= 30 * DEG;
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  return (
    <div className="stage">
      <div ref={mountRef} className="fill" />
      <div className="fill touch" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)} />
      <div className="ui">
        <header className="top">
          <Link href="/" className="chip">←</Link>
          <span className="chip grow">{started ? place || PLAN.name : PLAN.name}</span>
          {started && <button className="chip" onClick={restart}>Restart</button>}
        </header>
        {busy && <div className="toast center"><span className="spinner" />{busy}</div>}
        {msg && <div className="toast">{msg}</div>}

        {!started && !busy && (
          <div className="sheet-wrap">
            <div className="card">
              <p className="eyebrow">Walk-through · {PLAN.name}</p>
              <h2>{startSpot ? `Start in: ${startSpot.room}` : "Start at the entrance"}</h2>
              <p className="muted">Stand where you have open space and face forward, as if you&apos;re at the main door looking into the house. Then just walk: every step moves you forward and turning your body turns the view. Tap a door to open it.</p>
              <button className="btn primary big" onClick={start}>Start</button>
            </div>
          </div>
        )}

        {started && (
          <>
            <div className="map">
              <img src={PLAN.map} alt="" />
              <span className="dot" ref={mapDot}><span>▲</span></span>
            </div>
            {door && !door.open && <button className="door-btn" onClick={openDoor}>🚪 Tap to open the {door.name.toLowerCase()}</button>}
            <p className="walk-hint">{noSensor ? "No motion sensor: drag to turn, ↑ to step" : `Walk to move · turn to look · ${steps} steps`}</p>
          </>
        )}
      </div>
    </div>
  );
}
