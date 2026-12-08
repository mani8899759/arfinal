"use client";
import dynamic from "next/dynamic";
const ArTest = dynamic(() => import("../../components/ArTest"), { ssr: false });
export default function Page() { return <ArTest />; }
