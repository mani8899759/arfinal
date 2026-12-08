# Site AR Viewer

Mobile walk-through of the **Revised Ground Floor** plan.

- `/` – home: plan, start button, direct links to each spot
- `/walk` – scan a QR sticker → face its arrow → walk through the finished home; tap doors to open them
  - Android Chrome: real walking (WebXR, the phone tracks your movement)
  - iPhone: turn with the phone, steps move you forward
- `/stickers` – printable QR stickers, one per standing spot

Code:
- `lib/plans/revisedGround.js` – the plan in feet: walls + openings (doors, folding doors, windows, glass), rooms, furniture, outside areas, QR spots
- `lib/house/build.js` – turns a plan into a 3D house (merged geometry, hinged + folding doors, collisions)
- `components/Walk.js` – camera, scanning, WebXR / step walking, door taps, mini map

```bash
npm install
npm run dev
```
