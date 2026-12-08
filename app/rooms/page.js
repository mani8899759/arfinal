import Link from "next/link";
import { PLAN } from "../../lib/plans/revisedGround";

export const metadata = { title: "Rooms · Site AR Viewer" };

// Pick the room you are standing in on site → see the finished room around you. No QR stickers.
export default function Rooms() {
  return (
    <main className="page">
      <Link href="/" className="chip">← Home</Link>
      <h1 style={{ marginTop: 16 }}>Which room are you in?</h1>
      <p className="muted">Go to the room on site, tap it here, then tap <b>View</b>. The finished room appears around you – move the phone to look around.</p>
      <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
        {PLAN.spots.map((s) => (
          <Link key={s.id} href={`/walk?spot=${s.id}&room=1`} className="btn big" style={{ display: "flex", justifyContent: "space-between", textAlign: "left" }}>
            <span>{s.room}</span><span className="muted">I&apos;m here →</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
