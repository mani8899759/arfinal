import Link from "next/link";
import { PLAN } from "../lib/plans/revisedGround";

export default function Home() {
  return (
    <main className="page">
      <p className="eyebrow">Site AR Viewer</p>
      <h1>{PLAN.name}</h1>
      <p className="muted">Scan a sticker on site, face its arrow, and walk through the finished home. Tap doors to open them.</p>
      <div className="actions">
        <Link className="btn primary big" href="/walk">Start walk-through</Link>
        <Link className="btn big" href="/stickers">QR stickers</Link>
      </div>
      <div className="plan-card"><img src={PLAN.map} alt="Floor plan" /></div>
      <h3>Open a spot directly</h3>
      <div className="spots">
        {PLAN.spots.map((s) => (
          <Link key={s.id} className="spot" href={`/walk?spot=${s.id}`}>{s.room} →</Link>
        ))}
      </div>
    </main>
  );
}
