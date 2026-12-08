"use client";
import dynamic from "next/dynamic";
const QuickLook = dynamic(() => import("../../components/QuickLook"), { ssr: false });
export default function ArPage() { return <QuickLook />; }
