"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { USDZExporter } from "three/examples/jsm/exporters/USDZExporter.js";
import { buildHouse, updateDoors, toggleDoor, ft } from "../lib/house/build";
import { PLAN } from "../lib/plans/revisedGround";

// iPhone / iPad AR: the house is turned into an Apple AR file (USDZ) right here in the browser,
// then opened in Apple's own AR viewer (AR Quick Look, ARKit): rock-steady tracking, real camera,
// the house standing on your real floor. Origin = the main door, so you start at the entrance.

const ENTRANCE = { x: 13.8, z: 31.5 };

export default function QuickLook() {
  const [url, setUrl] = useState(null);
  const [mb, setMb] = useState(0);
  const [err, setErr] = useState("");
  const [isApple, setIsApple] = useState(false);
  const realRef = useRef(null), freeRef = useRef(null);

  useEffect(() => {
    const ua = navigator.userAgent;
    setIsApple(/iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1));
    let gone = false, made = null;
    (async () => {
      try {
        const renderer = new THREE.WebGLRenderer();
        const house = buildHouse(renderer, PLAN);
        for (const d of house.doors) if (d.target === 0) toggleDoor(d);   // all doors open
        for (let i = 0; i < 4; i++) updateDoors(house.doors, 10);
        const wrap = new THREE.Group();
        house.root.position.set(-ft(ENTRANCE.x), 0, -ft(ENTRANCE.z));     // main door at the origin
        wrap.add(house.root);
        wrap.updateMatrixWorld(true);
        const buf = await new USDZExporter().parseAsync(wrap, { quickLookCompatible: true, maxTextureSize: 512 });
        renderer.dispose();
        if (gone) return;
        const blob = new Blob([buf], { type: "model/vnd.usdz+zip" });
        made = URL.createObjectURL(blob);
        setMb(blob.size / 1e6);
        setUrl(made);
        if (location.search.includes("debug")) window.__usdz = blob.size;
      } catch (e) { setErr(String(e && e.message || e)); }
    })();
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, []);

  return (
    <main className="page">
      <Link href="/walk" className="chip">← Back</Link>
      <h1 style={{ marginTop: 16 }}>See the house in AR</h1>
      <p className="muted">Opens in Apple&apos;s own AR viewer on iPhone and iPad. You see your real plot through the camera and the finished house standing on it.</p>
      <ol className="muted" style={{ paddingLeft: 18, lineHeight: 1.6 }}>
        <li>Stand where the main door will be.</li>
        <li>Tap a button below, point at the floor and wait for the house to land.</li>
        <li>Walk in. Pinch to make it small (table size) if you opened the resizable one.</li>
      </ol>
      {!url && !err && <p className="toast" style={{ position: "static", marginTop: 16 }}><span className="spinner" />Preparing the AR model…</p>}
      {err && <p style={{ color: "#ff8a80" }}>Could not prepare the AR model: {err}</p>}
      {url && (
        <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
          {/* Apple requires rel="ar" with an image inside the link */}
          <a ref={realRef} rel="ar" href={`${url}#allowsContentScaling=0`} className="btn primary big"><img src="/plans/revised-ground.jpg" alt="" style={{ display: "none" }} />AR · real size (walk inside)</a>
          <a ref={freeRef} rel="ar" href={url} className="btn big"><img src="/plans/revised-ground.jpg" alt="" style={{ display: "none" }} />AR · resizable (pinch for table size)</a>
          <p className="muted small">Model ready · {mb.toFixed(1)} MB{!isApple && " · This needs an iPhone or iPad. On Android, use the AR buttons on the walk page."}</p>
          {!isApple && <a className="btn" href={url} download="revised-ground-floor.usdz">Download the AR file (.usdz)</a>}
        </div>
      )}
    </main>
  );
}
