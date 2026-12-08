"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { PLAN } from "../../lib/plans/revisedGround";
import { qrText } from "../../lib/qr/scan";

export default function Stickers() {
  const [codes, setCodes] = useState({});
  useEffect(() => {
    (async () => {
      const c = {};
      for (const s of PLAN.spots) c[s.id] = await QRCode.toDataURL(qrText(PLAN.id, s.id), { errorCorrectionLevel: "M", margin: 1, width: 600 });
      setCodes(c);
    })();
  }, []);
  return (
    <main className="stickers">
      <header className="no-print head">
        <div>
          <Link href="/" className="muted">← Home</Link>
          <h1>QR stickers · {PLAN.name}</h1>
          <p className="muted">Stick each one on the floor at the red dot on its mini plan, with the arrow pointing as shown.</p>
        </div>
        <button className="btn primary" onClick={() => window.print()}>Print</button>
      </header>
      {PLAN.spots.map((s) => {
        const p = PLAN.mapPoint(s.x, s.z);
        return (
          <div className="sticker" key={s.id}>
            <div className="sticker-top">
              <div>
                <b className="room">{s.room}</b>
                <div className="sub">{PLAN.name}</div>
              </div>
              <div className="mini">
                <img src={PLAN.map} alt="" />
                <span className="dot" style={{ left: `${p.px * 100}%`, top: `${p.py * 100}%` }}><span style={{ transform: `rotate(${s.heading}deg)` }}>▲</span></span>
              </div>
            </div>
            {codes[s.id] && <img className="qr" src={codes[s.id]} alt="QR code" />}
            <div className="face-way">▲ FACE THIS WAY</div>
            <div className="sub small">Open site-ar-viewer.vercel.app/walk → scan → face the arrow → walk</div>
          </div>
        );
      })}
    </main>
  );
}
