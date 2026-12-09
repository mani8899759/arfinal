import Link from "next/link";

export default function Home() {
  return (
    <main className="home">
      <div className="home-card">
        <p className="eyebrow">Site AR Viewer · Prototype</p>
        <h1>See the finished room over the real site.</h1>
        <ol>
          <li>Stand at the render&apos;s standing spot in the room.</li>
          <li>Tap <b>Start</b> and allow camera + motion.</li>
          <li>In <b>Design</b>, upload the floor plan, then the GLB model.</li>
          <li>Tap your standing point on the plan to render that AR view.</li>
          <li>Play 360° MP4 video or convert a walkthrough MP4 to a 3D model.</li>
          <li>Face the reference wall and tap <b>Lock</b>.</li>
          <li>Slide between <b>Now</b> and <b>Finished</b>.</li>
        </ol>
        <Link className="btn primary big" href="/lens">Open Room Lens</Link>
        <p className="muted">
          Upload a PNG/JPG floor plan and GLB model inside the lens. Lumion project files need to be exported as GLB or a 360° render first.
        </p>
      </div>
    </main>
  );
}
