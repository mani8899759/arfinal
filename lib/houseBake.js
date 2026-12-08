import * as THREE from "three";
import { buildHouse, ft } from "./house/build";

// Builds the whole floor plan in 3D once, then bakes a sharp 360° view from any
// standing spot. Showing the baked view (not the live 3D model) keeps the lens smooth.

const EYE = 5; // feet above the floor (≈1.5 m, tablet height)
const OUTSIDE_GROUND = -1.2; // outside ground is lower than the house floor (feet)

let cache = null; // { plan, scene }

function isInside(plan, x, z) {
  return (plan.inside || []).some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
}

function getScene(renderer, plan) {
  if (cache && cache.plan === plan) return cache.scene;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcfe3f3); // daylight sky seen through windows and the cut-out
  const { root } = buildHouse(renderer, plan);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const transparent = o.material.transparent || o.material.isMeshBasicMaterial;
    o.castShadow = !transparent;
    o.receiveShadow = !o.material.isMeshBasicMaterial;
  });
  scene.add(root);
  // the builder's base lights are tuned for walking; tone them down for the baked, lit look
  root.traverse((o) => {
    if (o.isHemisphereLight) o.intensity = 0.55;
    else if (o.isDirectionalLight) o.intensity = 0.4;
  });

  // Daylight with soft shadows
  const sun = new THREE.DirectionalLight(0xfff1de, 2.0);
  sun.position.set(ft(-10), ft(40), ft(-6));
  sun.target.position.set(ft(18), 0, ft(20));
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  // Warm ceiling lights in every room
  for (const [x, z] of plan.lights || []) {
    const l = new THREE.PointLight(0xffe2be, 4, 7, 1.7);
    l.position.set(ft(x), ft((plan.height || 10) - 0.8), ft(z));
    l.shadow.mapSize.set(512, 512);
    l.shadow.bias = -0.002;
    l.userData.plan = [x, z];
    scene.add(l);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(ft(0.25), 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1dc).multiplyScalar(4) }));
    disc.rotation.x = Math.PI / 2;
    disc.position.set(ft(x), ft((plan.height || 10) - 0.02), ft(z));
    scene.add(disc);
  }
  cache = { plan, scene };
  return scene;
}

export function bakeSpot(renderer, plan, spot) {
  const scene = getScene(renderer, plan);
  const size = Math.min(2048, renderer.capabilities.maxCubemapSize || 2048);
  const rt = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const prev = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const floorY = isInside(plan, spot.x, spot.z) ? 0 : OUTSIDE_GROUND;
  // soft shadows only from the lights near this spot (keeps the bake fast on phones)
  scene.traverse((o) => {
    if (o.isPointLight && o.userData.plan) {
      const [x, z] = o.userData.plan;
      o.castShadow = Math.hypot(x - spot.x, z - spot.z) < 9;
    }
  });
  const cam = new THREE.CubeCamera(0.05, 200, rt);
  cam.position.set(ft(spot.x), ft(floorY + EYE), ft(spot.z));
  scene.add(cam);
  cam.update(renderer, scene);
  scene.remove(cam);
  renderer.shadowMap.enabled = prev;
  rt.texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return rt.texture;
}
