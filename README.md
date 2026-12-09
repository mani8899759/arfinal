# Site AR Viewer

Private web app to show the finished design of each room over the live camera at a construction site.
Works in the browser on iPad, Android and iPhone (needs HTTPS for camera and motion).

## Phase 1 – Room Lens prototype (this version)

- `/lens`: live back camera with the finished design layered on top
- Gyroscope tracking: the design turns with the tablet (with jitter smoothing)
- **Lock**: face the reference wall and lock the design onto it; **⟲/⟳** and drag to fine-tune
- **Now ↔ Finished** slider (transparency) and **Split** view (drag the divider)
- **Zoom** slider to match the camera's field of view
- **Design ▾**: load a 360° render (2:1 equirectangular JPG / PNG), a self-contained GLB / glTF model, or use the demo living room
- Upload a floor plan image, then a 3D model; choose a standing point on the plan to render the model view from that location
- The plan image is mapped across the model footprint, so use a tightly cropped plan with matching orientation
- Play 2:1 equirectangular MP4 video as a 360° AR view, or reconstruct a textured GLB from a walkthrough MP4
- Demo room is a detailed PBR scene baked once into a 2K-per-face 360° cube, so it stays smooth on phones
- No motion sensor (desktop): drag to look around

## Run locally

```bash
npm install
npm run dev
```

Camera and motion sensors only work over HTTPS (or localhost), so test on a phone or tablet via the Vercel deployment.

## MP4 workflows

- **360° playback:** MP4 must be equirectangular with a 2:1 aspect ratio.
- **Video to GLB:** uses the KIRI Engine photogrammetry API. The source MP4 must be 1080p or lower and no longer than 3 minutes. Add `KIRI_ENGINE_API_KEY` as a sensitive Vercel production environment variable and redeploy to enable reconstruction.
- Video uploads use Supabase Storage's resumable TUS protocol and stay in a private bucket so interrupted uploads can resume and source clips remain available. Create a private `walkthroughs` bucket with a 120 MB file-size limit, then set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as sensitive Vercel environment variables. `SUPABASE_STORAGE_BUCKET` is optional and defaults to `walkthroughs`.

## Next phases

2. Dashboard: login, projects → floors → rooms → spots, uploads
3. QR stickers per standing spot + in-app scanning
4. Full site flow, offline caching
5. Share page, branding

## Ground floor plan (revised)

`lib/plans/revisedGround.js` models the revised ground floor (walls, doors, windows, furniture) in feet from the drawing.
In the lens: **Design ▾ → Ground floor plan** or **Rooms** → tap the room you're standing in (numbered spots on the plan).
The house is built in 3D once and each room's 360° view is baked from its standing spot (`lib/houseBake.js`).
