"use client";

import { useRouter } from "next/navigation";
import { startGuide } from "@/components/GuidedDemo";

/** Opens the "Start here" guided demo at its first step. */
export function StartHereButton({ className, children }: { className: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <button onClick={() => startGuide(router)} className={className}>
      {children}
    </button>
  );
}
