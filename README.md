# Site AR Viewer

Mobile walk-through of the **Revised Ground Floor** plan.

- `/` – home: plan, start button, direct links to each spot
- `/walk` – guided tour from the entrance along a fixed route (no gyroscope, no tracking).
  Each walking step (or holding "Walk") moves you forward; the view turns by itself towards each
  room. Doors on the route stop you until you tap to open them. Stop chips jump between rooms.
- `/stickers` – optional QR stickers; scanning one with the phone camera starts the tour from that room

Code:
- `lib/plans/revisedGround.js` – the plan in feet: walls + openings (doors, folding doors, windows, glass), rooms, furniture, outside areas, QR spots
- `lib/house/build.js` – turns a plan into a 3D house (merged geometry, hinged + folding doors, collisions)
- `components/Tour.js` – guided route, step detection, hold-to-walk, door taps, mini map

```bash
npm install
npm run dev
```
