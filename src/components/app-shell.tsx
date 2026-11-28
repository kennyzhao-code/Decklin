"use client";

import React from "react";
import dynamic from "next/dynamic";
import { PodiumProvider, usePodium } from "@/context/podium-context";
import { NavigationHeader } from "@/components/navigation-header";

const SectionTransitionShutter = dynamic(
  () =>
    import("@/components/three/section-transition-shutter").then(
      (m) => m.SectionTransitionShutter
    ),
  { ssr: false }
);

function AppShellInner({ children }: { children: React.ReactNode }) {
  const { routeTransitionKey, routeTransitionLabel } = usePodium();

  return (
    <div className="min-h-screen bg-white text-ink">
      <SectionTransitionShutter
        triggerKey={routeTransitionKey}
        label={routeTransitionLabel}
      />
      <NavigationHeader />
      {children}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <PodiumProvider>
      <AppShellInner>{children}</AppShellInner>
    </PodiumProvider>
  );
}
