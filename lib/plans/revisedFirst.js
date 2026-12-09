// REVISED FIRST FLOOR (architect's PDF). Coordinates follow the drawing:
// X runs left-to-right, Z runs top-to-bottom, dimensions are feet.
// The open-to-below court and stair well align over the ground floor.
import * as THREE from "three";
import { ft } from "../house/build";

const OUT = 0.6, IN = 0.4;
let poojaArtwork = null;
let poojaArtworkPromise = null;

export function preloadFirstFloorAssets() {
  if (poojaArtwork) return Promise.resolve(poojaArtwork);
  if (!poojaArtworkPromise) {
    poojaArtworkPromise = new THREE.TextureLoader().loadAsync("/plans/ganesha-pooja.webp").then((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      poojaArtwork = texture;
      return texture;
    }).catch((error) => {
      poojaArtworkPromise = null;
      throw error;
    });
  }
  return poojaArtworkPromise;
}

export const FIRST_FLOOR = {
  id: "rf1",
  name: "Revised first floor",
  elevation: 10,
  originX: 4.4,
  originZ: 5,
  height: 10,
  map: "/plans/revised-first.png",
  mapPoint: (x, z) => ({ px: (x + 3.95) / 30.1, py: z / 36.82 }),
  inside: [
    [0.75, 0.75, 26.1, 10.5], // pooja, dining and kitchen
    [0.75, 10.5, 12.9, 23.9], // dining hall and courtyard gallery
    [-3.5, 10.4, 0.75, 14.7], // lift landing
    [12.9, 10.5, 26.1, 18.05], // upper landing and utility access
    [12.9, 18.05, 25.4, 32.85], // dressing, bath and bedroom
    [0.75, 23.9, 12.9, 32.85], // bedroom lounge
    [-3.95, 32.85, 12.95, 36.82], // veranda
  ],
  lights: [[2.8, 2.7], [8, 7], [17.5, 5], [23.6, 6], [8.2, 10], [18, 16], [18, 21], [20, 29], [7, 28]],
  walls: [
    // North/east-facing sunrise wall, bay window above the breakfast counter, and kitchen window.
    [0.75, 0.75, 26.1, 0.75, OUT, [
      { at: 7.8, w: 5.4, type: "window", sill: 3, name: "Sunrise bay window" },
      { at: 17.5, w: 5.7, type: "window", sill: 3, name: "Linear kitchen window" },
    ]],
    // West wall with the slim windows beside the dining/courtyard and lounge.
    [0.75, 0.75, 0.75, 32.85, OUT, [
      { at: 8.5, w: 1.5, type: "window", sill: 3, name: "Dining window" },
      { at: 12.5, w: 2.8, type: "door", swing: 1, name: "Lift landing door" },
      { at: 18.3, w: 5.2, type: "window", sill: 3, name: "Courtyard glazing" },
      { at: 28.6, w: 3.8, type: "window", sill: 3, name: "Lounge window" },
    ]],
    // East wall, including the bathroom window.
    [26.1, 0.75, 26.1, 32.85, OUT, [
      { at: 6.5, w: 3.5, type: "window", sill: 3, name: "Utility window" },
      { at: 24.7, w: 2.3, type: "window", sill: 4, name: "Bathroom window" },
    ]],
    // Bedroom's south wall opens to the veranda; lounge has a wide sliding opening.
    [0.75, 32.85, 26.1, 32.85, OUT, [
      { at: 8.5, w: 5.8, type: "door", leaves: 2, swing: -1, name: "Veranda doors" },
      { at: 20.2, w: 4.4, type: "window", sill: 2.5, name: "Bedroom window" },
    ]],
    // Lounge entrance is at the end of the courtyard edge, beside its glass guard.
    [9.3, 23.9, 12.95, 23.9, IN, [{ at: 2.0, w: 3.0, type: "door", swing: -1, name: "Bedroom lounge entrance" }]],

    // Pooja room and its paired inward doors.
    [5.1, 0.75, 5.1, 4.6, IN],
    [0.75, 4.6, 5.1, 4.6, IN, [{ at: 2.45, w: 3.1, type: "door", leaves: 2, swing: -1, name: "Pooja room double doors" }]],
    // Short wall separates kitchen and utility while keeping their doorway open.
    [22.2, 0.75, 22.2, 10.5, IN, [{ at: 7.6, w: 2.7, type: "door", swing: 1, name: "Utility door" }]],
    [22.2, 10.5, 26.1, 10.5, IN],
    // Stairwell perimeter and open gallery; rails are built as glass below.
    [12.9, 10.5, 12.9, 18.05, IN],
    [25.4, 10.5, 25.4, 18.05, IN],
    // Dressing and bathroom. The 8 ft by 4 ft 6 in bath sits above the bedroom.
    [12.95, 18.05, 25.4, 18.05, IN],
    [25.4, 18.05, 25.4, 23.15, IN],
    [16.7, 18.05, 16.7, 22.8, IN, [{ at: 3.2, w: 2.5, type: "door", hinge: "end", swing: -1, name: "Bathroom door" }]],
    [16.7, 22.8, 25.4, 22.8, IN],
    [20.7, 18.05, 20.7, 22.8, 0.15, [{ at: 2.3, w: 3.5, type: "glass" }], { height: 7 }],
    // The lounge remains separate from the bedroom by the plan's full-height partition.
    [12.95, 23.9, 12.95, 32.85, IN],
    // Lift duct immediately outside the west wall, aligned with the ground-floor lift.
    [-3.5, 10.4, -3.5, 14.7, OUT],
    [-3.5, 10.4, 0.75, 10.4, OUT],
    [-3.5, 14.7, 0.75, 14.7, OUT],
  ],
  items: [
    { x: 2.8, z: 2.7, t: "Pooja room", d: "Paired doors and timber prayer shrine" },
    { x: 8.0, z: 2.5, t: "Sunrise bay window", d: "Breakfast counter beneath the bay window" },
    { x: 2.8, z: 11.8, t: "CROK", d: "Built-in storage, label transcribed as printed" },
    { x: 1.8, z: 12.5, t: "Lift", d: "Lift duct and first-floor landing" },
    { x: 8.0, z: 8.4, t: "Dining hall", d: "Six-seat dining table" },
    { x: 16.0, z: 6.8, t: "Kitchen", d: "Sink, four-burner stove, refrigerator and linear sunrise window" },
    { x: 16.0, z: 9.2, t: "Refrigerator", d: "Full-height double-door refrigerator beside the kitchen" },
    { x: 23.7, z: 12.4, t: "Utility", d: "Laundry pulley and washing area" },
    { x: 18.9, z: 14.3, t: "Staircase", d: "Continuation of the ground-floor stair" },
    { x: 5.8, z: 18.2, t: "Cut out below", d: "Open-to-below courtyard with planter and palm" },
    { x: 6.8, z: 28.1, t: "Bedroom lounge", d: "Entry-side study table, sofa and side table" },
    { x: 14.0, z: 20.4, t: "Dressing", d: "Full-height clothes wardrobe and mirror" },
    { x: 18.7, z: 20.2, t: "Bathroom", d: "Shower, vanity basin, WC and east window" },
    { x: 20.0, z: 28.2, t: "Bedroom", d: "King bed, bedside tables and south-facing window" },
    { x: 5.8, z: 34.5, t: "Veranda", d: "Balcony / varanda shown on the plan" },
  ],
  spots: [
    { id: "stair-landing", face: "the dining hall and kitchen", room: "Stair landing", x: 13.3, z: 14.3, heading: 0 },
    { id: "pooja", face: "the prayer shrine", room: "Pooja room", x: 2.9, z: 3.2, heading: 180 },
    { id: "dining", face: "the dining table", room: "Dining hall", x: 8.2, z: 10.4, heading: 0 },
    { id: "lift", face: "the lift landing", room: "Lift landing", x: 1.8, z: 12.5, heading: 270 },
    { id: "kitchen", face: "the sink and stove counter", room: "Kitchen", x: 17.1, z: 7.4, heading: 180 },
    { id: "refrigerator", face: "the refrigerator", room: "Kitchen · refrigerator", x: 17.0, z: 9.6, heading: 270 },
    { id: "utility", face: "the laundry pulley", room: "Utility", x: 23.5, z: 12.5, heading: 0 },
    { id: "cutout", face: "the open-to-below courtyard", room: "Courtyard gallery", x: 9.7, z: 19.2, heading: 180 },
    { id: "lounge", face: "the sofa and study table", room: "Bedroom lounge", x: 8.8, z: 28.2, heading: 90 },
    { id: "dressing", face: "the dressing wardrobe and bedroom", room: "Dressing", x: 15.15, z: 20.4, heading: 270 },
    { id: "bathroom", face: "the shower, vanity and WC", room: "Bathroom", x: 20.4, z: 20.5, heading: 270 },
    { id: "bedroom", face: "the king bed", room: "Bedroom", x: 19.8, z: 28.8, heading: 180 },
    { id: "veranda", face: "the veranda", room: "Veranda", x: 5.8, z: 34.5, heading: 180 },
  ],
  build(k) {
    const { M, B, C, S, floor, ceiling, plant, root } = k;
    const H = 10;

    // Finished floor, keeping the court and the U-shaped stairwell open.
    floor(M.marble, 0.75, 0.75, 12.9, 13.0, 0.02, 4);
    floor(M.marble, 7.6, 13.0, 12.9, 23.9, 0.02, 4);
    floor(M.granite, -3.5, 10.4, 0.75, 14.7, 0.02, 2);
    floor(M.tile, 12.9, 10.5, 13.7, 18.05, 0.02, 3); // stair-side landing strip
    floor(M.tile, 12.9, 0.75, 22.2, 10.5, 0.02, 3);
    floor(M.tile, 22.2, 0.75, 26.1, 17.7, 0.02, 3);
    floor(M.marble, 12.9, 17.7, 25.4, 32.85, 0.02, 4);
    floor(M.marble, 0.75, 23.9, 12.95, 32.85, 0.02, 4);
    floor(M.oak, -3.95, 32.85, 12.95, 36.82, 0.02, 3);

    // Ceilings above enclosed rooms. The courtyard and stair opening stay open.
    ceiling(0.75, 0.75, 5.1, 4.6, H);
    ceiling(0.75, 4.6, 12.9, 13.0, H);
    ceiling(7.6, 13.0, 12.9, 23.9, H);
    ceiling(12.9, 0.75, 22.2, 10.5, H);
    ceiling(22.2, 0.75, 26.1, 17.7, H);
    ceiling(12.9, 17.7, 25.4, 32.85, H);
    ceiling(0.75, 23.9, 12.95, 32.85, H);

    // Pooja shrine: tiered warm walnut cabinet, back panel and small lamps.
    B(M.walnut, 2.9, 1.5, 2.6, 0.65, 0.05, 2.5);
    B(M.teak, 2.9, 1.85, 2.1, 0.16, 2.5, 5.2);
    B(M.brass, 2.9, 1.73, 2.2, 0.1, 2.55, 2.7);
    B(M.lacquer, 2.9, 1.7, 1.2, 0.08, 2.75, 3.9);
    // Lord Ganesha portrait in a raised teak and brass frame above the altar.
    B(M.teak, 2.15, 1.66, 0.12, 0.1, 2.92, 4.82); B(M.teak, 3.65, 1.66, 0.12, 0.1, 2.92, 4.82);
    B(M.teak, 2.9, 1.66, 1.62, 0.1, 2.92, 3.06); B(M.teak, 2.9, 1.66, 1.62, 0.1, 4.68, 4.82);
    B(M.brass, 2.15, 1.60, 0.04, 0.04, 2.92, 4.82); B(M.brass, 3.65, 1.60, 0.04, 0.04, 2.92, 4.82);
    if (poojaArtwork) {
      const image = new THREE.Mesh(
        new THREE.PlaneGeometry(ft(1.38), ft(1.58)),
        new THREE.MeshBasicMaterial({ map: poojaArtwork, side: THREE.DoubleSide, toneMapped: false }),
      );
      image.position.set(ft(2.9), ft(3.87), ft(1.585));
      root.add(image);
    }
    C(M.brass, 2.25, 1.9, 0.1, 0.3, 0.9); C(M.brass, 3.55, 1.9, 0.1, 0.3, 0.9);
    C(M.brass, 2.45, 1.45, 0.18, 0.15, 0.3); C(M.brass, 3.35, 1.45, 0.18, 0.15, 0.3);
    S(M.glow, 2.45, 0.42, 1.45, 0.11); S(M.glow, 3.35, 0.42, 1.45, 0.11);
    const shrineLight = new THREE.PointLight(0xffbe63, 0.7, ft(7));
    shrineLight.position.set(ft(2.9), ft(3.25), ft(2.45)); root.add(shrineLight);

    // Breakfast counter under the sunrise bay window with stools.
    B(M.oak, 8.0, 1.55, 5.0, 1.3, 2.8, 3.0);
    B(M.walnut, 8.0, 1.55, 5.15, 1.45, 2.55, 2.8);
    [6.4, 8.0, 9.6].forEach((x) => { C(M.black, x, 2.65, 0.34, 0, 1.8); B(M.black, x, 2.65, 0.72, 0.72, 1.7, 1.85); });

    // Dining table with six upholstered chairs, matching the plan's seating layout.
    B(M.walnut, 7.8, 8.5, 6.6, 3.5, 1.55, 1.7);
    B(M.oak, 7.8, 8.5, 6.45, 3.35, 1.7, 1.82);
    [5.4, 10.2].forEach((x) => {
      B(M.linen, x, 6.25, 1.25, 1.15, 0, 1.55); B(M.sofa, x, 5.9, 1.25, 0.22, 1.55, 2.25);
      B(M.linen, x, 10.75, 1.25, 1.15, 0, 1.55); B(M.sofa, x, 11.1, 1.25, 0.22, 1.55, 2.25);
    });
    [7.0, 8.6].forEach((z) => {
      B(M.linen, 3.8, z, 1.15, 1.25, 0, 1.55); B(M.sofa, 3.45, z, 0.22, 1.25, 1.55, 2.25);
      B(M.linen, 11.8, z, 1.15, 1.25, 0, 1.55); B(M.sofa, 12.15, z, 0.22, 1.25, 1.55, 2.25);
    });
    B(M.brass, 6.7, 8.5, 0.55, 0.55, 1.82, 1.9, Math.PI / 4);
    B(M.brass, 8.9, 8.5, 0.55, 0.55, 1.82, 1.9, Math.PI / 4);

    // Kitchen counters form an L; the plan shows sink, four burner stove and refrigerator.
    B(M.walnut, 17.2, 2.45, 9.0, 1.9, 0, 2.7); B(M.white, 17.2, 2.45, 9.15, 2.0, 2.7, 2.9);
    B(M.walnut, 21.0, 5.5, 1.8, 4.5, 0, 2.7); B(M.white, 21.0, 5.5, 1.9, 4.55, 2.7, 2.9);
    // Sink and steel faucet.
    B(M.steel, 15.1, 2.45, 2.1, 1.25, 2.91, 2.98); B(M.white, 15.1, 2.45, 1.7, 0.92, 2.97, 3.03);
    C(M.steel, 15.1, 1.95, 0.055, 3.0, 3.9); B(M.steel, 15.35, 2.1, 0.55, 0.08, 3.8, 3.88);
    // Four-burner hob and oven.
    B(M.black, 19.3, 2.45, 2.5, 1.75, 2.94, 3.05); B(M.black, 19.3, 3.15, 2.0, 0.12, 0.3, 2.0);
    [[18.55, 1.95], [20.05, 1.95], [18.55, 2.95], [20.05, 2.95]].forEach(([x, z]) => { C(M.black, x, z, 0.28, 3.05, 3.12); C(M.steel, x, z, 0.12, 3.12, 3.15); });
    // Full-height refrigerator with two clear front doors, freezer seam, handles and lower vent.
    B(M.steel, 14.3, 9.45, 3.35, 1.75, 0, 6.5);
    B(M.white, 14.3, 8.55, 3.15, 0.12, 0.25, 6.32);
    B(M.white, 14.3, 8.47, 3.0, 0.05, 4.65, 6.18); // freezer front
    B(M.white, 14.3, 8.47, 3.0, 0.05, 0.72, 4.55); // refrigerator front
    B(M.steel, 14.3, 8.43, 0.04, 0.05, 0.75, 6.12); // door split
    B(M.black, 13.95, 8.40, 0.08, 0.08, 4.9, 5.8); B(M.black, 14.64, 8.40, 0.08, 0.08, 1.25, 4.2);
    B(M.black, 14.3, 8.39, 1.2, 0.04, 0.35, 0.55); // kick grille
    B(M.steel, 14.3, 8.38, 0.54, 0.04, 5.78, 5.9); // display panel
    B(M.black, 14.3, 8.35, 0.25, 0.04, 5.8, 5.85);

    // Utility laundry: washer, deep sink/counter, and the overhead pulley line.
    B(M.white, 23.9, 3.1, 1.8, 1.9, 0, 2.9); B(M.steel, 23.9, 3.1, 1.2, 1.28, 2.9, 3.0);
    C(M.steel, 23.9, 3.1, 0.43, 3.0, 3.08);
    B(M.sage, 24.2, 8.6, 1.2, 5.0, 0, 2.8); B(M.granite, 24.2, 8.6, 1.35, 5.15, 2.8, 2.95);
    B(M.steel, 24.2, 8.6, 1.0, 0.6, 2.96, 3.05);
    B(M.steel, 24.1, 2.7, 2.2, 0.08, 8.2, 8.3); B(M.steel, 24.1, 5.2, 2.2, 0.08, 8.2, 8.3);
    [0, 1, 2, 3, 4].forEach((i) => B(M.white, 23.25 + i * 0.42, 3.95, 0.035, 1.25, 8.25, 8.3));

    // Crockery/storage cupboard marked "CROK" beside dining.
    B(M.walnut, 1.55, 12.2, 1.1, 4.1, 0, 7.3);
    [1.5, 3, 4.5, 6].forEach((y) => B(M.oak, 1.55, 12.2, 1.0, 3.95, y, y + 0.12));

    // Lift cabin and brushed-steel doors beside the first-floor landing.
    B(M.steel, -3.25, 12.55, 0.12, 4.0, 0, H); B(M.steel, -1.45, 10.55, 3.6, 0.12, 0, H);
    B(M.steel, -1.45, 14.55, 3.6, 0.12, 0, H); B(M.black, -0.08, 12.55, 0.08, 2.6, 0, 7.8);
    B(M.steel, 0.04, 12.55, 0.12, 1.25, 0, 7.5); B(M.steel, 0.04, 13.8, 0.12, 1.25, 0, 7.5);

    // Staircase continues the ground-floor flight. Treads rise from ground level to this landing.
    for (let i = 0; i < 8; i++) {
      const rise = i * 0.625;
      const x = 24.7 - i * 0.78;
      B(M.oak, x, 12.75, 0.82, 2.9, -10 + rise, -10 + rise + 0.625);
      B(M.oak, x, 16.05, 0.82, 2.9, -5 + rise, -5 + rise + 0.625);
    }
    // Half-landing and clean glass guards on the open sides.
    B(M.oak, 18.9, 14.4, 1.1, 6.0, -5.05, -4.9);
    B(M.glass, 21.7, 11.05, 5.8, 0.06, -4.6, 3.8); B(M.oak, 21.7, 11.05, 5.9, 0.12, 3.8, 4.0);
    B(M.glass, 21.7, 17.55, 5.8, 0.06, -0.2, 9.6); B(M.oak, 21.7, 17.55, 5.9, 0.12, 9.6, 9.8);

    // Open-to-below courtyard: no floor or ceiling in the void; stone planter and palm at the west edge.
    B(M.stone, 1.25, 18.15, 0.9, 8.7, 0, 1.0); B(M.soil, 1.25, 18.15, 0.72, 8.4, 1.0, 1.12);
    plant(1.25, 18.3, 1.1, 1.1); plant(1.2, 21.2, 0.8, 1.1);
    B(M.glass, 9.3, 18.4, 0.08, 8.8, 0, 3.4); B(M.oak, 9.3, 18.4, 0.14, 8.8, 3.4, 3.55);
    B(M.glass, 5.7, 23.8, 7.2, 0.08, 0, 3.4); B(M.oak, 5.7, 23.8, 7.3, 0.14, 3.4, 3.55);

    // Bedroom lounge: the study table is first in view from the open north entry.
    floor(M.rug, 4.5, 26.0, 9.2, 30.0, 0.04, 3);
    // Study table with chair, monitor, keyboard, drawers, books and a task light.
    B(M.walnut, 3.8, 25.1, 2.35, 1.15, 0, 2.25);
    B(M.oak, 3.8, 25.1, 2.42, 1.22, 2.25, 2.38);
    B(M.walnut, 3.05, 25.1, 0.82, 1.05, 0.35, 2.22); B(M.walnut, 4.52, 25.1, 0.82, 1.05, 0.35, 2.22);
    B(M.black, 3.8, 24.69, 0.76, 0.09, 2.42, 3.3); B(M.black, 3.8, 24.65, 0.1, 0.11, 2.27, 2.43);
    B(M.black, 3.8, 25.48, 0.76, 0.34, 2.4, 2.45);
    [3.15, 3.35, 3.55].forEach((z, i) => B(i === 1 ? M.accent : M.linen, 4.55, z, 0.2, 0.48, 2.4, 2.46));
    B(M.brass, 4.55, 24.88, 0.08, 0.08, 2.42, 3.15); C(M.brass, 4.55, 24.88, 0.035, 3.15, 3.6);
    B(M.black, 3.8, 26.08, 0.78, 0.82, 0, 1.3); B(M.sofa, 3.8, 25.69, 0.78, 0.4, 1.3, 1.65);
    // Compact conversation group beyond the study area, with a clear entry route.
    B(M.sofa, 7.75, 27.55, 4.35, 1.05, 0, 1.25); B(M.sofa, 7.75, 27.05, 4.0, 0.25, 1.25, 2.08);
    [6.55, 7.75, 8.95].forEach((x) => B(M.linen, x, 27.5, 1.02, 0.82, 1.25, 1.38));
    B(M.sofa, 10.45, 28.35, 1.0, 2.15, 0, 1.15); B(M.sofa, 10.98, 28.35, 0.25, 1.9, 1.15, 1.85);
    B(M.walnut, 5.2, 28.35, 0.9, 0.9, 0, 1.35); C(M.brass, 5.2, 28.35, 0.13, 1.35, 1.46);
    // Open clothes storage in the dressing zone: a hanging rail, visible clothes and shelves.
    B(M.walnut, 13.12, 19.9, 0.12, 2.7, 0, 7.8); B(M.walnut, 14.05, 19.9, 0.12, 2.7, 0, 7.8);
    B(M.walnut, 13.6, 18.58, 1.0, 0.12, 0, 7.8); B(M.walnut, 13.6, 21.22, 1.0, 0.12, 0, 7.8);
    [3.1, 6.4, 7.45].forEach((y) => B(M.oak, 13.6, 19.9, 0.9, 2.45, y, y + 0.14));
    B(M.brass, 13.6, 19.9, 0.04, 2.35, 6.5, 6.58);
    [13.25, 13.5, 13.75, 14.0].forEach((x, i) => {
      C(M.steel, x, 19.25, 0.025, 3.35, 6.25);
      B([M.accent, M.blue, M.linen, M.sage][i], x, 19.25, 0.3, 0.045, 3.6, 5.8);
      B(M.linen, x, 19.25, 0.12, 0.05, 3.3, 3.45);
    });
    B(M.steel, 14.32, 21.55, 0.035, 0.55, 1.1, 6.5); B(M.teak, 14.35, 21.55, 0.06, 0.64, 0.95, 6.65);
    B(M.oak, 13.58, 18.9, 0.9, 0.52, 0.15, 0.28); // dressing bench
    // Two built-in open clothing units on the lounge's west wall, matching the plan.
    [26.0, 30.1].forEach((z) => {
      B(M.walnut, 1.35, z, 0.14, 3.65, 0, 7.65); // back
      B(M.walnut, 1.75, z - 1.78, 0.9, 0.12, 0, 7.65); B(M.walnut, 1.75, z + 1.78, 0.9, 0.12, 0, 7.65);
      B(M.walnut, 1.75, z, 0.9, 3.6, 0.25, 0.38); B(M.walnut, 1.75, z, 0.9, 3.6, 7.45, 7.58);
      B(M.oak, 1.75, z, 0.82, 0.08, 3.1, 3.2); B(M.oak, 1.75, z, 0.82, 0.08, 6.35, 6.45);
      B(M.brass, 1.75, z, 0.04, 3.25, 6.5, 6.58);
      [-0.9, -0.35, 0.25, 0.82].forEach((offset, i) => {
        C(M.steel, 1.75, z + offset, 0.02, 3.25, 3.55);
        B([M.blue, M.linen, M.sage, M.accent][i], 1.77, z + offset, 0.62, 0.28, 3.55, 5.7);
      });
    });
    // Bathroom vanity, shower screen and WC with simple, readable fixture spacing.
    B(M.tile, 21.05, 20.45, 8.5, 0.06, 0, 7.4); B(M.tile, 25.25, 20.4, 0.06, 4.6, 0, 7.4);
    B(M.tile, 21.1, 22.75, 8.4, 0.06, 0, 7.4); B(M.tile, 21.1, 22.75, 0.06, 4.6, 0, 7.4);
    B(M.white, 18.5, 18.65, 2.3, 1.15, 2.5, 2.95); B(M.white, 18.5, 18.65, 1.8, 0.78, 2.95, 3.02);
    C(M.steel, 18.5, 18.3, 0.05, 3.0, 3.8); B(M.steel, 18.7, 18.45, 0.45, 0.08, 3.7, 3.78);
    B(M.steel, 18.5, 18.13, 1.55, 0.05, 3.25, 5.9); B(M.teak, 18.5, 18.1, 1.7, 0.08, 3.15, 6.0);
    B(M.brass, 19.95, 18.35, 0.18, 0.06, 3.25, 3.35); // vanity soap tray
    B(M.glass, 17.1, 20.8, 0.06, 3.2, 0, 6.5); B(M.steel, 17.15, 20.8, 0.08, 3.25, 6.5, 6.62);
    C(M.steel, 17.8, 21.2, 0.18, 5.8, 6.9); C(M.steel, 18.45, 21.2, 0.18, 5.8, 6.9);
    B(M.white, 23.3, 21.3, 1.7, 1.45, 0, 1.5); B(M.white, 23.45, 21.3, 1.1, 1.2, 1.5, 2.7);
    C(M.white, 23.25, 20.6, 0.52, 2.6, 2.75);
    B(M.steel, 25.05, 20.6, 0.06, 1.2, 4.2, 4.28); // towel rail
    [20.25, 20.55, 20.85].forEach((z) => B(M.linen, 25.0, z, 0.045, 0.22, 4.25, 5.15));
    B(M.steel, 23.2, 19.15, 0.06, 0.72, 2.8, 3.55); // toilet paper holder

    // Main bedroom: king bed, layered duvet, pillows and two bedside tables.
    B(M.walnut, 20.0, 28.3, 6.7, 5.6, 0, 1.1); B(M.linen, 20.0, 28.3, 6.4, 5.3, 1.1, 1.9);
    B(M.blue, 20.0, 28.6, 5.6, 4.5, 1.9, 2.05);
    B(M.walnut, 24.35, 28.3, 0.32, 5.5, 0, 4.3);
    [26.3, 30.3].forEach((z) => {
      B(M.linen, 22.8, z, 1.25, 1.0, 2.0, 2.35);
      B(M.walnut, 25.0, z, 1.05, 1.25, 0, 1.8);
      B(M.brass, 25.0, z, 0.32, 0.32, 1.8, 1.92); C(M.brass, 25.0, z, 0.035, 1.92, 2.22);
      C(M.linen, 25.0, z, 0.22, 2.18, 2.42); S(M.glow, 25.0, 2.24, z, 0.11);
    });
    const bedLampLightA = new THREE.PointLight(0xffd2a0, 0.25, ft(5));
    bedLampLightA.position.set(ft(25.0), ft(2.5), ft(26.3)); root.add(bedLampLightA);
    const bedLampLightB = new THREE.PointLight(0xffd2a0, 0.25, ft(5));
    bedLampLightB.position.set(ft(25.0), ft(2.5), ft(30.3)); root.add(bedLampLightB);

    // Veranda deck, low timber guard and corner planters.
    B(M.oak, 4.3, 36.55, 16.4, 0.12, 0, 3.2); B(M.oak, 4.3, 32.95, 16.4, 0.12, 0, 3.2);
    B(M.oak, -3.75, 34.8, 0.12, 3.9, 0, 3.2);
    [-2.5, 11.0].forEach((x) => { B(M.stone, x, 35.2, 1.2, 1.2, 0, 0.8); plant(x, 35.2, 0.7, 0.8); });
    B(M.oak, 5.3, 35.0, 3.4, 0.9, 0, 1.5); B(M.oak, 5.3, 34.65, 3.3, 0.12, 1.5, 2.3);

    // Structural piers shown as red hatched blocks on the architect's drawing.
    [[0.2, 0.8], [12.2, 0.8], [22.0, 0.8], [25.8, 0.8], [12.9, 10.7], [25.5, 10.7], [12.9, 22.9], [25.5, 22.9], [12.9, 32.6], [25.5, 32.6]].forEach(([x, z]) =>
      B(M.accent, x, z, 0.75, 0.75, 0, H));
  },
};
