"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

function makeMarkerLabel(number) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  context.fillStyle = "#e0a96d";
  context.beginPath();
  context.arc(64, 64, 58, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#fff";
  context.lineWidth = 8;
  context.stroke();
  context.fillStyle = "#1a1410";
  context.font = "bold 66px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(number), 64, 67);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
}

export default function FullModelViewer({ file, onClose }) {
  const mountRef = useRef(null);
  const [markers, setMarkers] = useState([]);
  const [status, setStatus] = useState("Loading the reconstructed room…");

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !file) return undefined;

    let disposed = false;
    let animationFrame = 0;
    let model = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e9e3d9");
    const camera = new THREE.PerspectiveCamera(48, 1, 0.01, 10000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x766b5d, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 8, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.8);
    fill.position.set(-5, 3, -4);
    scene.add(fill);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const pointerStart = new THREE.Vector2();

    const resize = () => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);
    resize();

    const loader = new GLTFLoader();
    const objectUrl = URL.createObjectURL(file);
    loader.load(objectUrl, (gltf) => {
      if (disposed) return;
      model = gltf.scene;
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      if (bounds.isEmpty()) {
        setStatus("This reconstruction has no visible 3D geometry.");
        return;
      }
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const extent = Math.max(size.x, size.y, size.z, 0.1);
      model.position.sub(center);
      scene.add(model);
      controls.target.set(0, 0, 0);
      camera.position.set(extent * 1.45, extent * 0.9, extent * 1.7);
      camera.near = Math.max(extent / 1000, 0.005);
      camera.far = extent * 100;
      camera.updateProjectionMatrix();
      controls.minDistance = extent * 0.15;
      controls.maxDistance = extent * 12;
      controls.update();
      setStatus("Drag to orbit · scroll to zoom · click the model to mark a viewpoint");
    }, undefined, () => setStatus("Could not load the reconstructed 3D model."));

    const down = (event) => pointerStart.set(event.clientX, event.clientY);
    const up = (event) => {
      if (!model || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObject(model, true)[0];
      if (!hit) return;

      setMarkers((current) => {
        const number = current.length + 1;
        const group = new THREE.Group();
        const radius = Math.max(new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).length() * 0.006, 0.015);
        const pin = new THREE.Mesh(
          new THREE.SphereGeometry(radius, 16, 12),
          new THREE.MeshStandardMaterial({ color: 0xe0a96d, emissive: 0x4a2307, roughness: 0.35 }),
        );
        pin.position.copy(hit.point);
        group.add(pin);
        const label = makeMarkerLabel(number);
        label.position.copy(hit.point).add(new THREE.Vector3(0, radius * 3, 0));
        label.scale.set(radius * 5, radius * 5, 1);
        group.add(label);
        scene.add(group);
        const point = hit.point.clone();
        return [...current, { id: number, point: [point.x, point.y, point.z], group }];
      });
    };

    renderer.domElement.addEventListener("pointerdown", down);
    renderer.domElement.addEventListener("pointerup", up);
    const render = () => {
      if (disposed) return;
      controls.update();
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(render);
    };
    render();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", down);
      renderer.domElement.removeEventListener("pointerup", up);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      URL.revokeObjectURL(objectUrl);
      scene.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!material) continue;
          for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
          material.dispose();
        }
      });
    };
  }, [file]);

  return (
    <div className="overlay full-model-overlay" role="dialog" aria-modal="true" aria-label="Full 3D model viewer">
      <section className="full-model-window">
        <header className="full-model-header">
          <div>
            <p className="eyebrow">Reconstructed room</p>
            <h2>{file.name.replace(/\.mp4$/i, "")}</h2>
          </div>
          <button className="chip" onClick={onClose}>Close</button>
        </header>
        <div className="full-model-content">
          <div ref={mountRef} className="full-model-canvas" />
          <aside className="full-model-sidebar">
            <p className="muted">{status}</p>
            <h3>Viewpoint markers <span>{markers.length}</span></h3>
            {markers.length ? (
              <ol className="model-marker-list">
                {markers.map((marker) => (
                  <li key={marker.id}>
                    <span className="num">{marker.id}</span>
                    <span>Viewpoint {marker.id}<small>{marker.point.map((value) => value.toFixed(2)).join(", ")}</small></span>
                  </li>
                ))}
              </ol>
            ) : <p className="muted">Click a visible surface in the model to place a numbered marker.</p>}
          </aside>
        </div>
      </section>
    </div>
  );
}
