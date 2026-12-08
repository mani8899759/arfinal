"use client";

import dynamic from "next/dynamic";

const Walk = dynamic(() => import("../../components/Walk"), { ssr: false });

export default function WalkPage() {
  return <Walk />;
}
