"use client";

import dynamic from "next/dynamic";

const Tour = dynamic(() => import("../../components/Tour"), { ssr: false });

export default function WalkPage() {
  return <Tour />;
}
