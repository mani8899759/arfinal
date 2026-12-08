import * as THREE from "three";
import { ft } from "./build";

// SITE GUIDE: on the real (empty / under-construction) site you see the camera picture, plus
//  • where every wall goes, as a line on the ground (gaps where the doors are)
//  • the things each spot will have (furniture, fittings, plants) fading in as you walk up to them
//  • a label over each spot: "TV unit", "Open-to-sky cut-out", "King bed" …
// Walls, floors, ceilings, glass and doors are hidden so the real site stays visible.

const HIDE = new Set(["wall", "accent", "ceiling", "marble", "tile", "paver", "granite", "soil", "lawn", "glass", "glow", "frame", "wframe", "wsill"]);
const REVEAL_M = 5.0;   // things appear when you are this close (metres)
const LABEL_M = 5.5;    // labels appear when you are this close

function labelTexture(title, sub) {
  const c = document.createElement("canvas");
  const W = 512, H = sub ? 150 : 96;
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "rgba(18,20,24,0.86)";
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 26); g.fill();
  g.fillStyle = "#ff7a1a"; g.fillRect(4, 26, 10, H - 52);
  g.fillStyle = "#fff"; g.font = "600 44px system-ui, sans-serif"; g.textBaseline = "middle";
  g.fillText(title, 34, sub ? 52 : H / 2, W - 50);
  if (sub) { g.fillStyle = "#cfd3da"; g.font = "32px system-ui, sans-serif"; g.fillText(sub, 34, 106, W - 50); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: W / H };
}

export function makeGuide(house, plan) {
  const group = new THREE.Group();
  group.visible = false;
  house.root.add(group);
  const U = { uGuideCam: { value: new THREE.Vector3() }, uGuideR: { value: 0 } };

  // things fade in near you (dithered, so no sorting problems)
  const patched = new Set();
  house.root.traverse((o) => {
    if (!o.isMesh || !o.material || patched.has(o.material) || o.material.isMeshBasicMaterial) return;
    const m = o.material;
    patched.add(m);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uGuideCam = U.uGuideCam; sh.uniforms.uGuideR = U.uGuideR;
      sh.vertexShader = "varying vec3 vGuideW;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  vGuideW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = "uniform vec3 uGuideCam;\nuniform float uGuideR;\nvarying vec3 vGuideW;\n" + sh.fragmentShader.replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
  if (uGuideR > 0.0) {
    float gd = length(vGuideW.xz - uGuideCam.xz);
    float gt = clamp((gd - (uGuideR - 1.5)) / 1.5, 0.0, 1.0);
    float gn = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    if (gn < gt) discard;
  }`);
    };
    m.customProgramCacheKey = () => "guide";
    m.needsUpdate = true;
  });

  // where the walls go: a strip on the ground, gaps at doors, blue at windows
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  const winMat = new THREE.MeshBasicMaterial({ color: 0x5ab4ff, transparent: true, opacity: 0.9, depthWrite: false });
  const doorMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.9, depthWrite: false });
  const strip = (x1, z1, x2, z2, w, mat) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.05) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ft(len), ft(Math.max(0.25, w))).rotateX(-Math.PI / 2), mat);
    m.position.set(ft((x1 + x2) / 2), 0.02, ft((z1 + z2) / 2));
    m.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    m.renderOrder = 3;
    group.add(m);
  };
  for (const [x1, z1, x2, z2, th, ops = []] of plan.walls) {
    const L = Math.hypot(x2 - x1, z2 - z1), ux = (x2 - x1) / L, uz = (z2 - z1) / L;
    const cuts = ops.map((o) => ({ a: o.at - o.w / 2, b: o.at + o.w / 2, o })).sort((p, q) => p.a - q.a);
    let s = 0;
    for (const c of cuts) {
      strip(x1 + ux * s, z1 + uz * s, x1 + ux * c.a, z1 + uz * c.a, th, lineMat);
      const isDoor = ["door", "fold", "open"].includes(c.o.type);
      const mat = isDoor ? doorMat : winMat;
      if (isDoor) { // door: two short ticks at the jambs
        for (const d of [c.a, c.b]) strip(x1 + ux * (d - 0.08), z1 + uz * (d - 0.08), x1 + ux * (d + 0.08), z1 + uz * (d + 0.08), th + 0.8, mat);
      } else strip(x1 + ux * c.a, z1 + uz * c.a, x1 + ux * c.b, z1 + uz * c.b, th, mat);
      s = c.b;
    }
    strip(x1 + ux * s, z1 + uz * s, x2, z2, th, lineMat);
  }

  // labels
  const labels = (plan.items || []).map((it) => {
    const { tex, aspect } = labelTexture(it.t, it.d);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
    const h = it.d ? 0.085 : 0.055;
    sp.scale.set(h * aspect, h, 1);
    sp.center.set(0.5, 0);
    sp.position.set(ft(it.x), ft(4.6), ft(it.z));
    sp.renderOrder = 10;
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, ft(4.6)).translate(0, ft(2.3), 0), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, depthWrite: false }));
    pin.position.set(ft(it.x), 0, ft(it.z));
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, depthWrite: false }));
    dot.position.set(ft(it.x), 0.025, ft(it.z));
    group.add(sp, pin, dot);
    return { sp, pin, dot, it };
  });

  const hidden = [];
  const w = new THREE.Vector3(), cam = new THREE.Vector3(), dir = new THREE.Vector3();
  return {
    labels,
    setOn(on) {
      group.visible = on;
      U.uGuideR.value = on ? REVEAL_M : 0;
      for (const d of house.doors) d.collider.disabled = on || (d.type === "fold" ? d.t > 0.5 : Math.abs(d.angle) > 0.6);
      if (on) {
        house.root.traverse((o) => { if (o.isMesh && HIDE.has(o.userData.key) && o.visible) { o.visible = false; hidden.push(o); } });
        for (const d of house.doors) for (const lf of d.leaves) if (lf.parent && lf.parent.visible) { lf.parent.visible = false; hidden.push(lf.parent); }
        if (house.earth) { house.earth.visible = false; hidden.push(house.earth); }
      } else {
        while (hidden.length) hidden.pop().visible = true;
      }
    },
    // call every frame with the camera
    update(camera) {
      if (!group.visible) return;
      camera.getWorldPosition(cam);
      camera.getWorldDirection(dir);
      U.uGuideCam.value.copy(cam);
      const s = house.root.scale.x;
      for (const L of labels) {
        L.dot.getWorldPosition(w);
        const dx = w.x - cam.x, dz = w.z - cam.z, d = Math.hypot(dx, dz) / s;   // in house metres
        const front = (dx * dir.x + dz * dir.z) / (Math.hypot(dx, dz) || 1);
        let a = Math.max(0, Math.min(1, (LABEL_M - d) / 1.2));
        if (front < -0.2 && d > 1.2) a = 0;
        L.sp.material.opacity = a; L.pin.material.opacity = a * 0.9; L.dot.material.opacity = 0.35 + a * 0.6;
        L.sp.visible = L.pin.visible = a > 0.01;
      }
    },
  };
}
