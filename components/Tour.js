"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { buildHouse, updateDoors, toggleDoor, ft } from "../lib/house/build";
import { PLAN } from "../lib/plans/revisedGround";

// Guided tour: no gyroscope, no position tracking.
// You start at the entrance and move along a fixed route through the house.
// Each walking step (or holding "Walk") moves you forward; the view turns by itself
// along the route and towards each thing worth seeing. Doors on the way open with a tap.

const DEG = Math.PI / 180;
const EYE = 5;          // feet
const STEP_FT = 2.1;    // one walking step
const WALK_FPS = 3.2;   // feet per second while holding "Walk"

// ---- route maths (feet) ----
const R = PLAN.tour;
const CUM = [0];
for (let i = 1; i < R.length; i++) CUM.push(CUM[i - 1] + Math.hypot(R[i].x - R[i - 1].x, R[i].z - R[i - 1].z));
const TOTAL = CUM[CUM.length - 1];
function pointAt(d) {
  d = Math.max(0, Math.min(TOTAL, d));
  let i = 1;
  while (i < R.length - 1 && CUM[i] < d) i++;
  const a = R[i - 1], b = R[i], seg = CUM[i] - CUM[i - 1] || 1, t = (d - CUM[i - 1]) / seg;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, i };
}
const yawTo = (dx, dz) => Math.atan2(-dx, -dz); // three.js yaw that faces direction (dx, dz)
function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (2 * Math.PI)) - Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}
function stopIndex(id) {
  const i = R.findIndex((r) => r.id === id);
  if (i >= 0) return i;
  const s = PLAN.spots.find((x) => x.id === id);
  if (!s) return 0;
  let best = 0, bd = Infinity;
  R.forEach((r, k) => { const dd = Math.hypot(r.x - s.x, r.z - s.z); if (dd < bd) { bd = dd; best = k; } });
  return best;
}
const STOPS = R.map((r, i) => ({ ...r, i })).filter((r) => r.id);

export default function Tour() {
  const mountRef = useRef(null);
  const mapDot = useRef(null);
  const T = useRef({});
  const S = useRef({ d: 0, target: 0, yaw: 0, pitch: -6 * DEG, lookYaw: 0, lookPitch: 0, hold: 0, started: false });
  const [busy, setBusy] = useState("Building the house…");
  const [started, setStarted] = useState(false);
  const [label, setLabel] = useState("");
  const [gate, setGate] = useState(null);
  const [steps, setSteps] = useState(0);
  const [startAt, setStartAt] = useState(0);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("spot");
    if (id) setStartAt(stopIndex(id));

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

    const euler = new THREE.Euler(0, 0, 0, "YXZ");
    let last = performance.now();
    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const s = S.current;
      if (house) updateDoors(house.doors, dt);

      // hold-to-walk / hold-to-go-back
      if (s.hold) s.target += s.hold * WALK_FPS * dt;
      s.target = Math.max(0, Math.min(TOTAL, s.target));

      // closed doors stop you at the door
      let gateNow = null;
      for (let i = 0; i < R.length; i++) {
        if (!R[i].door) continue;
        const d = house?.doors.find((x) => x.name === R[i].door);
        const open = d && d.target !== 0;
        if (!open && s.target > CUM[i] && s.d <= CUM[i] + 0.01) { s.target = CUM[i]; }
        if (!open && Math.abs(s.d - CUM[i]) < 0.6) gateNow = { i, name: R[i].door };
      }
      if ((gateNow?.name || null) !== (s.gateName || null)) { s.gateName = gateNow?.name || null; setGate(gateNow); }

      // ease along the route
      const diff = s.target - s.d;
      s.d += Math.sign(diff) * Math.min(Math.abs(diff), Math.max(2.5, Math.abs(diff) * 2.5) * dt);
      const p = pointAt(s.d);

      // where to look: along the route, or at the thing this stop is about
      const ahead = pointAt(s.d + 3);
      let yaw = Math.hypot(ahead.x - p.x, ahead.z - p.z) > 0.05 ? yawTo(ahead.x - p.x, ahead.z - p.z) : s.yaw;
      for (let i = 0; i < R.length; i++) {
        if (!R[i].look) continue;
        const k = s.d - CUM[i];
        if (k > -2.2 && k < 1.2) {
          const w = k < 0 ? 1 + k / 2.2 : 1 - k / 1.2;
          yaw = angleLerp(yaw, yawTo(R[i].look[0] - p.x, R[i].look[1] - p.z), Math.max(0, Math.min(1, w)));
        }
      }
      s.yaw = angleLerp(s.yaw, yaw, 1 - Math.exp(-dt * 3));
      // finger look-around eases back while you walk
      if (!s.dragging && Math.abs(diff) > 0.05) { s.lookYaw *= Math.exp(-dt * 1.5); s.lookPitch *= Math.exp(-dt * 1.5); }

      camera.position.set(ft(p.x), ft(EYE), ft(p.z));
      euler.set(s.pitch + s.lookPitch, s.yaw + s.lookYaw, 0);
      camera.quaternion.setFromEuler(euler);

      // label: the closest named point near you
      let lab = "";
      for (let i = 0; i < R.length; i++) if (R[i].label && Math.abs(s.d - CUM[i]) < 2.2) lab = R[i].label;
      if (lab !== s.label) { s.label = lab; setLabel(lab); }

      if (mapDot.current) {
        const mp = PLAN.mapPoint(p.x, p.z);
        mapDot.current.style.left = `${mp.px * 100}%`;
        mapDot.current.style.top = `${mp.py * 100}%`;
        mapDot.current.firstChild.style.transform = `rotate(${-(s.yaw + s.lookYaw) / DEG}deg)`;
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

  // ---------- start, steps ----------
  async function start() {
    if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
      try { await DeviceMotionEvent.requestPermission(); } catch (e) { /* hold-to-walk still works */ }
    }
    let avg = 9.81, lastStep = 0, armed = true;
    window.addEventListener("devicemotion", (e) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      const m = Math.hypot(a.x, a.y, a.z);
      avg = avg * 0.9 + m * 0.1;
      const d = m - avg, now = performance.now();
      if (armed && d > 1.5 && now - lastStep > 320) { lastStep = now; armed = false; step(1); }
      if (d < 0.3) armed = true;
    });
    jumpTo(startAt, true);
    S.current.started = true;
    setStarted(true);
  }
  function step(dir) {
    const s = S.current;
    if (!s.started) return;
    s.target += dir * STEP_FT;
    setSteps((n) => n + 1);
  }
  function jumpTo(i, instant = false) {
    const s = S.current, house = T.current.house;
    // doors before this point are opened for you
    for (let k = 0; k <= i; k++) {
      if (!R[k].door || !house) continue;
      const d = house.doors.find((x) => x.name === R[k].door);
      if (d && d.target === 0 && k < i) toggleDoor(d);
    }
    s.target = CUM[i];
    if (instant) { s.d = CUM[i]; const p = pointAt(s.d), a = pointAt(s.d + 3); s.yaw = yawTo(a.x - p.x, a.z - p.z); }
    s.lookYaw = 0; s.lookPitch = 0;
  }
  function openGate() {
    const house = T.current.house;
    if (!gate || !house) return;
    const d = house.doors.find((x) => x.name === gate.name);
    if (d) { toggleDoor(d); if (navigator.vibrate) navigator.vibrate(25); }
  }

  // ---------- touch: tap opens the door in front; drag looks around ----------
  const drag = useRef(null);
  function onDown(e) { drag.current = { x: e.clientX, y: e.clientY, moved: 0 }; S.current.dragging = true; }
  function onMove(e) {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current.x = e.clientX; drag.current.y = e.clientY;
    drag.current.moved += Math.abs(dx) + Math.abs(dy);
    const k = (70 * DEG) / window.innerHeight, s = S.current;
    s.lookYaw += dx * k;
    s.lookPitch = Math.max(-1.1, Math.min(1.1, s.lookPitch + dy * k));
  }
  function onUp() {
    const tap = drag.current && drag.current.moved < 8;
    drag.current = null;
    S.current.dragging = false;
    if (tap && gate) openGate();
  }

  // keyboard for laptops: ↑ walk, ↓ back, space opens a door
  useEffect(() => {
    const down = (e) => {
      if (e.key === "ArrowUp") S.current.hold = 1;
      if (e.key === "ArrowDown") S.current.hold = -1;
    };
    const up = (e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") S.current.hold = 0; if (e.key === " ") openGate(); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  });

  const hold = (v) => ({
    onPointerDown: (e) => { e.stopPropagation(); S.current.hold = v; },
    onPointerUp: () => { S.current.hold = 0; },
    onPointerLeave: () => { S.current.hold = 0; },
    onPointerCancel: () => { S.current.hold = 0; },
  });

  return (
    <div className="stage">
      <div ref={mountRef} className="fill" />
      <div className="fill touch" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />

      <div className="ui">
        <header className="top">
          <Link href="/" className="chip">←</Link>
          <span className="chip grow">{label || PLAN.name}</span>
        </header>

        {busy && <div className="toast center"><span className="spinner" />{busy}</div>}

        {!started && !busy && (
          <div className="sheet-wrap">
            <div className="card">
              <p className="eyebrow">Walk-through · {PLAN.name}</p>
              <h2>{startAt ? `Start at: ${R[startAt].label || "this spot"}` : "Start at the entrance"}</h2>
              <p className="muted">Stand anywhere with open space and hold the phone in front of you. Each step you take moves you forward through the home; the view turns by itself. Tap a door to open it. Drag to look around.</p>
              <button className="btn primary big" onClick={start}>Start the tour</button>
            </div>
          </div>
        )}

        {started && (
          <>
            <div className="map">
              <img src={PLAN.map} alt="" />
              <span className="dot" ref={mapDot}><span>▲</span></span>
            </div>
            {gate && (
              <button className="door-btn" onClick={openGate}>🚪 Tap to open the {gate.name.toLowerCase()}</button>
            )}
            <div className="bottom dock">
              <div className="stops">
                {STOPS.map((st) => (
                  <button key={st.i} className="stop" onClick={() => jumpTo(st.i)}>{(st.label || st.id).split(" · ")[0]}</button>
                ))}
              </div>
              <div className="row">
                <button className="btn" {...hold(-1)}>◀ Back</button>
                <button className="btn primary grow" {...hold(1)}>Hold to walk ▶</button>
              </div>
              <p className="tip">Or just walk with the phone · {steps} steps</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
