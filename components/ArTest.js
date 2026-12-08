"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";

// Diagnostic: is it the PHONE'S AR TRACKING or OUR HEAVY HOUSE?
// Places one simple 1-metre box on your real floor and shows the frame rate.
//  • box stays glued to the floor while you walk around it  → tracking is fine, the house is too heavy → we lighten it
//  • box slides / floats / jumps                              → the phone's tracking (light, surface, phone model) is the limit

export default function ArTest() {
  const mount = useRef(null), overlay = useRef(null);
  const [ok, setOk] = useState(null);
  const [on, setOn] = useState(false);
  const [fps, setFps] = useState(0);
  const [placed, setPlaced] = useState(false);
  const [info, setInfo] = useState("");
  const R = useRef({});

  useEffect(() => {
    setInfo(navigator.userAgent.replace(/^Mozilla\/5.0 \(|\).*$/g, ""));
    if (navigator.xr) navigator.xr.isSessionSupported("immersive-ar").then(setOk).catch(() => setOk(false)); else setOk(false);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    mount.current.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 50);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2.5));
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85 }));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), new THREE.LineBasicMaterial({ color: 0xffffff }));
    box.add(edges); box.visible = false; scene.add(box);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.17, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    ring.visible = false; scene.add(ring);
    R.current = { renderer, box, ring };
    let frames = 0, t0 = performance.now();
    renderer.setAnimationLoop((t, frame) => {
      if (frame && R.current.hit) {
        const hits = frame.getHitTestResults(R.current.hit);
        if (hits.length) { const p = hits[0].getPose(renderer.xr.getReferenceSpace()).transform.position; ring.position.set(p.x, p.y, p.z); ring.visible = true; }
        else ring.visible = false;
      }
      renderer.render(scene, camera);
      frames++;
      const now = performance.now();
      if (now - t0 > 1000) { setFps(Math.round((frames * 1000) / (now - t0))); frames = 0; t0 = now; }
    });
    return () => { renderer.setAnimationLoop(null); renderer.dispose(); };
  }, []);

  async function start() {
    const { renderer, box, ring } = R.current;
    const session = await navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay"], domOverlay: { root: overlay.current } });
    renderer.xr.setReferenceSpaceType("local");
    await renderer.xr.setSession(session);
    const viewer = await session.requestReferenceSpace("viewer");
    R.current.hit = await session.requestHitTestSource({ space: viewer });
    setOn(true);
    session.addEventListener("select", () => { if (ring.visible) { box.position.copy(ring.position); box.visible = true; setPlaced(true); } });
    session.addEventListener("end", () => { setOn(false); setPlaced(false); box.visible = false; R.current.hit = null; });
  }

  return (
    <div className="stage">
      <div ref={mount} className="fill" />
      <div ref={overlay} className="fill" style={{ pointerEvents: "none" }}>
        <div style={{ position: "absolute", top: 12, left: 12, right: 12, display: "flex", gap: 8, pointerEvents: "auto" }}>
          <Link href="/" className="chip">←</Link>
          <span className="chip grow">AR tracking test · {fps} fps</span>
        </div>
        {!on && (
          <div className="sheet-wrap" style={{ pointerEvents: "auto" }}>
            <div className="card">
              <h2>AR tracking test</h2>
              <p className="muted">Puts one orange 1-metre box on your real floor. Walk around it, go 5 steps away and come back.</p>
              <p className="muted"><b>Box stays glued to the floor</b> → your phone tracks well; the house just needs to be lighter.<br /><b>Box slides, floats or jumps</b> → the phone&apos;s tracking is the limit (light, floor surface or phone model).</p>
              {ok === false && <p style={{ color: "#ff8a80" }}>This browser has no AR. Use Chrome on Android (with &quot;Google Play Services for AR&quot; installed).</p>}
              {ok && <button className="btn primary big" onClick={start}>Start test</button>}
              <p className="muted small">{info}</p>
            </div>
          </div>
        )}
        {on && <div className="place-hint">{placed ? <><b>Now walk around the box</b><span>Does it stay in one place on the floor?</span></> : <><b>Point at the floor, tap when the white ring shows</b><span>Move the phone slowly</span></>}</div>}
      </div>
    </div>
  );
}
