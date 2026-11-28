"use client";

import React from "react";
import { PodiumProvider } from "@/context/podium-context";
import { NavigationHeader } from "@/components/navigation-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <PodiumProvider>
      <div className="min-h-screen bg-white text-ink">
        <NavigationHeader />
        {children}
      </div>
    </PodiumProvider>
  );
}
